import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { initDatabase, runMigrations } from '../db/index.js';
import { getSystemSettings } from '../db/settings.js';
import { getShanghaiTodayStartIso } from '../db/submissions.js';
import { computeIdCardCheckDigit } from '../utils/idcard.js';
import { validateWebhookUrl } from '../utils/webhook.js';

function makeValidIdCard(prefix6: string, yyyymmdd: string, seq3: string): string {
  const first17 = `${prefix6}${yyyymmdd}${seq3}`;
  return `${first17}${computeIdCardCheckDigit(first17)}`;
}

function buildMultipart(
  fieldName: string,
  filename: string,
  contentType: string,
  content: Buffer
): { payload: Buffer; boundary: string } {
  const boundary = `----VitestBoundaryV11${Date.now()}${Math.random().toString(16).slice(2)}`;
  const header = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
    'utf8'
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    boundary,
    payload: Buffer.concat([header, content, footer]),
  };
}

async function createSamplePng(r = 225, g = 29, b = 72): Promise<Buffer> {
  return sharp({
    create: { width: 400, height: 300, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer();
}

describe('Hongniang V1.1 Idempotent Migration from Live v1.0 SQLite Schema', () => {
  it('upgrades a pre-existing v1.0 DB cleanly without losing existing rows, migrates default org_name, and stays idempotent', async () => {
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v10-mig-'));
    try {
      const dbPath = path.join(migDir, 'hongniang.db');
      const v10Db = new DatabaseSync(dbPath);

      // Build exact v1.0 schema WITHOUT any V1.1 columns or submission_followups table
      v10Db.exec(`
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
          owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          first_submission_at TEXT NOT NULL,
          locked_until TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE submissions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          source_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','verified','matched','deal','settled','invalid')),
          is_collision INTEGER NOT NULL DEFAULT 0,
          collision_note TEXT NOT NULL DEFAULT '',
          locked_until TEXT NOT NULL,
          full_name TEXT NOT NULL,
          gender TEXT NOT NULL CHECK(gender IN ('male','female')),
          birth_year INTEGER,
          birth_date TEXT NOT NULL DEFAULT '',
          age INTEGER,
          phone_enc TEXT NOT NULL,
          phone_masked TEXT NOT NULL,
          phone_hash TEXT NOT NULL,
          wechat TEXT NOT NULL DEFAULT '',
          id_card_enc TEXT NOT NULL DEFAULT '',
          id_card_masked TEXT NOT NULL DEFAULT '',
          id_card_hash TEXT NOT NULL DEFAULT '',
          id_card_verified_format INTEGER NOT NULL DEFAULT 0,
          id_card_region TEXT NOT NULL DEFAULT '',
          height_cm INTEGER,
          weight_kg INTEGER,
          education TEXT NOT NULL DEFAULT '',
          occupation TEXT NOT NULL DEFAULT '',
          annual_income TEXT NOT NULL DEFAULT '',
          marital_status TEXT NOT NULL DEFAULT '',
          city TEXT NOT NULL DEFAULT '',
          partner_expectation TEXT NOT NULL DEFAULT '',
          extra_answers_json TEXT NOT NULL DEFAULT '[]',
          matchmaker_note TEXT NOT NULL DEFAULT '',
          admin_note TEXT NOT NULL DEFAULT '',
          submit_ip TEXT NOT NULL DEFAULT '',
          user_agent TEXT NOT NULL DEFAULT '',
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
        CREATE TABLE ownership_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
          action TEXT NOT NULL,
          from_matchmaker_id INTEGER REFERENCES users(id),
          to_matchmaker_id INTEGER REFERENCES users(id),
          operator_user_id INTEGER REFERENCES users(id),
          reason TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
      `);

      const now = '2026-01-15T08:00:00.000Z';
      v10Db
        .prepare(
          `INSERT INTO users (username, password_hash, role, display_name, phone, qr_code, is_active, must_change_password, form_config_json, created_at, updated_at)
           VALUES ('legacy_admin', 'hash', 'admin', '老老板', '', 'OLDADM01', 1, 0, '{}', ?, ?)`
        )
        .run(now, now);
      v10Db
        .prepare(`INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)`)
        .run('org_name', '良缘婚恋工作室', now);
      v10Db
        .prepare(`INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)`)
        .run('protection_days', '120', now);
      v10Db
        .prepare(
          `INSERT INTO submissions (
             owner_matchmaker_id, source_matchmaker_id, status, is_collision, collision_note, locked_until,
             full_name, gender, phone_enc, phone_masked, phone_hash, city, created_at, updated_at
           ) VALUES (1, 1, 'verified', 0, '', '2026-05-15T08:00:00.000Z', '陈老客户', 'female', 'enc', '138****0000', 'hash1', '杭州', ?, ?)`
        )
        .run(now, now);
      v10Db.close();

      // Now open via V1.1 initDatabase()
      const cfg = createConfig({ nodeEnv: 'test', dataDir: migDir, bcryptRounds: 4 });
      const upgradedDb = await initDatabase(cfg);

      // Verify all 11 new columns exist on submissions
      const cols = new Set(
        (upgradedDb.prepare(`PRAGMA table_info(submissions)`).all() as Array<{ name: string }>).map(
          (c) => c.name
        )
      );
      for (const col of [
        'housing_status',
        'car_status',
        'guest_public_visible',
        'guest_nickname',
        'guest_tags_json',
        'next_follow_up_at',
        'deal_amount_fen',
        'commission_rate',
        'commission_amount_fen',
        'settled_at',
        'settlement_batch',
      ]) {
        expect(cols.has(col)).toBe(true);
      }

      // Verify existing v1.0 submission row is intact with safe defaults
      const existingSub = upgradedDb
        .prepare(`SELECT * FROM submissions WHERE full_name = '陈老客户'`)
        .get() as Record<string, unknown>;
      expect(existingSub).toBeTruthy();
      expect(existingSub.city).toBe('杭州');
      expect(existingSub.housing_status).toBe('');
      expect(existingSub.guest_tags_json).toBe('[]');
      expect(Number(existingSub.deal_amount_fen)).toBe(0);

      // Verify submission_followups table exists
      const tbl = upgradedDb
        .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='submission_followups'`)
        .get() as { name: string } | undefined;
      expect(tbl?.name).toBe('submission_followups');

      // Verify legacy default org_name migrated to 非诚勿扰婚恋, custom protection_days preserved, and V1.1 settings seeded
      const settings = getSystemSettings(upgradedDb, cfg);
      expect(settings.orgName).toBe('非诚勿扰婚恋');
      expect(settings.protectionDays).toBe(120);
      expect(settings.webhookEnabled).toBe(false);
      expect(settings.webhookType).toBe('wecom');
      expect(settings.webhookUrl).toBe('');
      expect(settings.webhookNotifyCollision).toBe(true);
      expect(settings.dailyRevealLimit).toBe(30);

      // Verify custom org_name is NOT overwritten on subsequent migrations
      upgradedDb
        .prepare(`UPDATE system_settings SET value = '自定义高端婚恋' WHERE key = 'org_name'`)
        .run();
      runMigrations(upgradedDb);
      expect(getSystemSettings(upgradedDb, cfg).orgName).toBe('自定义高端婚恋');

      // Re-running initDatabase a second time is completely idempotent
      upgradedDb.close();
      const dbAgain = await initDatabase(cfg);
      expect(getSystemSettings(dbAgain, cfg).orgName).toBe('自定义高端婚恋');
      dbAgain.close();
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true });
    }
  });
});

describe('Hongniang V1.1 End-to-End Integration', () => {
  let tmpDir: string;
  let created: CreatedApp;
  let adminToken = '';
  const adminPassword = 'AdminV11@2026!';

  let mmAId = 0;
  let mmAQr = '';
  let mmAToken = '';

  let mmBId = 0;
  let mmBQr = '';
  let mmBToken = '';

  let sub1Id = 0;
  let sub2Id = 0;

  let webhookServer: http.Server;
  let webhookPort = 0;
  const receivedWebhooks: Array<{ path: string; body: Record<string, unknown> }> = [];

  async function getCaptchaSolution(endpoint: '/api/auth/captcha' | '/api/public/captcha') {
    const res = await created.app.inject({ method: 'GET', url: endpoint });
    expect(res.statusCode).toBe(200);
    const data = res.json() as { captchaId: string; svg: string };
    const code = created.ctx.captcha.getCodeForTest(data.captchaId);
    return { captchaId: data.captchaId, captchaCode: code! };
  }

  async function loginAs(username: string, password: string): Promise<string> {
    const cap = await getCaptchaSolution('/api/auth/captcha');
    const res = await created.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        username,
        password,
        captchaId: cap.captchaId,
        captchaCode: cap.captchaCode,
      },
    });
    expect(res.statusCode).toBe(200);
    return res.json().token as string;
  }

  async function submitPublicClient(
    qrCode: string,
    payload: Record<string, unknown>
  ): Promise<number> {
    const cap = await getCaptchaSolution('/api/public/captcha');
    const res = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${qrCode}`,
      payload: {
        captchaId: cap.captchaId,
        captchaCode: cap.captchaCode,
        privacyAccepted: true,
        ...payload,
      },
    });
    expect(res.statusCode).toBe(201);
    return Number(res.json().submissionId);
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v11-test-'));
    created = await createApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      initAdminUsername: 'boss_v11',
      initAdminPassword: adminPassword,
      initAdminName: '总管理员',
      storageQuotaGb: 40,
      bcryptRounds: 4,
      disableRateLimit: true,
    });

    // Start local lightweight mock HTTP server for Webhook delivery testing
    webhookServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = { raw };
        }
        receivedWebhooks.push({ path: req.url || '/', body: parsed });
        if (req.url === '/fail') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ errcode: 500 }));
          return;
        }
        if (req.url === '/dingtalk-reject') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ errcode: 310000, errmsg: 'ip not in whitelist' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ errcode: 0, errmsg: 'ok' }));
      });
    });

    await new Promise<void>((resolve) => {
      webhookServer.listen(0, '127.0.0.1', () => {
        webhookPort = (webhookServer.address() as AddressInfo).port;
        resolve();
      });
    });

    adminToken = await loginAs('boss_v11', adminPassword);

    // Create Matchmaker A & Matchmaker B
    const resA = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_a_v11',
        displayName: '林老师',
        phone: '13910000001',
        password: 'PasswordA@1',
      },
    });
    expect(resA.statusCode).toBe(201);
    mmAId = resA.json().user.id;
    mmAQr = resA.json().user.qrCode;
    mmAToken = await loginAs('mm_a_v11', 'PasswordA@1');

    const resB = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_b_v11',
        displayName: '周老师',
        phone: '13910000002',
        password: 'PasswordB@1',
      },
    });
    expect(resB.statusCode).toBe(201);
    mmBId = resB.json().user.id;
    mmBQr = resB.json().user.qrCode;
    mmBToken = await loginAs('mm_b_v11', 'PasswordB@1');

    // Submit 2 initial clients (1 for A, 1 for B)
    sub1Id = await submitPublicClient(mmAQr, {
      fullName: '赵子龙',
      gender: 'male',
      phone: '13811110001',
      city: '上海',
      education: '本科',
    });

    sub2Id = await submitPublicClient(mmBQr, {
      fullName: '孙尚香',
      gender: 'female',
      phone: '13811110002',
      city: '南京',
      education: '硕士',
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => webhookServer.close(() => resolve()));
    await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('supports matchmaker & admin profile edit with GB ID validation, guest fields, photo upload/delete, and strict 403 isolation', async () => {
    const validIdCard = makeValidIdCard('310101', '19940820', '331'); // male, Shanghai
    const badCheck = validIdCard[17] === '1' ? '2' : '1';
    const invalidIdCard = `${validIdCard.slice(0, 17)}${badCheck}`;

    // Cross-matchmaker 403 isolation on profile edit
    const crossEdit = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${sub1Id}/profile`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { city: '偷改城市' },
    });
    expect(crossEdit.statusCode).toBe(403);

    // Invalid GB 11643-1999 ID card rejected -> 400
    const badIdRes = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${sub1Id}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { idCard: invalidIdCard },
    });
    expect(badIdRes.statusCode).toBe(400);
    expect(badIdRes.json().code).toBe('INVALID_ID_CARD');

    // Too many guestTags (>10) rejected -> 400
    const tooManyTags = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${sub1Id}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { guestTags: Array.from({ length: 11 }, (_, i) => `标签${i}`) },
    });
    expect(tooManyTags.statusCode).toBe(400);

    // Tag > 16 chars rejected -> 400
    const tooLongTag = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${sub1Id}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { guestTags: ['这是一个超级超级超级超级长超过了十六个字的标签'] },
    });
    expect(tooLongTag.statusCode).toBe(400);

    // Matchmaker A edits own client profile with valid ID card, housing/car, guest fields, nextFollowUpAt
    const editRes = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${sub1Id}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        idCard: validIdCard,
        heightCm: 181,
        weightKg: 74,
        housingStatus: '已购房无贷',
        carStatus: '已购车',
        guestPublicVisible: true,
        guestNickname: '94年·上海阿龙',
        guestTags: ['有房有车', '热爱健身', '有房有车'], // duplicate auto-deduped
        nextFollowUpAt: '2026-12-20',
      },
    });
    expect(editRes.statusCode).toBe(200);
    const updated = editRes.json().item;
    expect(updated.idCardVerifiedFormat).toBe(true);
    expect(updated.idCardRegion).toBe('上海市');
    expect(updated.birthDate).toBe('1994-08-20');
    expect(updated.birthYear).toBe(1994);
    expect(updated.heightCm).toBe(181);
    expect(updated.weightKg).toBe(74);
    expect(updated.housingStatus).toBe('已购房无贷');
    expect(updated.carStatus).toBe('已购车');
    expect(updated.guestPublicVisible).toBe(true);
    expect(updated.guestNickname).toBe('94年·上海阿龙');
    expect(updated.guestTags).toEqual(['有房有车', '热爱健身']);
    expect(updated.nextFollowUpAt).toBe('2026-12-20');

    // Admin can edit any client & receives ownershipLogs including edit_profile
    const adminEdit = await created.app.inject({
      method: 'PUT',
      url: `/api/admin/submissions/${sub1Id}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        phone: '13811119999',
        occupation: '资深架构师',
      },
    });
    expect(adminEdit.statusCode).toBe(200);
    expect(adminEdit.json().item.phoneMasked).toBe('138****9999');
    expect(adminEdit.json().item.occupation).toBe('资深架构师');
    expect(
      adminEdit.json().item.ownershipLogs.some((l: { action: string }) => l.action === 'edit_profile')
    ).toBe(true);

    // Authenticated photo upload & delete + cross-matchmaker 403 isolation
    const pngBuf = await createSamplePng();

    const crossUploadMp = buildMultipart('file', 'p.png', 'image/png', pngBuf);
    const crossUpload = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/photos`,
      headers: {
        authorization: `Bearer ${mmBToken}`,
        'content-type': `multipart/form-data; boundary=${crossUploadMp.boundary}`,
      },
      payload: crossUploadMp.payload,
    });
    expect(crossUpload.statusCode).toBe(403);

    const okUploadMp = buildMultipart('file', 'life1.png', 'image/png', pngBuf);
    const okUpload = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/photos`,
      headers: {
        authorization: `Bearer ${mmAToken}`,
        'content-type': `multipart/form-data; boundary=${okUploadMp.boundary}`,
      },
      payload: okUploadMp.payload,
    });
    expect(okUpload.statusCode).toBe(201);
    const uploadedPhotoId = okUpload.json().photo.id as string;
    expect(uploadedPhotoId).toBeTruthy();

    // Verify photo accessible via /api/media/:photoId
    const mediaRes = await created.app.inject({
      method: 'GET',
      url: `/api/media/${uploadedPhotoId}?type=orig`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(mediaRes.statusCode).toBe(200);
    expect(mediaRes.headers['content-type']).toBe('image/webp');

    // Cross-matchmaker delete -> 403
    const crossDel = await created.app.inject({
      method: 'DELETE',
      url: `/api/matchmaker/submissions/${sub1Id}/photos/${uploadedPhotoId}`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(crossDel.statusCode).toBe(403);

    // Admin uploads a second photo, then Matchmaker A deletes the first photo
    const adminUploadMp = buildMultipart('file', 'life2.png', 'image/png', pngBuf);
    const adminUpload = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${sub1Id}/photos`,
      headers: {
        authorization: `Bearer ${adminToken}`,
        'content-type': `multipart/form-data; boundary=${adminUploadMp.boundary}`,
      },
      payload: adminUploadMp.payload,
    });
    expect(adminUpload.statusCode).toBe(201);
    const secondPhotoId = adminUpload.json().photo.id as string;

    const delRes = await created.app.inject({
      method: 'DELETE',
      url: `/api/matchmaker/submissions/${sub1Id}/photos/${uploadedPhotoId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json().ok).toBe(true);

    // Deleted photo is gone from media API
    const goneMedia = await created.app.inject({
      method: 'GET',
      url: `/api/media/${uploadedPhotoId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(goneMedia.statusCode).toBe(404);

    // Admin deletes second photo
    const adminDel = await created.app.inject({
      method: 'DELETE',
      url: `/api/admin/submissions/${sub1Id}/photos/${secondPhotoId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminDel.statusCode).toBe(200);
  });

  it('supports follow-up timeline CRUD, syncs nextFollowUpAt, and enforces 403 isolation', async () => {
    // Matchmaker B cannot list or add followups on Matchmaker A's client -> 403
    const crossList = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${sub1Id}/followups`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(crossList.statusCode).toBe(403);

    const crossAdd = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/followups`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { category: 'contact', content: '越权测试' },
    });
    expect(crossAdd.statusCode).toBe(403);

    // Invalid category -> 400
    const badCat = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/followups`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { category: 'invalid_cat', content: '测试' },
    });
    expect(badCat.statusCode).toBe(400);

    // Matchmaker A adds first follow-up with nextFollowUpAt
    const f1 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/followups`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        category: 'verify',
        content: '已完成电话初访，核实学历与工作属实',
        nextFollowUpAt: '2026-12-25',
      },
    });
    expect(f1.statusCode).toBe(201);
    expect(f1.json().item.operatorName).toBe('林老师');
    expect(f1.json().item.operatorRole).toBe('matchmaker');
    expect(f1.json().item.nextFollowUpAt).toBe('2026-12-25');

    // Admin adds second follow-up updating nextFollowUpAt
    const f2 = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${sub1Id}/followups`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        category: 'meetup',
        content: '总管理员协调安排周末咖啡厅线下约见',
        nextFollowUpAt: '2026-12-28',
      },
    });
    expect(f2.statusCode).toBe(201);
    expect(f2.json().item.operatorRole).toBe('admin');

    // Submission's nextFollowUpAt was synced to '2026-12-28'
    const subDetail = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${sub1Id}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(subDetail.json().nextFollowUpAt).toBe('2026-12-28');

    // Follow-up list ordered newest first
    const listRes = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions/${sub1Id}/followups`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(listRes.statusCode).toBe(200);
    const items = listRes.json().items;
    expect(items).toHaveLength(2);
    expect(items[0].category).toBe('meetup');
    expect(items[1].category).toBe('verify');
  });

  it('handles commission accounting, dashboard/overview financial totals, and 2-sheet Excel statement export + audit log', async () => {
    // Admin updates sub1 to 'deal' with financial figures (pending commission)
    const dealPatch = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${sub1Id}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        status: 'deal',
        dealAmount: 19800.5,
        commissionRate: 15,
        commissionAmount: 2970.08,
        settlementBatch: '2026-12待结',
        adminNote: 'VIP年卡成交',
      },
    });
    expect(dealPatch.statusCode).toBe(200);
    const item1 = dealPatch.json().item;
    expect(item1.dealAmount).toBe(19800.5);
    expect(item1.commissionRate).toBe(15);
    expect(item1.commissionAmount).toBe(2970.08);
    expect(item1.settlementBatch).toBe('2026-12待结');
    expect(item1.settledAt).toBe('');
    expect(
      item1.ownershipLogs.some((l: { action: string }) => l.action === 'update_commission')
    ).toBe(true);

    // Admin marks sub2 as 'settled' -> auto-fills settledAt!
    const settlePatch = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${sub2Id}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        status: 'settled',
        dealAmount: 10000,
        commissionRate: 20,
        commissionAmount: 2000,
        settlementBatch: '2026-12月结第1批',
      },
    });
    expect(settlePatch.statusCode).toBe(200);
    const item2 = settlePatch.json().item;
    expect(item2.status).toBe('settled');
    expect(item2.settledAt).toBeTruthy();
    expect(item2.dealAmount).toBe(10000);
    expect(item2.commissionAmount).toBe(2000);

    // Admin dashboard aggregates financial totals properly
    const dashRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(dashRes.statusCode).toBe(200);
    const dash = dashRes.json();
    expect(dash.summary.totalDealAmount).toBe(29800.5);
    expect(dash.summary.totalCommissionAmount).toBe(4970.08);
    expect(dash.summary.settledCommissionAmount).toBe(2000);
    expect(dash.summary.pendingCommissionAmount).toBe(2970.08);

    const mmAStat = dash.matchmakerStats.find(
      (s: { matchmakerId: number }) => s.matchmakerId === mmAId
    );
    expect(mmAStat.dealAmount).toBe(19800.5);
    expect(mmAStat.totalCommission).toBe(2970.08);
    expect(mmAStat.settledCommission).toBe(0);
    expect(mmAStat.pendingCommission).toBe(2970.08);

    const mmBStat = dash.matchmakerStats.find(
      (s: { matchmakerId: number }) => s.matchmakerId === mmBId
    );
    expect(mmBStat.dealAmount).toBe(10000);
    expect(mmBStat.settledCommission).toBe(2000);
    expect(mmBStat.pendingCommission).toBe(0);

    // Matchmaker overview returns read-only commission totals + reveal quota
    const ovA = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(ovA.statusCode).toBe(200);
    expect(ovA.json().dealAmount).toBe(19800.5);
    expect(ovA.json().pendingCommission).toBe(2970.08);
    expect(ovA.json().dailyRevealUsed).toBe(0);
    expect(ovA.json().dailyRevealLimit).toBe(30);

    // Export financial commission Excel workbook and inspect both sheets via ExcelJS
    const xlsxRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/export/commissions',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(xlsxRes.statusCode).toBe(200);
    expect(xlsxRes.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    expect(xlsxRes.headers['content-disposition']).toMatch(
      /hongniang-commissions-\d{8}\.xlsx/
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxRes.rawPayload as unknown as ExcelJS.Buffer);
    const summarySheet = wb.getWorksheet('红娘提成汇总表');
    const detailSheet = wb.getWorksheet('成交与提成明细表');
    expect(summarySheet).toBeTruthy();
    expect(detailSheet).toBeTruthy();
    // 1 header + 2 matchmakers + 1 合计 row = 4 rows
    expect(summarySheet!.rowCount).toBe(4);
    const totalRowValues = summarySheet!.getRow(4).values as unknown[];
    expect(totalRowValues[1]).toBe('合计');
    expect(Number(totalRowValues[6])).toBe(29800.5);
    expect(Number(totalRowValues[7])).toBe(4970.08);
    expect(Number(totalRowValues[8])).toBe(2000);
    expect(Number(totalRowValues[9])).toBe(2970.08);
    // 1 header + 2 detail rows = 3 rows
    expect(detailSheet!.rowCount).toBe(3);

    // Verify export_data audit log recorded
    const exportLogs = await created.app.inject({
      method: 'GET',
      url: '/api/admin/audit-logs?action=export_data',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(exportLogs.statusCode).toBe(200);
    expect(exportLogs.json().total).toBeGreaterThanOrEqual(1);
    expect(exportLogs.json().items[0].reason).toContain('导出财务提成对账单');
  });

  it('validates Webhook SSRF protection, test-webhook, and delivers async public submit notifications', async () => {
    // 1. Direct production SSRF validation checks
    expect(() => validateWebhookUrl('http://127.0.0.1:8080/hook', false)).toThrow(/安全限制/);
    expect(() => validateWebhookUrl('http://localhost:3000/hook', false)).toThrow(/安全限制/);
    expect(() => validateWebhookUrl('http://[::1]:8080/hook', false)).toThrow(/安全限制/);
    expect(() => validateWebhookUrl('http://169.254.169.254/latest/meta-data/', false)).toThrow(
      /安全限制/
    );
    expect(() => validateWebhookUrl('http://10.0.0.1/internal', false)).toThrow(/安全限制/);
    expect(() => validateWebhookUrl('http://192.168.1.10/hook', false)).toThrow(/安全限制/);
    expect(() => validateWebhookUrl('http://172.16.0.5/hook', false)).toThrow(/安全限制/);
    expect(() => validateWebhookUrl('file:///etc/passwd', false)).toThrow(/仅支持/);
    expect(validateWebhookUrl('https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=abc', false).hostname).toBe(
      'qyapi.weixin.qq.com'
    );

    // 2. HTTP endpoint rejects private metadata IP even in test mode
    const ssrfRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/settings/test-webhook',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        webhookType: 'custom',
        webhookUrl: 'http://169.254.169.254/latest/meta-data/',
      },
    });
    expect(ssrfRes.statusCode).toBe(400);
    expect(ssrfRes.json().code).toBe('WEBHOOK_SSRF_BLOCKED');

    // 3. Configure webhook pointing to local mock server in test env
    const hookUrl = `http://127.0.0.1:${webhookPort}/hook`;
    const saveSettings = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        webhookEnabled: true,
        webhookType: 'custom',
        webhookUrl: hookUrl,
        webhookNotifyCollision: true,
      },
    });
    expect(saveSettings.statusCode).toBe(200);
    expect(saveSettings.json().webhookEnabled).toBe(true);
    expect(saveSettings.json().webhookUrl).toBe(hookUrl);

    // 4. POST /api/admin/settings/test-webhook succeeds synchronously
    receivedWebhooks.length = 0;
    const testRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/settings/test-webhook',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {},
    });
    expect(testRes.statusCode).toBe(200);
    expect(testRes.json().ok).toBe(true);
    expect(testRes.json().statusCode).toBe(200);
    expect(receivedWebhooks).toHaveLength(1);
    expect(receivedWebhooks[0].body.event).toBe('webhook.test');

    // 4b. DingTalk/WeCom HTTP 200 with non-zero errcode MUST surface as 502 WEBHOOK_PROVIDER_ERROR
    const rejectRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/settings/test-webhook',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        webhookType: 'dingtalk',
        webhookUrl: `http://127.0.0.1:${webhookPort}/dingtalk-reject`,
      },
    });
    expect(rejectRes.statusCode).toBe(502);
    expect(rejectRes.json().code).toBe('WEBHOOK_PROVIDER_ERROR');
    expect(rejectRes.json().error).toContain('310000');

    // 5. Public submission triggers async non-blocking webhook delivery (masked phone only!)
    receivedWebhooks.length = 0;
    const newSubId = await submitPublicClient(mmAQr, {
      fullName: '诸葛亮',
      gender: 'male',
      phone: '13822223333',
      city: '成都',
      birthYear: 1992,
    });

    // Wait briefly for async fire-and-forget fetch to hit local mock server
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(receivedWebhooks.length).toBeGreaterThanOrEqual(1);
    const delivered = receivedWebhooks[0].body;
    expect(delivered.event).toBe('submission.created');
    expect(delivered.submissionId).toBe(newSubId);
    expect(delivered.fullName).toBe('诸葛亮');
    expect(delivered.phoneMasked).toBe('138****3333');
    expect(JSON.stringify(delivered)).not.toContain('13822223333');
    expect(delivered.ownerMatchmakerName).toBe('林老师');
    expect(delivered.isCollision).toBe(false);

    // Disable webhook after test
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { webhookEnabled: false },
    });
  });

  it('enforces maxPhotos, 95% storage block on authenticated photo upload, and respects webhookNotifyCollision=false', async () => {
    // Set maxPhotos = 1 temporarily and verify 2nd upload rejected with 400 TOO_MANY_PHOTOS
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { maxPhotos: 1 },
    });

    const pngBuf = await createSamplePng(16, 185, 129);
    const mp1 = buildMultipart('file', 'p1.png', 'image/png', pngBuf);
    const u1 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/photos`,
      headers: {
        authorization: `Bearer ${mmAToken}`,
        'content-type': `multipart/form-data; boundary=${mp1.boundary}`,
      },
      payload: mp1.payload,
    });
    expect(u1.statusCode).toBe(201);
    const p1Id = u1.json().photo.id as string;

    const mp2 = buildMultipart('file', 'p2.png', 'image/png', pngBuf);
    const u2 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/photos`,
      headers: {
        authorization: `Bearer ${mmAToken}`,
        'content-type': `multipart/form-data; boundary=${mp2.boundary}`,
      },
      payload: mp2.payload,
    });
    expect(u2.statusCode).toBe(400);
    expect(u2.json().code).toBe('TOO_MANY_PHOTOS');

    // Restore maxPhotos = 5 and clean up photo
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { maxPhotos: 5 },
    });
    await created.app.inject({
      method: 'DELETE',
      url: `/api/admin/submissions/${sub1Id}/photos/${p1Id}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });

    // Simulate 96% disk usage -> authenticated photo upload must return 507 STORAGE_FULL_BLOCKED
    const prevSim = created.ctx.config.simulatedStorageUsagePercent;
    created.ctx.config.simulatedStorageUsagePercent = 96;
    try {
      const mpBlocked = buildMultipart('file', 'blocked.png', 'image/png', pngBuf);
      const blockedRes = await created.app.inject({
        method: 'POST',
        url: `/api/admin/submissions/${sub1Id}/photos`,
        headers: {
          authorization: `Bearer ${adminToken}`,
          'content-type': `multipart/form-data; boundary=${mpBlocked.boundary}`,
        },
        payload: mpBlocked.payload,
      });
      expect(blockedRes.statusCode).toBe(507);
      expect(blockedRes.json().code).toBe('STORAGE_FULL_BLOCKED');
    } finally {
      created.ctx.config.simulatedStorageUsagePercent = prevSim;
    }

    // Verify wecom/dingtalk/feishu payload test-webhook & webhookNotifyCollision = false suppresses collision push
    const hookUrl = `http://127.0.0.1:${webhookPort}/hook`;
    for (const wType of ['wecom', 'dingtalk', 'feishu'] as const) {
      receivedWebhooks.length = 0;
      const res = await created.app.inject({
        method: 'POST',
        url: '/api/admin/settings/test-webhook',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { webhookType: wType, webhookUrl: hookUrl },
      });
      expect(res.statusCode).toBe(200);
      expect(receivedWebhooks).toHaveLength(1);
    }

    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        webhookEnabled: true,
        webhookType: 'wecom',
        webhookUrl: hookUrl,
        webhookNotifyCollision: false,
      },
    });
    receivedWebhooks.length = 0;

    // Duplicate phone of 诸葛亮 (13822223333) -> collision -> MUST NOT fire webhook when webhookNotifyCollision=false
    await submitPublicClient(mmBQr, {
      fullName: '诸葛亮',
      gender: 'male',
      phone: '13822223333',
      city: '成都',
    });
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(receivedWebhooks).toHaveLength(0);

    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { webhookEnabled: false, webhookNotifyCollision: true },
    });
  });

  it('enforces daily reveal limit (429), logs reveal_limit_hit, exempts admin, and serves /api/admin/audit-logs', async () => {
    // Sanity-check Shanghai today start ISO helper
    const shStart = getShanghaiTodayStartIso(Date.parse('2026-12-06T05:00:00.000Z'));
    expect(shStart).toBe('2026-12-05T16:00:00.000Z');

    // Set dailyRevealLimit = 2
    const setLimit = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { dailyRevealLimit: 2 },
    });
    expect(setLimit.statusCode).toBe(200);
    expect(setLimit.json().dailyRevealLimit).toBe(2);

    // Reveal 1 -> OK (1/2)
    const r1 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/reveal`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().dailyRevealUsed).toBe(1);
    expect(r1.json().dailyRevealLimit).toBe(2);

    // Reveal 2 -> OK (2/2)
    const r2 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/reveal`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(r2.statusCode).toBe(200);
    expect(r2.json().dailyRevealUsed).toBe(2);

    // Reveal 3 -> 429 DAILY_REVEAL_LIMIT_EXCEEDED + logs reveal_limit_hit
    const r3 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/reveal`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(r3.statusCode).toBe(429);
    expect(r3.json().code).toBe('DAILY_REVEAL_LIMIT_EXCEEDED');
    expect(r3.json().details).toEqual({ used: 2, limit: 2 });

    // Admin is NEVER blocked by dailyRevealLimit (even calling reveal 3 times)
    for (let i = 0; i < 3; i++) {
      const adminReveal = await created.app.inject({
        method: 'POST',
        url: `/api/admin/submissions/${sub1Id}/reveal`,
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(adminReveal.statusCode).toBe(200);
    }

    // Verify GET /api/admin/audit-logs filtering + todayRevealUsage
    const auditHit = await created.app.inject({
      method: 'GET',
      url: `/api/admin/audit-logs?action=reveal_limit_hit&operatorId=${mmAId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(auditHit.statusCode).toBe(200);
    const auditData = auditHit.json();
    expect(auditData.total).toBe(1);
    expect(auditData.items[0].action).toBe('reveal_limit_hit');
    expect(auditData.items[0].operatorName).toBe('林老师');
    expect(auditData.items[0].operatorRole).toBe('matchmaker');
    expect(auditData.items[0].submissionFullName).toBe('赵子龙');
    expect(auditData.dailyRevealLimit).toBe(2);

    // todayRevealUsage sorted by usedToday DESC with 林老师 at top (used=2, hit=1)
    expect(auditData.todayRevealUsage.length).toBeGreaterThanOrEqual(2);
    expect(auditData.todayRevealUsage[0].userId).toBe(mmAId);
    expect(auditData.todayRevealUsage[0].usedToday).toBe(2);
    expect(auditData.todayRevealUsage[0].limit).toBe(2);
    expect(auditData.todayRevealUsage[0].hitLimitToday).toBe(1);

    // Keyword search in audit logs works
    const kwAudit = await created.app.inject({
      method: 'GET',
      url: `/api/admin/audit-logs?keyword=${encodeURIComponent('赵子龙')}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(kwAudit.statusCode).toBe(200);
    expect(kwAudit.json().total).toBeGreaterThanOrEqual(3);

    // Setting dailyRevealLimit = 0 means unlimited -> Matchmaker A can reveal again
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { dailyRevealLimit: 0 },
    });
    const rUnlimited = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/reveal`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(rUnlimited.statusCode).toBe(200);
    expect(rUnlimited.json().dailyRevealLimit).toBe(0);
  });
});
