import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import type {
  StorageAlertLevel,
  StorageMonthlyBreakdown,
  StorageStatus,
  SystemSettings,
} from '../types.js';

function getDirectorySizeBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  const stack: string[] = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        try {
          total += fs.statSync(fullPath).size;
        } catch {
          // ignore race condition
        }
      }
    }
  }
  return total;
}

function getFileSizeSafe(filePath: string): number {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return 0;
  }
}

export function getStorageStatus(
  db: DatabaseSync,
  config: AppConfig,
  settings: SystemSettings,
  includeMonthly = false
): StorageStatus {
  const uploadsBytes = getDirectorySizeBytes(config.uploadsDir);
  const dbBytes =
    getFileSizeSafe(config.dbPath) +
    getFileSizeSafe(`${config.dbPath}-wal`) +
    getFileSizeSafe(`${config.dbPath}-shm`);

  let realFsTotalBytes = 0;
  let realFsUsedBytes = 0;
  try {
    fs.mkdirSync(config.dataDir, { recursive: true });
    const stat = fs.statfsSync(config.dataDir);
    const bsize = Number(stat.bsize);
    const blocks = Number(stat.blocks);
    const bfree = Number(stat.bfree);
    realFsTotalBytes = blocks * bsize;
    realFsUsedBytes = Math.max(0, (blocks - bfree) * bsize);
  } catch {
    realFsTotalBytes = 0;
    realFsUsedBytes = 0;
  }

  let quotaBytes: number;
  let usedBytes: number;

  if (config.storageQuotaGb && config.storageQuotaGb > 0) {
    const configuredQuotaBytes = Math.round(config.storageQuotaGb * 1024 * 1024 * 1024);
    quotaBytes =
      realFsTotalBytes > 0
        ? Math.min(realFsTotalBytes, configuredQuotaBytes)
        : configuredQuotaBytes;

    // On a large local development disk (e.g. 500GB Windows laptop), realFsUsedBytes > 40GB would
    // falsely trip 100% blocked. Measure app data (uploads + db) against configured quota instead;
    // on an actual 40GB VPS, measure full real filesystem usage so OS/logs/DB/uploads are covered.
    if (realFsTotalBytes > configuredQuotaBytes * 1.5 || realFsTotalBytes === 0) {
      usedBytes = uploadsBytes + dbBytes + (config.simulatedStorageUsedBytes ?? 0);
    } else {
      usedBytes = realFsUsedBytes + (config.simulatedStorageUsedBytes ?? 0);
    }
  } else {
    quotaBytes = realFsTotalBytes > 0 ? realFsTotalBytes : 40 * 1024 * 1024 * 1024;
    usedBytes =
      (realFsTotalBytes > 0 ? realFsUsedBytes : uploadsBytes + dbBytes) +
      (config.simulatedStorageUsedBytes ?? 0);
  }

  let usagePercent: number;
  if (config.simulatedStorageUsagePercent !== undefined) {
    usagePercent = Number(
      Math.max(0, Math.min(100, config.simulatedStorageUsagePercent)).toFixed(2)
    );
    usedBytes = Math.round((usagePercent / 100) * quotaBytes);
  } else {
    usagePercent =
      quotaBytes > 0
        ? Number(Math.min(100, Math.max(0, (usedBytes / quotaBytes) * 100)).toFixed(2))
        : 0;
  }

  const freeBytes = Math.max(0, quotaBytes - usedBytes);

  let level: StorageAlertLevel = 'ok';
  if (usagePercent >= settings.storageBlockPercent) {
    level = 'blocked';
  } else if (usagePercent >= settings.storageCriticalPercent) {
    level = 'critical';
  } else if (usagePercent >= settings.storageWarnPercent) {
    level = 'warn';
  }

  const subRow = db.prepare(`SELECT COUNT(*) AS cnt FROM submissions`).get() as { cnt: number };
  const photoRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM submission_photos WHERE submission_id IS NOT NULL`)
    .get() as { cnt: number };
  const fpRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM attribution_fingerprints`)
    .get() as { cnt: number };

  const status: StorageStatus = {
    quotaBytes,
    usedBytes,
    freeBytes,
    usagePercent,
    level,
    warnPercent: settings.storageWarnPercent,
    criticalPercent: settings.storageCriticalPercent,
    blockPercent: settings.storageBlockPercent,
    uploadsBytes,
    dbBytes,
    totalSubmissions: Number(subRow?.cnt ?? 0),
    totalPhotos: Number(photoRow?.cnt ?? 0),
    totalFingerprints: Number(fpRow?.cnt ?? 0),
  };

  if (includeMonthly) {
    const monthlyRows = db
      .prepare(
        `SELECT
           substr(s.created_at, 1, 7) AS month,
           COUNT(DISTINCT s.id) AS submission_count,
           COUNT(p.id) AS photo_count,
           COALESCE(SUM(p.size_bytes), 0) AS photo_bytes
         FROM submissions s
         LEFT JOIN submission_photos p ON p.submission_id = s.id
         GROUP BY substr(s.created_at, 1, 7)
         ORDER BY month DESC`
      )
      .all() as Array<{
      month: string;
      submission_count: number;
      photo_count: number;
      photo_bytes: number;
    }>;

    const monthlyBreakdown: StorageMonthlyBreakdown[] = monthlyRows.map((r) => ({
      month: String(r.month),
      submissionCount: Number(r.submission_count),
      photoCount: Number(r.photo_count),
      photoBytes: Number(r.photo_bytes),
    }));
    status.monthlyBreakdown = monthlyBreakdown;
  }

  return status;
}
