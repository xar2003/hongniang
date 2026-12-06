import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(SERVER_ROOT, '..');

let envLoaded = false;

export function loadEnvFiles(): void {
  if (envLoaded) return;
  envLoaded = true;
  // Load server/.env first, then repo root .env (earlier values win in dotenv)
  const serverEnv = path.join(SERVER_ROOT, '.env');
  const rootEnv = path.join(REPO_ROOT, '.env');
  if (fs.existsSync(serverEnv)) {
    dotenv.config({ path: serverEnv });
  }
  if (fs.existsSync(rootEnv)) {
    dotenv.config({ path: rootEnv });
  }
}

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  publicBaseUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  dataEncryptionKey: string;
  dataHashPepper: string;
  initAdminUsername: string;
  initAdminPassword: string;
  initAdminName: string;
  dataDir: string;
  dbPath: string;
  uploadsDir: string;
  webDistDir: string;
  bcryptRounds: number;
  storageQuotaGb: number | null;
  storageWarnPercent: number;
  storageCriticalPercent: number;
  storageBlockPercent: number;
  simulatedStorageUsedBytes?: number;
  simulatedStorageUsagePercent?: number;
  disableRateLimit: boolean;
}

export type AppConfigOverrides = Partial<AppConfig>;

function parseOptionalNumber(val: string | undefined): number | null {
  if (val === undefined || val === null || val.trim() === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function parseIntWithDefault(val: string | undefined, fallback: number): number {
  if (val === undefined || val === null || val.trim() === '') return fallback;
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) ? n : fallback;
}

export function createConfig(overrides: AppConfigOverrides = {}): AppConfig {
  loadEnvFiles();

  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isTest = nodeEnv === 'test';

  const rawDataDir = overrides.dataDir ?? process.env.DATA_DIR ?? path.join(REPO_ROOT, 'data');
  const dataDir = path.isAbsolute(rawDataDir)
    ? rawDataDir
    : path.resolve(REPO_ROOT, rawDataDir);

  const dbPath = overrides.dbPath ?? path.join(dataDir, 'hongniang.db');
  const uploadsDir = overrides.uploadsDir ?? path.join(dataDir, 'uploads');

  const rawWebDist = overrides.webDistDir ?? process.env.WEB_DIST_DIR ?? path.join(REPO_ROOT, 'web', 'dist');
  const webDistDir = path.isAbsolute(rawWebDist)
    ? rawWebDist
    : path.resolve(REPO_ROOT, rawWebDist);

  const publicBaseUrl = (overrides.publicBaseUrl ?? process.env.PUBLIC_BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

  const defaultBcryptRounds = isTest ? 4 : 11;
  const bcryptRounds = overrides.bcryptRounds ?? parseIntWithDefault(process.env.BCRYPT_ROUNDS, defaultBcryptRounds);

  const storageQuotaGb =
    overrides.storageQuotaGb !== undefined
      ? overrides.storageQuotaGb
      : parseOptionalNumber(process.env.STORAGE_QUOTA_GB);

  const simUsedBytes =
    overrides.simulatedStorageUsedBytes !== undefined
      ? overrides.simulatedStorageUsedBytes
      : parseOptionalNumber(process.env.SIMULATED_STORAGE_USED_BYTES) ?? undefined;

  const simUsagePct =
    overrides.simulatedStorageUsagePercent !== undefined
      ? overrides.simulatedStorageUsagePercent
      : parseOptionalNumber(process.env.SIMULATED_STORAGE_USAGE_PERCENT) ?? undefined;

  return {
    port: overrides.port ?? parseIntWithDefault(process.env.PORT, 3000),
    host: overrides.host ?? process.env.HOST ?? '0.0.0.0',
    nodeEnv,
    publicBaseUrl,
    jwtSecret:
      overrides.jwtSecret ??
      process.env.JWT_SECRET ??
      'dev-fallback-jwt-secret-change-in-production-64chars-0123456789ab',
    jwtExpiresIn: overrides.jwtExpiresIn ?? process.env.JWT_EXPIRES_IN ?? '7d',
    dataEncryptionKey:
      overrides.dataEncryptionKey ??
      process.env.DATA_ENCRYPTION_KEY ??
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    dataHashPepper:
      overrides.dataHashPepper ??
      process.env.DATA_HASH_PEPPER ??
      'dev-fallback-hash-pepper-change-in-production-0001',
    initAdminUsername: overrides.initAdminUsername ?? process.env.INIT_ADMIN_USERNAME ?? 'admin',
    initAdminPassword: overrides.initAdminPassword ?? process.env.INIT_ADMIN_PASSWORD ?? 'Admin@2026!ChangeMe',
    initAdminName: overrides.initAdminName ?? process.env.INIT_ADMIN_NAME ?? '总管理员',
    dataDir,
    dbPath,
    uploadsDir,
    webDistDir,
    bcryptRounds,
    storageQuotaGb,
    storageWarnPercent:
      overrides.storageWarnPercent ?? parseIntWithDefault(process.env.STORAGE_WARN_PERCENT, 70),
    storageCriticalPercent:
      overrides.storageCriticalPercent ?? parseIntWithDefault(process.env.STORAGE_CRITICAL_PERCENT, 85),
    storageBlockPercent:
      overrides.storageBlockPercent ?? parseIntWithDefault(process.env.STORAGE_BLOCK_UPLOAD_PERCENT, 95),
    simulatedStorageUsedBytes: simUsedBytes,
    simulatedStorageUsagePercent: simUsagePct,
    disableRateLimit: overrides.disableRateLimit ?? isTest,
  };
}
