#!/usr/bin/env node
/**
 * 架构治理与防退化守门脚本 (docs/ARCHITECTURE.md)
 * 检查内容：
 *  1. 非测试生产源码文件行数上限（默认硬上限 MAX_LINES=750，告警线 WARN_LINES=500）
 *  2. 禁止在生产源码中使用 `any`（`: any`, `as any`, `<any>`）
 *  3. 校验前后端核心共享类型契约同步（server/src/types vs web/src/types）
 *  4. 校验微信域名站长验证文件存在
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const MAX_LINES = Number(process.env.ARCH_MAX_LINES || 750);
const WARN_LINES = Number(process.env.ARCH_WARN_LINES || 500);
const STRICT = process.argv.includes('--strict');

const SCAN_DIRS = [
  path.join(ROOT, 'server', 'src'),
  path.join(ROOT, 'web', 'src'),
];

function walkFiles(dir, result = []) {
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'tests' || entry.name === 'dist' || entry.name === 'node_modules') {
        continue;
      }
      walkFiles(full, result);
    } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.vue'))) {
      result.push(full);
    }
  }
  return result;
}

function collectExportedTypeNames(dirOrFile) {
  const names = new Set();
  const files = fs.existsSync(dirOrFile) && fs.statSync(dirOrFile).isDirectory()
    ? walkFiles(dirOrFile)
    : fs.existsSync(dirOrFile)
      ? [dirOrFile]
      : [];
  const regex = /export\s+(?:type|interface)\s+([A-Za-z0-9_]+)/g;
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = regex.exec(src)) !== null) {
      names.add(m[1]);
    }
  }
  return names;
}

const files = SCAN_DIRS.flatMap((d) => walkFiles(d));
const overMax = [];
const overWarn = [];
const anyViolations = [];

const ANY_PATTERNS = [
  /:\s*any\b/,
  /\bas\s+any\b/,
  /<any>/,
];

for (const file of files) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);

  if (lines.length > MAX_LINES) {
    overMax.push({ rel, lines: lines.length });
  } else if (lines.length > WARN_LINES) {
    overWarn.push({ rel, lines: lines.length });
  }

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    if (ANY_PATTERNS.some((re) => re.test(line))) {
      anyViolations.push({ rel, line: idx + 1, text: trimmed.slice(0, 90) });
    }
  });
}

// Contract parity check across core shared interfaces/types
const REQUIRED_SHARED_CONTRACTS = [
  'UserRole',
  'SubmissionStatus',
  'AuditAction',
  'PhotoType',
  'GuestDisplayMode',
  'MatchRequestStatus',
  'SoulProfile',
  'SubmissionItem',
  'StaffMatchRequestItem',
  'ClientSelfProfile',
  'PublicGuestCard',
  'SuccessStoryItem',
  'SuccessStoryPairType',
  'CelebrationConfig',
  'RecommendationCandidate',
  'PublicGuestShareCardResponse',
  'ForgotPasswordGuideResponse',
  'ProfileChangeRequestStatus',
  'ProfileChangeRequestItem',
  'FunnelStageItem',
  'AdminBackupsResponse',
];

const serverTypeNames = new Set([
  ...collectExportedTypeNames(path.join(ROOT, 'server', 'src', 'types.ts')),
  ...collectExportedTypeNames(path.join(ROOT, 'server', 'src', 'types')),
]);
const webTypeNames = collectExportedTypeNames(path.join(ROOT, 'web', 'src', 'types'));

const missingServerTypes = REQUIRED_SHARED_CONTRACTS.filter((t) => !serverTypeNames.has(t));
const missingWebTypes = REQUIRED_SHARED_CONTRACTS.filter((t) => !webTypeNames.has(t));

const wechatVerifyPath = path.join(ROOT, 'web', 'public', '822da003df5c4ed417c6acd7490b049d.txt');
const hasWechatVerify = fs.existsSync(wechatVerifyPath);

overMax.sort((a, b) => b.lines - a.lines);
overWarn.sort((a, b) => b.lines - a.lines);

console.log(`=== Hongniang Architecture Guard ===`);
console.log(`Scanned ${files.length} production source files (hard cap: ${MAX_LINES} lines, warn: ${WARN_LINES} lines)`);
console.log(`Files > ${MAX_LINES} lines: ${overMax.length}`);
for (const item of overMax) {
  console.log(`  [FAIL] ${String(item.lines).padStart(4)} lines  ${item.rel}`);
}
if (overWarn.length > 0) {
  console.log(`Files ${WARN_LINES + 1}..${MAX_LINES} lines (watch list): ${overWarn.length}`);
  for (const item of overWarn.slice(0, 15)) {
    console.log(`  [WARN] ${String(item.lines).padStart(4)} lines  ${item.rel}`);
  }
}
console.log(`Forbidden 'any' usages: ${anyViolations.length}`);
for (const v of anyViolations.slice(0, 15)) {
  console.log(`  [FAIL] ${v.rel}:${v.line}  ${v.text}`);
}
console.log(`Contract parity — missing on server: ${missingServerTypes.length}, missing on web: ${missingWebTypes.length}`);
if (missingServerTypes.length) console.log(`  Server missing: ${missingServerTypes.join(', ')}`);
if (missingWebTypes.length) console.log(`  Web missing: ${missingWebTypes.join(', ')}`);
console.log(`WeChat verification file intact: ${hasWechatVerify ? 'OK' : 'MISSING'}`);

const hasFailure =
  anyViolations.length > 0 ||
  missingServerTypes.length > 0 ||
  missingWebTypes.length > 0 ||
  !hasWechatVerify ||
  (STRICT && overMax.length > 0);

if (hasFailure) {
  process.exit(1);
}
console.log('Architecture check PASSED.');
