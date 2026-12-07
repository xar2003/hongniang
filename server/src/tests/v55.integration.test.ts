import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { runMigrations } from '../db/migrations.js';
import type {
  AuthUser,
  BatchReassignResult,
  MatchmakerAdminItem,
  SubmissionItem,
} from '../types.js';
import { computeIdCardCheckDigit } from '../utils/idcard.js';

function makeValidIdCard(seq: number, gender: 'male' | 'female'): string {
  let code = 100 + (seq % 800);
  if (gender === 'female' && code % 2 === 1) code += 1;
  if (gender === 'male' && code % 2 === 0) code += 1;
  const base17 = `33010619950615${String(code).padStart(3, '0')}`;
  return `${base17}${computeIdCardCheckDigit(base17)}`;
}

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function waitFor<T>(
  predicate: () => T | undefined | false,
  timeoutMs = 2500
): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = predicate();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for async webhook delivery');
}

describe('Hongniang V5.5 Idempotent Live SQLite Migration (V5.4 -> V5.5)', () => {
  let tmpDir: string;
  let created: CreatedApp;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v55-mig-'));
    const dbPath = path.join(tmpDir, 'legacy-v54.db');
    const now = '2026-12-07T00:00:00.000Z';

    const rawDb = new DatabaseSync(dbPath);
    rawDb.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin', 'matchmaker')),
        display_name TEXT NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        qr_code TEXT NOT NULL UNIQUE,
        is_active INTEGER NOT NULL DEFAULT 1,
        must_change_password INTEGER NOT NULL DEFAULT 0,
        form_config_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE system_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE attribution_fingerprints (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone_hash TEXT NOT NULL UNIQUE,
        id_card_hash TEXT DEFAULT '',
        phone_masked TEXT NOT NULL DEFAULT '',
        guest_name_hint TEXT NOT NULL DEFAULT '',
        owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
        first_submission_at TEXT NOT NULL,
        locked_until TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guest_code TEXT NOT NULL DEFAULT '',
        owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
        source_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
        status TEXT NOT NULL DEFAULT 'new',
        is_collision INTEGER NOT NULL DEFAULT 0,
        collision_note TEXT NOT NULL DEFAULT '',
        locked_until TEXT NOT NULL,
        full_name TEXT NOT NULL,
        gender TEXT NOT NULL CHECK(gender IN ('male','female')),
        phone_enc TEXT NOT NULL,
        phone_masked TEXT NOT NULL,
        phone_hash TEXT NOT NULL,
        id_card_hash TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE submission_photos (
        id TEXT PRIMARY KEY,
        submission_id INTEGER REFERENCES submissions(id) ON DELETE CASCADE,
        upload_token TEXT,
        orig_path TEXT NOT NULL,
        thumb_path TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        mime_type TEXT NOT NULL DEFAULT 'image/webp',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
    `);

    rawDb
      .prepare(
        `INSERT INTO users (username, password_hash, role, display_name, phone, qr_code, form_config_json, created_at, updated_at)
         VALUES ('legacy_mm55', 'hash', 'matchmaker', '旧红娘V54', '13900001111', 'LEG55QR', '{}', ?, ?)`
      )
      .run(now, now);
    rawDb.close();

    const config = createConfig({
      nodeEnv: 'test',
      dataDir: tmpDir,
      dbPath,
      uploadsDir: path.join(tmpDir, 'uploads'),
      initAdminUsername: 'admin',
      initAdminPassword: 'AdminPassword123!',
      bcryptRounds: 4,
    });
    created = await createApp(config);
    await created.app.ready();
  });

  afterAll(async () => {
    if (created) await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('adds users.region and users.note idempotently without losing pre-existing rows', () => {
    runMigrations(created.ctx.db);

    const cols = new Set(
      (created.ctx.db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>).map(
        (c) => String(c.name)
      )
    );
    expect(cols.has('region')).toBe(true);
    expect(cols.has('note')).toBe(true);

    const row = created.ctx.db
      .prepare(`SELECT display_name, region, note FROM users WHERE username = 'legacy_mm55'`)
      .get() as { display_name: string; region: string; note: string };
    expect(row.display_name).toBe('旧红娘V54');
    expect(row.region).toBe('');
    expect(row.note).toBe('');
  });
});

describe('Hongniang V5.5 Integration (Matchmaker Region/Note, Public Pool Batch Reassign & Share HTML Meta)', () => {
  let tmpDir: string;
  let webDistDir: string;
  let created: CreatedApp;
  let collectorServer: http.Server;
  let collectorUrl: string;
  const receivedHooks: Array<Record<string, unknown>> = [];

  let adminToken: string;
  let adminQr: string;
  let mmToken: string;
  let mmId: number;
  let mmQr: string;

  async function loginStaff(username: string, password: string): Promise<string> {
    const capRes = await created.app.inject({ method: 'GET', url: '/api/auth/captcha' });
    const { captchaId } = capRes.json() as { captchaId: string };
    const captchaCode = created.ctx.captcha.getCodeForTest(captchaId)!;
    const res = await created.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username, password, captchaId, captchaCode },
    });
    expect(res.statusCode).toBe(200);
    return (res.json() as { token: string }).token;
  }

  async function publicSubmit(opts: {
    qrCode: string;
    fullName: string;
    gender: 'male' | 'female';
    phone: string;
    seq: number;
    city?: string;
    education?: string;
    heightCm?: number;
    partnerExpectation?: string;
  }): Promise<{ submissionId: number; guestCode: string }> {
    const capRes = await created.app.inject({ method: 'GET', url: '/api/public/captcha' });
    const { captchaId } = capRes.json() as { captchaId: string };
    const captchaCode = created.ctx.captcha.getCodeForTest(captchaId)!;
    const res = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${opts.qrCode}`,
      payload: {
        captchaId,
        captchaCode,
        privacyAccepted: true,
        fullName: opts.fullName,
        gender: opts.gender,
        birthYear: 1995,
        phone: opts.phone,
        idCard: makeValidIdCard(opts.seq, opts.gender),
        city: opts.city ?? '杭州市',
        education: opts.education ?? '本科',
        heightCm: opts.heightCm ?? 168,
        partnerExpectation: opts.partnerExpectation ?? '真诚善良、热爱生活',
      },
    });
    expect(res.statusCode).toBe(201);
    return res.json() as { submissionId: number; guestCode: string };
  }

  beforeAll(async () => {
    collectorServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        try {
          receivedHooks.push(
            JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
          );
        } catch {
          // ignore
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true }));
      });
    });
    await new Promise<void>((resolve) => collectorServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = collectorServer.address() as { port: number };
    collectorUrl = `http://127.0.0.1:${addr.port}/hook`;

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v55-int-'));
    webDistDir = path.join(tmpDir, 'web-dist');
    fs.mkdirSync(webDistDir, { recursive: true });
    fs.writeFileSync(
      path.join(webDistDir, 'index.html'),
      `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>Default SPA Title</title>
  <meta name="description" content="Default SPA Desc" />
</head>
<body><div id="app"></div></body>
</html>`,
      'utf8'
    );

    const config = createConfig({
      nodeEnv: 'test',
      dataDir: tmpDir,
      dbPath: path.join(tmpDir, 'v55.db'),
      uploadsDir: path.join(tmpDir, 'uploads'),
      webDistDir,
      publicBaseUrl: 'https://match.example.com',
      initAdminUsername: 'admin',
      initAdminPassword: 'AdminPassword123!',
      bcryptRounds: 4,
    });
    created = await createApp(config);
    await created.app.ready();

    adminToken = await loginStaff(config.initAdminUsername, config.initAdminPassword);
    const adminRow = created.ctx.db
      .prepare(`SELECT qr_code FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1`)
      .get() as { qr_code: string };
    adminQr = adminRow.qr_code;

    // Enable loopback custom webhook
    const setRes = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        webhookEnabled: true,
        webhookType: 'custom',
        webhookUrl: collectorUrl,
      },
    });
    expect(setRes.statusCode).toBe(200);
  });

  afterAll(async () => {
    if (created) await created.app.close();
    await new Promise<void>((resolve) => collectorServer.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. persists matchmaker region & note via POST/PATCH/GET /api/admin/matchmakers and /api/auth/me', async () => {
    const createRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_hz_binjiang',
        displayName: '王红娘',
        phone: '13955000001',
        region: '杭州·滨江',
        note: '擅长互联网与海归高净值客群',
        password: 'MmPassword123!',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const createdUser = (createRes.json() as { user: AuthUser }).user;
    expect(createdUser.region).toBe('杭州·滨江');
    expect(createdUser.note).toBe('擅长互联网与海归高净值客群');
    mmId = createdUser.id;
    mmQr = createdUser.qrCode;

    // Update region & note via PATCH
    const patchRes = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/matchmakers/${mmId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        region: '杭州·西湖',
        note: '西湖片区主理人，周一至周日可约见',
      },
    });
    expect(patchRes.statusCode).toBe(200);
    const patchedUser = (patchRes.json() as { ok: boolean; user: AuthUser }).user;
    expect(patchedUser.region).toBe('杭州·西湖');
    expect(patchedUser.note).toBe('西湖片区主理人，周一至周日可约见');

    // Verify GET /api/admin/matchmakers returns region & note
    const listRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/matchmakers',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(listRes.statusCode).toBe(200);
    const mmItem = (listRes.json() as { items: MatchmakerAdminItem[] }).items.find(
      (u) => u.id === mmId
    )!;
    expect(mmItem.region).toBe('杭州·西湖');
    expect(mmItem.note).toBe('西湖片区主理人，周一至周日可约见');

    // Verify matchmaker /api/auth/me exposes region & note
    mmToken = await loginStaff('mm_hz_binjiang', 'MmPassword123!');
    const meRes = await created.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { Authorization: `Bearer ${mmToken}` },
    });
    expect(meRes.statusCode).toBe(200);
    const meUser = (meRes.json() as { user: AuthUser }).user;
    expect(meUser.region).toBe('杭州·西湖');
    expect(meUser.note).toBe('西湖片区主理人，周一至周日可约见');
  });

  it('2. supports GET /api/admin/submissions?publicPool=1, publicPoolCount, and POST batch-reassign with fingerprint sync & webhook', async () => {
    const pool1 = await publicSubmit({
      qrCode: adminQr,
      fullName: '公海嘉宾甲',
      gender: 'female',
      phone: '13855000011',
      seq: 301,
    });
    const pool2 = await publicSubmit({
      qrCode: adminQr,
      fullName: '公海嘉宾乙',
      gender: 'male',
      phone: '13855000012',
      seq: 302,
    });
    const poolInvalid = await publicSubmit({
      qrCode: adminQr,
      fullName: '作废嘉宾丙',
      gender: 'female',
      phone: '13855000013',
      seq: 303,
    });
    created.ctx.db
      .prepare(`UPDATE submissions SET status = 'invalid' WHERE id = ?`)
      .run(poolInvalid.submissionId);

    const alreadyOwned = await publicSubmit({
      qrCode: mmQr,
      fullName: '已有归属丁',
      gender: 'male',
      phone: '13855000014',
      seq: 304,
    });

    // publicPool=1 overrides ownerId and returns ONLY the 2 non-invalid admin-owned rows + publicPoolCount=2
    const poolRes = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions?publicPool=1&ownerId=${mmId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(poolRes.statusCode).toBe(200);
    const poolBody = poolRes.json() as {
      items: SubmissionItem[];
      total: number;
      publicPoolCount: number;
    };
    expect(poolBody.publicPoolCount).toBe(2);
    expect(poolBody.total).toBe(2);
    expect(poolBody.items.map((x) => x.id).sort()).toEqual(
      [pool1.submissionId, pool2.submissionId].sort()
    );

    // Matchmaker gets 403 on batch-reassign
    const mmForbidden = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-reassign',
      headers: { Authorization: `Bearer ${mmToken}` },
      payload: { submissionIds: [pool1.submissionId], toMatchmakerId: mmId },
    });
    expect(mmForbidden.statusCode).toBe(403);

    receivedHooks.length = 0;

    // Admin batch-reassigns mixed list: 2 valid pool rows + 1 invalid + 1 already-owned + 1 missing
    const batchRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-reassign',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        submissionIds: [
          pool1.submissionId,
          pool2.submissionId,
          poolInvalid.submissionId,
          alreadyOwned.submissionId,
          999999,
        ],
        toMatchmakerId: mmId,
        refreshProtection: true,
        reason: '西湖片区公海批量派单',
      },
    });
    expect(batchRes.statusCode).toBe(200);
    const batchBody = batchRes.json() as BatchReassignResult;
    expect(batchBody).toEqual({
      ok: true,
      updatedCount: 2,
      skippedCount: 3,
      reassignedIds: [pool1.submissionId, pool2.submissionId],
      targetMatchmakerId: mmId,
      targetMatchmakerName: '王红娘',
    });

    // Verify submissions + attribution_fingerprints + ownership_logs all updated
    for (const sid of [pool1.submissionId, pool2.submissionId]) {
      const sub = created.ctx.db
        .prepare(`SELECT owner_matchmaker_id, phone_hash FROM submissions WHERE id = ?`)
        .get(sid) as { owner_matchmaker_id: number; phone_hash: string };
      expect(sub.owner_matchmaker_id).toBe(mmId);

      const fp = created.ctx.db
        .prepare(
          `SELECT owner_matchmaker_id, phone_masked, guest_name_hint FROM attribution_fingerprints WHERE phone_hash = ?`
        )
        .get(sub.phone_hash) as {
        owner_matchmaker_id: number;
        phone_masked: string;
        guest_name_hint: string;
      };
      expect(fp.owner_matchmaker_id).toBe(mmId);
      expect(fp.phone_masked).toContain('****');
      expect(fp.guest_name_hint.length).toBeGreaterThan(0);

      const log = created.ctx.db
        .prepare(
          `SELECT action, to_matchmaker_id, reason FROM ownership_logs WHERE submission_id = ? AND action = 'admin_reassign' ORDER BY id DESC LIMIT 1`
        )
        .get(sid) as { action: string; to_matchmaker_id: number; reason: string } | undefined;
      expect(log?.action).toBe('admin_reassign');
      expect(log?.to_matchmaker_id).toBe(mmId);
      expect(log?.reason).toBe('西湖片区公海批量派单');
    }

    // publicPoolCount is now 0
    const afterPoolRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/submissions',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect((afterPoolRes.json() as { publicPoolCount: number }).publicPoolCount).toBe(0);

    // Loopback webhook fired with matchmaker region + #id / qrCode + /m/dashboard link
    const hook = await waitFor(() =>
      receivedHooks.find((h) => h.event === 'submission.batch_reassign')
    );
    const hookStr = JSON.stringify(hook);
    expect(hookStr).toContain('王红娘');
    expect(hookStr).toContain('杭州·西湖');
    expect(hookStr).toContain(`#${mmId} / ${mmQr}`);
    expect(hookStr).toContain(pool1.guestCode);
    expect(hookStr).toContain('西湖片区公海批量派单');
    expect(hookStr).toContain('https://match.example.com/m/dashboard');
  });

  it('3. injects escaped desensitized OpenGraph meta on /g/:guestCode and /f/:code with zero PII leaks', async () => {
    const shareGuest = await publicSubmit({
      qrCode: mmQr,
      fullName: '林绝密真名',
      gender: 'female',
      phone: '13855998877',
      seq: 309,
      city: '杭州市',
      education: '硕士',
      heightCm: 168,
      partnerExpectation: '希望对方真诚善良 <script>alert(1)</script> & 热爱生活',
    });

    created.ctx.db
      .prepare(`UPDATE submissions SET status = 'verified', guest_public_visible = 1 WHERE id = ?`)
      .run(shareGuest.submissionId);

    // Attach a real showcase photo file
    const photoId = `v55-share-photo-${shareGuest.submissionId}`;
    const relPath = `v55/${photoId}.png`;
    const absPath = path.join(created.ctx.config.uploadsDir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, TINY_PNG);
    created.ctx.db
      .prepare(
        `INSERT INTO submission_photos (
           id, submission_id, photo_type, orig_path, thumb_path, size_bytes, mime_type, sort_order, created_at
         ) VALUES (?, ?, 'showcase', ?, ?, ?, 'image/png', 0, ?)`
      )
      .run(photoId, shareGuest.submissionId, relPath, relPath, TINY_PNG.length, new Date().toISOString());

    // 1) Guest share card HTML meta injection (/g/:guestCode)
    const guestHtmlRes = await created.app.inject({
      method: 'GET',
      url: `/g/${shareGuest.guestCode}`,
    });
    expect(guestHtmlRes.statusCode).toBe(200);
    expect(String(guestHtmlRes.headers['content-type'])).toContain('text/html');
    const guestHtml = guestHtmlRes.body;
    expect(guestHtml).toContain('<title>95年 · 林女士');
    expect(guestHtml).toContain('精选嘉宾</title>');
    expect(guestHtml).toContain('property="og:title"');
    expect(guestHtml).toContain('property="og:description"');
    expect(guestHtml).toContain('杭州市');
    expect(guestHtml).toContain('硕士');
    expect(guestHtml).toContain('168cm');
    expect(guestHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; 热爱生活');
    expect(guestHtml).not.toContain('<script>alert(1)</script>');
    expect(guestHtml).toContain(
      `content="https://match.example.com/api/client/media/${photoId}?variant=thumb"`
    );
    expect(guestHtml).toContain(`content="https://match.example.com/g/${shareGuest.guestCode}"`);
    // STRICT ZERO PII CHECK
    expect(guestHtml).not.toContain('林绝密真名');
    expect(guestHtml).not.toContain('13855998877');

    // Verify ?variant=thumb media endpoint works cleanly too
    const mediaRes = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${photoId}?variant=thumb`,
    });
    expect(mediaRes.statusCode).toBe(200);

    // 2) Matchmaker custom registration form HTML meta injection (/f/:code)
    const customFormRes = await created.app.inject({
      method: 'PUT',
      url: '/api/matchmaker/form-config',
      headers: { Authorization: `Bearer ${mmToken}` },
      payload: {
        title: '西湖精英脱单直通车',
        subtitle: '严选优质单身青年，一对一精准牵线',
      },
    });
    expect(customFormRes.statusCode).toBe(200);

    const formHtmlRes = await created.app.inject({
      method: 'GET',
      url: `/f/${mmQr}`,
    });
    expect(formHtmlRes.statusCode).toBe(200);
    expect(String(formHtmlRes.headers['content-type'])).toContain('text/html');
    const formHtml = formHtmlRes.body;
    expect(formHtml).toContain('<title>西湖精英脱单直通车');
    expect(formHtml).toContain('严选优质单身青年，一对一精准牵线');
    expect(formHtml).toContain('杭州·西湖');
    expect(formHtml).toContain('content="https://match.example.com/logo.png"');
    expect(formHtml).toContain(`content="https://match.example.com/f/${mmQr}"`);

    // 3) Non-share SPA route falls back untouched to Default SPA Title
    const spaRes = await created.app.inject({
      method: 'GET',
      url: '/admin/dashboard',
    });
    expect(spaRes.statusCode).toBe(200);
    expect(spaRes.body).toContain('<title>Default SPA Title</title>');
  });
});
