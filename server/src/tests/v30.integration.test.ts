import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { initDatabase, runMigrations } from '../db/index.js';
import type {
  AdminBackupsResponse,
  AdminDashboardResponse,
  ForgotPasswordGuideResponse,
  ProfileChangeRequestItem,
  PublicGuestShareCardResponse,
  RecommendationCandidate,
  StaffMatchRequestItem,
} from '../types.js';
import { resolveUploadPath } from '../utils/image.js';
import { buildDailyDigestSnapshot, buildDailyDigestWebhookBody } from '../utils/webhook.js';
import { getSystemSettings } from '../db/settings.js';

function buildMultipart(
  fieldName: string,
  filename: string,
  contentType: string,
  content: Buffer
): { payload: Buffer; boundary: string } {
  const boundary = `----VitestV30${Date.now()}${Math.random().toString(16).slice(2)}`;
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

async function createSamplePng(r = 180, g = 40, b = 90): Promise<Buffer> {
  return sharp({
    create: { width: 280, height: 220, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer();
}

describe('Hongniang V3.0 Idempotent Live SQLite Migration (V2.4.1 -> V3.0)', () => {
  it('adds is_slimmed, match_requests soft-delete columns & index, and profile_change_requests table without losing rows and stays idempotent', async () => {
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v241-to-v30-'));
    try {
      const dbPath = path.join(migDir, 'hongniang.db');
      const oldDb = new DatabaseSync(dbPath);
      oldDb.exec('PRAGMA foreign_keys = ON;');

      // Exact pre-V3.0 schema WITHOUT is_slimmed, WITHOUT match_requests.is_deleted/deleted_at/deleted_by_user_id, WITHOUT profile_change_requests
      oldDb.exec(`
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
          guest_code TEXT NOT NULL DEFAULT '',
          client_password_hash TEXT NOT NULL DEFAULT '',
          client_email TEXT NOT NULL DEFAULT '',
          soul_profile_json TEXT NOT NULL DEFAULT '{}',
          guest_display_mode TEXT NOT NULL DEFAULT 'surname',
          guest_honorific TEXT NOT NULL DEFAULT '',
          owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          source_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          status TEXT NOT NULL DEFAULT 'new',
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
          housing_status TEXT NOT NULL DEFAULT '',
          car_status TEXT NOT NULL DEFAULT '',
          guest_public_visible INTEGER NOT NULL DEFAULT 0,
          is_featured INTEGER NOT NULL DEFAULT 0,
          is_paired INTEGER NOT NULL DEFAULT 0,
          paired_at TEXT NOT NULL DEFAULT '',
          paired_story_id INTEGER DEFAULT NULL,
          guest_nickname TEXT NOT NULL DEFAULT '',
          guest_tags_json TEXT NOT NULL DEFAULT '[]',
          next_follow_up_at TEXT NOT NULL DEFAULT '',
          deal_amount_fen INTEGER NOT NULL DEFAULT 0,
          commission_rate REAL NOT NULL DEFAULT 0,
          commission_amount_fen INTEGER NOT NULL DEFAULT 0,
          settled_at TEXT NOT NULL DEFAULT '',
          settlement_batch TEXT NOT NULL DEFAULT '',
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
          photo_type TEXT NOT NULL DEFAULT 'raw',
          orig_path TEXT NOT NULL,
          thumb_path TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          mime_type TEXT NOT NULL DEFAULT 'image/webp',
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
        CREATE TABLE submission_followups (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          operator_user_id INTEGER NOT NULL REFERENCES users(id),
          category TEXT NOT NULL DEFAULT 'contact',
          content TEXT NOT NULL,
          next_follow_up_at TEXT NOT NULL DEFAULT '',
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
        CREATE TABLE guest_likes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          created_at TEXT NOT NULL,
          UNIQUE(from_submission_id, to_submission_id)
        );
        CREATE TABLE match_requests (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          handler_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          is_mutual INTEGER NOT NULL DEFAULT 0,
          note TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','contacted','evaluating','agreed','meetup','completed','closed')),
          matchmaker_reply TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE match_request_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          match_request_id INTEGER NOT NULL REFERENCES match_requests(id) ON DELETE CASCADE,
          status TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          operator_user_id INTEGER REFERENCES users(id),
          operator_name TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        CREATE TABLE success_stories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          match_request_id INTEGER UNIQUE REFERENCES match_requests(id) ON DELETE SET NULL,
          source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('auto', 'manual')),
          message TEXT NOT NULL,
          guest_a_label TEXT NOT NULL DEFAULT '',
          guest_b_label TEXT NOT NULL DEFAULT '',
          guest_a_submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
          guest_b_submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
          pair_key TEXT NOT NULL DEFAULT '',
          matchmaker_name TEXT NOT NULL DEFAULT '',
          celebrated_date TEXT NOT NULL DEFAULT '',
          is_visible INTEGER NOT NULL DEFAULT 1,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      const now = '2026-11-15T10:00:00.000Z';
      oldDb
        .prepare(
          `INSERT INTO users (id, username, password_hash, role, display_name, phone, qr_code, is_active, must_change_password, form_config_json, created_at, updated_at)
           VALUES (1, 'adm30', 'h', 'admin', '老板', '', 'ADM30001', 1, 0, '{}', ?, ?)`
        )
        .run(now, now);
      oldDb
        .prepare(
          `INSERT INTO submissions (
             id, guest_code, owner_matchmaker_id, source_matchmaker_id, status, locked_until,
             full_name, gender, phone_enc, phone_masked, phone_hash, created_at, updated_at
           ) VALUES
             (1, 'FC-MIG001', 1, 1, 'verified', ?, '迁移男', 'male', 'e1', '138****0001', 'h1', ?, ?),
             (2, 'FC-MIG002', 1, 1, 'verified', ?, '迁移女', 'female', 'e2', '138****0002', 'h2', ?, ?)`
        )
        .run(now, now, now, now, now, now);
      oldDb
        .prepare(
          `INSERT INTO match_requests (id, from_submission_id, to_submission_id, handler_matchmaker_id, is_mutual, note, status, matchmaker_reply, created_at, updated_at)
           VALUES (10, 1, 2, 1, 0, '旧牵线单', 'contacted', '已沟通', ?, ?)`
        )
        .run(now, now);

      oldDb.close();

      // Upgrade via initDatabase (SCHEMA_SQL + runMigrations)
      const cfg = createConfig({ nodeEnv: 'test', dataDir: migDir, bcryptRounds: 4 });
      const db = await initDatabase(cfg);

      // Verify submissions.is_slimmed
      const subCols = new Set(
        (db.prepare(`PRAGMA table_info(submissions)`).all() as Array<{ name: string }>).map(
          (c) => c.name
        )
      );
      expect(subCols.has('is_slimmed')).toBe(true);
      const slimRow = db.prepare(`SELECT is_slimmed FROM submissions WHERE id = 1`).get() as {
        is_slimmed: number;
      };
      expect(slimRow.is_slimmed).toBe(0);

      // Verify match_requests soft-delete columns & index
      const mrCols = new Set(
        (db.prepare(`PRAGMA table_info(match_requests)`).all() as Array<{ name: string }>).map(
          (c) => c.name
        )
      );
      expect(mrCols.has('is_deleted')).toBe(true);
      expect(mrCols.has('deleted_at')).toBe(true);
      expect(mrCols.has('deleted_by_user_id')).toBe(true);
      const mrRow = db
        .prepare(`SELECT is_deleted, deleted_at, deleted_by_user_id, note FROM match_requests WHERE id = 10`)
        .get() as { is_deleted: number; deleted_at: string; deleted_by_user_id: number | null; note: string };
      expect(mrRow).toEqual({
        is_deleted: 0,
        deleted_at: '',
        deleted_by_user_id: null,
        note: '旧牵线单',
      });

      const mrIdx = db
        .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name='idx_match_requests_deleted'`)
        .get() as { name: string } | undefined;
      expect(mrIdx?.name).toBe('idx_match_requests_deleted');

      // Verify profile_change_requests table & indexes
      const pcrTbl = db
        .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='profile_change_requests'`)
        .get() as { name: string } | undefined;
      expect(pcrTbl?.name).toBe('profile_change_requests');

      // Verify idempotency & FK check
      runMigrations(db);
      expect(db.prepare(`PRAGMA foreign_key_check`).all()).toEqual([]);
      db.close();
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

describe('Hongniang V3.0 Full-Stack Enhancement Wave (Features A-H)', () => {
  let tmpDir: string;
  let created: CreatedApp;
  const adminPassword = 'AdminV30@2026!';
  const mmAPassword = 'PasswordA@30';
  const mmBPassword = 'PasswordB@30';
  let adminToken = '';

  let mmAId = 0;
  let mmAQr = '';
  let mmAToken = '';

  let mmBId = 0;
  let mmBQr = '';
  let mmBToken = '';

  async function solveCaptcha(
    endpoint: '/api/auth/captcha' | '/api/public/captcha' | '/api/client/captcha'
  ) {
    const res = await created.app.inject({ method: 'GET', url: endpoint });
    expect(res.statusCode).toBe(200);
    const data = res.json() as { captchaId: string; svg: string };
    const code = created.ctx.captcha.getCodeForTest(data.captchaId);
    return { captchaId: data.captchaId, captchaCode: code! };
  }

  async function loginStaff(username: string, password: string): Promise<string> {
    const cap = await solveCaptcha('/api/auth/captcha');
    const res = await created.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username, password, ...cap },
    });
    expect(res.statusCode).toBe(200);
    return res.json().token as string;
  }

  async function submitPublic(qrCode: string, payload: Record<string, unknown>) {
    const cap = await solveCaptcha('/api/public/captcha');
    return created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${qrCode}`,
      payload: {
        ...cap,
        privacyAccepted: true,
        ...payload,
      },
    });
  }

  async function uploadStaffPhoto(
    token: string,
    submissionId: number,
    photoType: 'raw' | 'showcase' = 'showcase'
  ): Promise<string> {
    const png = await createSamplePng();
    const mp = buildMultipart('file', 'photo.png', 'image/png', png);
    const res = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${submissionId}/photos?photoType=${photoType}`,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': `multipart/form-data; boundary=${mp.boundary}`,
      },
      payload: mp.payload,
    });
    expect(res.statusCode).toBe(201);
    return String(res.json().photo.id);
  }

  async function createGuest(
    qrCode: string,
    staffToken: string,
    opts: {
      fullName: string;
      gender: 'male' | 'female';
      birthYear: number;
      phone: string;
      wechat?: string;
      city?: string;
      education?: string;
      occupation?: string;
      housingStatus?: string;
      carStatus?: string;
      guestPublicVisible?: boolean;
      isFeatured?: boolean;
      status?: string;
      clientPassword?: string;
      soulProfile?: Record<string, unknown>;
    }
  ) {
    const res = await submitPublic(qrCode, {
      fullName: opts.fullName,
      gender: opts.gender,
      birthYear: opts.birthYear,
      phone: opts.phone,
      wechat: opts.wechat ?? `wx_${opts.phone.slice(-4)}`,
      city: opts.city ?? '上海',
      education: opts.education ?? '本科',
      occupation: opts.occupation ?? '产品经理',
      maritalStatus: '未婚',
      ...(opts.clientPassword ? { clientPassword: opts.clientPassword } : {}),
      ...(opts.soulProfile ? { soulProfile: opts.soulProfile } : {}),
    });
    expect(res.statusCode).toBe(201);
    const data = res.json();
    const submissionId = Number(data.submissionId);
    const guestCode = String(data.guestCode);
    const clientToken = data.clientToken ? String(data.clientToken) : '';

    if (
      opts.guestPublicVisible ||
      opts.isFeatured ||
      opts.housingStatus ||
      opts.carStatus
    ) {
      const edit = await created.app.inject({
        method: 'PUT',
        url: `/api/matchmaker/submissions/${submissionId}/profile`,
        headers: { authorization: `Bearer ${staffToken}` },
        payload: {
          ...(opts.guestPublicVisible !== undefined
            ? { guestPublicVisible: opts.guestPublicVisible }
            : {}),
          ...(opts.isFeatured !== undefined ? { isFeatured: opts.isFeatured } : {}),
          ...(opts.housingStatus ? { housingStatus: opts.housingStatus } : {}),
          ...(opts.carStatus ? { carStatus: opts.carStatus } : {}),
        },
      });
      expect(edit.statusCode).toBe(200);
    }

    if (opts.status) {
      const st = await created.app.inject({
        method: 'PATCH',
        url: `/api/matchmaker/submissions/${submissionId}`,
        headers: { authorization: `Bearer ${staffToken}` },
        payload: { status: opts.status },
      });
      expect(st.statusCode).toBe(200);
    }

    return { submissionId, guestCode, clientToken };
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v30-e2e-'));
    created = await createApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      initAdminUsername: 'boss_v30',
      initAdminPassword: adminPassword,
      initAdminName: '总管理员',
      storageQuotaGb: 40,
      bcryptRounds: 4,
      disableRateLimit: true,
    });

    adminToken = await loginStaff('boss_v30', adminPassword);

    const resA = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_a_v30',
        displayName: '张红娘',
        phone: '13930001001',
        password: mmAPassword,
      },
    });
    expect(resA.statusCode).toBe(201);
    mmAId = resA.json().user.id;
    mmAQr = resA.json().user.qrCode;
    mmAToken = await loginStaff('mm_a_v30', mmAPassword);

    await created.app.inject({
      method: 'PUT',
      url: '/api/matchmaker/form-config',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        formConfig: {
          title: '非诚勿扰登记',
          subtitle: '张红娘专线',
          intro: '专业服务',
          contactWechat: 'zhang_vx_v30',
          themeColor: '#e11d48',
          privacyNotice: '严格保护',
          extraFields: [],
        },
      },
    });

    const resB = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_b_v30',
        displayName: '李红娘',
        phone: '13930001002',
        password: mmBPassword,
      },
    });
    expect(resB.statusCode).toBe(201);
    mmBId = resB.json().user.id;
    mmBQr = resB.json().user.qrCode;
    mmBToken = await loginStaff('mm_b_v30', mmBPassword);

    await created.app.inject({
      method: 'PUT',
      url: '/api/matchmaker/form-config',
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: {
        formConfig: {
          title: '非诚勿扰登记',
          subtitle: '李红娘专线',
          intro: '专业服务',
          contactWechat: 'li_vx_v30',
          themeColor: '#e11d48',
          privacyNotice: '严格保护',
          extraFields: [],
        },
      },
    });
  });

  afterAll(async () => {
    await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('Feature A: searches match requests and soft-deletes retaining only directional edge (hidden from default lists & client, visible in deletedMode=only, preserves paired couples)', async () => {
    const gM = await createGuest(mmAQr, mmAToken, {
      fullName: '刘方向男',
      gender: 'male',
      birthYear: 1993,
      phone: '13830000001',
      guestPublicVisible: true,
      clientPassword: 'PassDirM30',
    });
    const gF = await createGuest(mmBQr, mmBToken, {
      fullName: '陈方向女',
      gender: 'female',
      birthYear: 1995,
      phone: '13830000002',
      guestPublicVisible: true,
      clientPassword: 'PassDirF30',
    });

    // V4.2 default enables VIP paywall on client match-requests; disable for legacy V3.0 soft-delete test
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { vipRequireForMatchRequest: false },
    });

    const reqRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${gM.clientToken}` },
      payload: { toGuestCode: gF.guestCode, note: '非常期待认识陈女士' },
    });
    expect(reqRes.statusCode).toBe(201);
    const reqId = Number(reqRes.json().request.id);

    // Search works by guestCode, fullName, handler name, and note!
    for (const q of [gM.guestCode, gF.guestCode, '刘方向男', '张红娘', '非常期待']) {
      const sRes = await created.app.inject({
        method: 'GET',
        url: `/api/matchmaker/match-requests?search=${encodeURIComponent(q)}`,
        headers: { authorization: `Bearer ${mmAToken}` },
      });
      expect(sRes.statusCode).toBe(200);
      expect(sRes.json().items.some((r: StaffMatchRequestItem) => r.id === reqId)).toBe(true);
    }

    // Cross-matchmaker DELETE -> 403
    const crossDel = await created.app.inject({
      method: 'DELETE',
      url: `/api/matchmaker/match-requests/${reqId}`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(crossDel.statusCode).toBe(403);

    // Matchmaker A soft-deletes the pending match request
    const delRes = await created.app.inject({
      method: 'DELETE',
      url: `/api/matchmaker/match-requests/${reqId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json()).toEqual({ ok: true, id: reqId });

    // Default staff list & admin list & pendingCount & client list ALL exclude soft-deleted record!
    const activeMm = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(activeMm.json().items.some((r: StaffMatchRequestItem) => r.id === reqId)).toBe(false);
    expect(activeMm.json().pendingCount).toBe(0);

    const activeClient = await created.app.inject({
      method: 'GET',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${gM.clientToken}` },
    });
    expect(activeClient.json().items).toHaveLength(0);

    // deletedMode=only AND status=deleted return the directional record with wiped note/reply/logs!
    for (const qs of ['deletedMode=only', 'status=deleted']) {
      const delList = await created.app.inject({
        method: 'GET',
        url: `/api/matchmaker/match-requests?${qs}`,
        headers: { authorization: `Bearer ${mmAToken}` },
      });
      expect(delList.statusCode).toBe(200);
      const found = (delList.json().items as StaffMatchRequestItem[]).find((r) => r.id === reqId)!;
      expect(found).toBeTruthy();
      expect(found.isDeleted).toBe(true);
      expect(found.deletedAt.length).toBeGreaterThan(10);
      expect(found.deletedByName).toBe('张红娘');
      expect(found.fromSubmissionId).toBe(gM.submissionId);
      expect(found.toSubmissionId).toBe(gF.submissionId);
      expect(found.note).toBe('');
      expect(found.matchmakerReply).toBe('');
      expect(found.progressLogs).toEqual([]);
    }

    // Soft-deleting a completed match request MUST NOT unpair the couple or remove success_stories!
    const compCreate = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        fromSubmissionId: gM.submissionId,
        toSubmissionId: gF.submissionId,
        status: 'completed',
      },
    });
    expect(compCreate.statusCode).toBe(201);
    const compId = Number(compCreate.json().item.id);

    const delComp = await created.app.inject({
      method: 'DELETE',
      url: `/api/admin/match-requests/${compId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(delComp.statusCode).toBe(200);

    const detM = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${gM.submissionId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(detM.json().isPaired).toBe(true);
    expect(detM.json().pairedStoryId).toBeGreaterThan(0);
  });

  it('Feature B: orders submissions (active -> expired -> paired -> invalid) and computes expiringSoonCount across filter, overview, dashboard, and daily digest', async () => {
    // Create 4 submissions under a fresh city '温州' to isolate ordering assertions cleanly
    const sActive = await createGuest(mmAQr, mmAToken, {
      fullName: '序一活跃',
      gender: 'male',
      birthYear: 1994,
      phone: '13831000001',
      city: '温州',
      status: 'verified',
    });
    const sExpired = await createGuest(mmAQr, mmAToken, {
      fullName: '序二超期',
      gender: 'female',
      birthYear: 1995,
      phone: '13831000002',
      city: '温州',
      status: 'verified',
    });
    const sPaired = await createGuest(mmAQr, mmAToken, {
      fullName: '序三脱单',
      gender: 'male',
      birthYear: 1992,
      phone: '13831000003',
      city: '温州',
      status: 'verified',
    });
    const sInvalid = await createGuest(mmAQr, mmAToken, {
      fullName: '序四作废',
      gender: 'female',
      birthYear: 1996,
      phone: '13831000004',
      city: '温州',
      status: 'invalid',
    });

    // Make sExpired locked_until in the past; make sActive expiring in 3 days; mark sPaired paired
    const pastIso = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    const soonIso = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    created.ctx.db
      .prepare(`UPDATE submissions SET locked_until = ? WHERE id = ?`)
      .run(pastIso, sExpired.submissionId);
    created.ctx.db
      .prepare(`UPDATE submissions SET locked_until = ? WHERE id = ?`)
      .run(soonIso, sActive.submissionId);

    await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sPaired.submissionId}/pair`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { partnerMode: 'external', publishToBanner: false },
    });

    // Even though sInvalid > sPaired > sExpired > sActive by created_at/id, priority order puts [sActive, sExpired, sPaired, sInvalid]!
    const orderedRes = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions?keyword=${encodeURIComponent('温州')}&pageSize=20`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(orderedRes.statusCode).toBe(200);
    const orderedIds = (orderedRes.json().items as Array<{ id: number }>).map((i) => i.id);
    expect(orderedIds).toEqual([
      sActive.submissionId,
      sExpired.submissionId,
      sPaired.submissionId,
      sInvalid.submissionId,
    ]);

    // Expiring-soon filter returns ONLY sActive (locked_until within 7 days, single, active)!
    const expFilter = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/submissions?expiringDays=7',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(expFilter.statusCode).toBe(200);
    expect(expFilter.json().items.map((i: { id: number }) => i.id)).toEqual([sActive.submissionId]);

    // Overview, Dashboard, and Daily Digest all report expiringSoonCount >= 1
    const ov = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(ov.json().expiringSoonCount).toBe(1);

    const dash = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(dash.json().summary.expiringSoonCount).toBeGreaterThanOrEqual(1);

    const settings = getSystemSettings(created.ctx.db, created.ctx.config);
    const digestSnap = buildDailyDigestSnapshot(created.ctx.db, created.ctx.config, settings);
    expect(digestSnap.summary.expiringSoonCount).toBeGreaterThanOrEqual(1);
    const digestWecom = buildDailyDigestWebhookBody(
      'wecom',
      settings.orgName,
      'http://localhost/admin',
      digestSnap.summary,
      digestSnap.topDueMatchmakers
    ) as { markdown: { content: string } };
    expect(digestWecom.markdown.content).toContain('近 7 天保护期即将到期');
  });

  it('Feature C: dual-mode submission delete (slim_photos preserves core PII & frees disk; delete_all requires password, blocks matchmaker on deal/settled, and controls collision hash)', async () => {
    // 1. slim_photos test
    const gSlim = await createGuest(mmAQr, mmAToken, {
      fullName: '瘦身嘉宾',
      gender: 'female',
      birthYear: 1995,
      phone: '13832000001',
      wechat: 'slim_vx_01',
      guestPublicVisible: true,
      isFeatured: true,
      soulProfile: { mbti: 'ENFP', bio: '热爱旅行' },
    });
    const rawId = await uploadStaffPhoto(mmAToken, gSlim.submissionId, 'raw');
    const showId = await uploadStaffPhoto(mmAToken, gSlim.submissionId, 'showcase');

    const photoPaths = created.ctx.db
      .prepare(`SELECT orig_path, thumb_path FROM submission_photos WHERE submission_id = ?`)
      .all(gSlim.submissionId) as Array<{ orig_path: string; thumb_path: string }>;
    expect(photoPaths).toHaveLength(2);
    for (const p of photoPaths) {
      expect(fs.existsSync(resolveUploadPath(created.ctx.config.uploadsDir, p.orig_path))).toBe(true);
    }

    // Cross-matchmaker 403
    const crossSlim = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${gSlim.submissionId}/delete`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { mode: 'slim_photos' },
    });
    expect(crossSlim.statusCode).toBe(403);

    // Owner runs slim_photos
    const slimRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${gSlim.submissionId}/delete`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { mode: 'slim_photos', reason: '客户暂不活跃释放空间' },
    });
    expect(slimRes.statusCode).toBe(200);
    expect(slimRes.json().ok).toBe(true);
    expect(slimRes.json().mode).toBe('slim_photos');
    expect(slimRes.json().deletedPhotoCount).toBe(2);
    expect(slimRes.json().freedBytes).toBeGreaterThan(0);
    expect(slimRes.json().submission.isSlimmed).toBe(true);
    expect(slimRes.json().submission.guestPublicVisible).toBe(false);
    expect(slimRes.json().submission.isFeatured).toBe(false);
    expect(slimRes.json().submission.fullName).toBe('瘦身嘉宾');
    expect(slimRes.json().submission.wechat).toBe('slim_vx_01');
    expect(slimRes.json().submission.photoCount).toBe(0);
    expect(slimRes.json().submission.soulProfile.bio).toBe('');

    // Physical files unlinked from disk!
    for (const p of photoPaths) {
      expect(fs.existsSync(resolveUploadPath(created.ctx.config.uploadsDir, p.orig_path))).toBe(false);
      expect(fs.existsSync(resolveUploadPath(created.ctx.config.uploadsDir, p.thumb_path))).toBe(false);
    }
    expect(rawId).toBeTruthy();
    expect(showId).toBeTruthy();

    // 2. delete_all tests: password required, deal/settled blocked for matchmaker, keepCollisionHash enforced for matchmaker vs optional for admin
    const gDeal = await createGuest(mmAQr, mmAToken, {
      fullName: '已成交不可删',
      gender: 'male',
      birthYear: 1990,
      phone: '13832000002',
      status: 'deal',
    });
    const badPwd = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${gDeal.submissionId}/delete`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { mode: 'delete_all', password: 'WrongPassword!' },
    });
    expect(badPwd.statusCode).toBe(401);
    expect(badPwd.json().code).toBe('INVALID_PASSWORD');

    const dealBlocked = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${gDeal.submissionId}/delete`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { mode: 'delete_all', password: mmAPassword },
    });
    expect(dealBlocked.statusCode).toBe(403);

    // Matchmaker deletes non-deal submission via DELETE .../purge alias -> ALWAYS keeps collision fingerprint even if keepCollisionHash: false!
    const gMmPurge = await createGuest(mmAQr, mmAToken, {
      fullName: '红娘彻底删除',
      gender: 'female',
      birthYear: 1996,
      phone: '13832000003',
    });
    const mmPurgeHashRow = created.ctx.db
      .prepare(`SELECT phone_hash FROM submissions WHERE id = ?`)
      .get(gMmPurge.submissionId) as { phone_hash: string };

    const mmPurgeRes = await created.app.inject({
      method: 'DELETE',
      url: `/api/matchmaker/submissions/${gMmPurge.submissionId}/purge`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { mode: 'delete_all', password: mmAPassword, keepCollisionHash: false },
    });
    expect(mmPurgeRes.statusCode).toBe(200);
    expect(mmPurgeRes.json().mode).toBe('delete_all');
    expect(
      created.ctx.db.prepare(`SELECT id FROM submissions WHERE id = ?`).get(gMmPurge.submissionId)
    ).toBeUndefined();
    // Collision fingerprint MUST still exist!
    expect(
      created.ctx.db
        .prepare(`SELECT id FROM attribution_fingerprints WHERE phone_hash = ?`)
        .get(mmPurgeHashRow.phone_hash)
    ).toBeTruthy();

    // Admin deletes gDeal with keepCollisionHash: false -> deletes submission AND deletes collision fingerprint!
    const admPurgeHashRow = created.ctx.db
      .prepare(`SELECT phone_hash FROM submissions WHERE id = ?`)
      .get(gDeal.submissionId) as { phone_hash: string };

    const admPurgeRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${gDeal.submissionId}/delete`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { mode: 'delete_all', password: adminPassword, keepCollisionHash: false },
    });
    expect(admPurgeRes.statusCode).toBe(200);
    expect(
      created.ctx.db.prepare(`SELECT id FROM submissions WHERE id = ?`).get(gDeal.submissionId)
    ).toBeUndefined();
    expect(
      created.ctx.db
        .prepare(`SELECT id FROM attribution_fingerprints WHERE phone_hash = ?`)
        .get(admPurgeHashRow.phone_hash)
    ).toBeUndefined();

    // Audit log captured purge_submission actions
    const purgeAudit = await created.app.inject({
      method: 'GET',
      url: '/api/admin/audit-logs?action=purge_submission',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(purgeAudit.statusCode).toBe(200);
    expect(purgeAudit.json().total).toBeGreaterThanOrEqual(3);
  });

  it('Feature D: returns scored opposite-gender single recommendations with prior match direction (including soft-deleted)', async () => {
    const srcM = await createGuest(mmAQr, mmAToken, {
      fullName: '推荐男主',
      gender: 'male',
      birthYear: 1993,
      phone: '13833000001',
      city: '南京',
      education: '硕士',
      soulProfile: { mbti: 'INTJ', hobbies: ['旅行摄影', '咖啡茶艺'], lifestyle: ['不抽烟', '早睡早起'] },
    });
    const bestF = await createGuest(mmBQr, mmBToken, {
      fullName: '绝配女主',
      gender: 'female',
      birthYear: 1995,
      phone: '13833000002',
      city: '南京',
      education: '硕士',
      housingStatus: '已购房无贷',
      carStatus: '已购车',
      guestPublicVisible: true,
      isFeatured: true,
      status: 'verified',
      soulProfile: { mbti: 'ENFP', hobbies: ['旅行摄影', '咖啡茶艺'], lifestyle: ['不抽烟', '早睡早起'] },
    });
    const bestPhoto = await uploadStaffPhoto(mmBToken, bestF.submissionId, 'showcase');

    const priorDelF = await createGuest(mmAQr, mmAToken, {
      fullName: '曾删意向女',
      gender: 'female',
      birthYear: 1994,
      phone: '13833000003',
      city: '南京',
      education: '本科',
    });
    const pairedF = await createGuest(mmAQr, mmAToken, {
      fullName: '已脱单女不推荐',
      gender: 'female',
      birthYear: 1994,
      phone: '13833000004',
      city: '南京',
    });
    await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${pairedF.submissionId}/pair`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { partnerMode: 'external', publishToBanner: false },
    });

    // Create & soft-delete a match request srcM -> priorDelF
    const mrTmp = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { fromSubmissionId: srcM.submissionId, toSubmissionId: priorDelF.submissionId },
    });
    await created.app.inject({
      method: 'DELETE',
      url: `/api/matchmaker/match-requests/${mrTmp.json().item.id}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });

    // Cross-matchmaker 403
    const crossRec = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${srcM.submissionId}/recommendations`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(crossRec.statusCode).toBe(403);

    const recRes = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${srcM.submissionId}/recommendations`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(recRes.statusCode).toBe(200);
    const items = recRes.json().items as RecommendationCandidate[];
    expect(items.length).toBeGreaterThanOrEqual(2);
    expect(items.length).toBeLessThanOrEqual(15);
    expect(items.every((c) => c.gender === 'female')).toBe(true);
    expect(items.some((c) => c.id === pairedF.submissionId)).toBe(false);

    const topBest = items.find((c) => c.id === bestF.submissionId)!;
    expect(topBest).toBeTruthy();
    expect(topBest.matchScore).toBeGreaterThanOrEqual(85);
    expect(topBest.coverPhotoId).toBe(bestPhoto);
    expect(topBest.hasPriorMatchDirection).toBe(false);
    expect(topBest.matchReasons.length).toBeGreaterThanOrEqual(2);

    const priorItem = items.find((c) => c.id === priorDelF.submissionId)!;
    expect(priorItem).toBeTruthy();
    expect(priorItem.hasPriorMatchDirection).toBe(true);
    expect(priorItem.priorDirectionLabel).toBe('曾向 TA 发起意向 (已删除)');
  });

  it('Features E & F: public share card (?ref= attribution, zero PII), client self-pause, and forgot-password-guide', async () => {
    const gCard = await createGuest(mmAQr, mmAToken, {
      fullName: '林绝密名片真名',
      gender: 'female',
      birthYear: 1996,
      phone: '13834000001',
      wechat: 'secret_card_vx',
      city: '厦门',
      guestPublicVisible: true,
      isFeatured: true,
      clientPassword: 'CardPass30!',
    });
    const rawPhoto = await uploadStaffPhoto(mmAToken, gCard.submissionId, 'raw');
    const showPhoto = await uploadStaffPhoto(mmAToken, gCard.submissionId, 'showcase');

    // 1. Public share card without ?ref= attributes to owner Matchmaker A
    const cardDefault = await created.app.inject({
      method: 'GET',
      url: `/api/client/card/${gCard.guestCode}`,
    });
    expect(cardDefault.statusCode).toBe(200);
    const cardBody = cardDefault.json() as PublicGuestShareCardResponse;
    expect(cardBody.matchmaker).toEqual({
      qrCode: mmAQr,
      displayName: '张红娘',
      contactWechat: 'zhang_vx_v30',
    });
    expect(cardBody.guest.showcasePhotos.map((p) => p.id)).toEqual([showPhoto]);
    expect(cardBody.guest.showcasePhotos.map((p) => p.id)).not.toContain(rawPhoto);
    const serialized = JSON.stringify(cardBody);
    expect(serialized).not.toContain('林绝密名片真名');
    expect(serialized).not.toContain('13834000001');
    expect(serialized).not.toContain('secret_card_vx');

    // 2. Public share card WITH ?ref=mmBQr attributes to Matchmaker B!
    const cardRefB = await created.app.inject({
      method: 'GET',
      url: `/api/client/card/${gCard.guestCode}?ref=${mmBQr}`,
    });
    expect(cardRefB.statusCode).toBe(200);
    expect(cardRefB.json().matchmaker).toEqual({
      qrCode: mmBQr,
      displayName: '李红娘',
      contactWechat: 'li_vx_v30',
    });

    // 3. Forgot-password guide (by phone, by guestCode, unknown) -> strictly zero customer PII!
    const fgPhone = await created.app.inject({
      method: 'POST',
      url: '/api/client/forgot-password-guide',
      payload: { account: '13834000001' },
    });
    expect(fgPhone.statusCode).toBe(200);
    const fgBody = fgPhone.json() as ForgotPasswordGuideResponse;
    expect(fgBody.found).toBe(true);
    expect(fgBody.matchmakerName).toBe('张红娘');
    expect(fgBody.contactWechat).toBe('zhang_vx_v30');
    expect(JSON.stringify(fgBody)).not.toContain('林绝密名片真名');
    expect(JSON.stringify(fgBody)).not.toContain('13834000001');

    const fgCode = await created.app.inject({
      method: 'POST',
      url: '/api/client/forgot-password-guide',
      payload: { account: gCard.guestCode.toLowerCase() },
    });
    expect(fgCode.statusCode).toBe(200);
    expect(fgCode.json().found).toBe(true);
    expect(fgCode.json().matchmakerName).toBe('张红娘');

    const fgMissing = await created.app.inject({
      method: 'POST',
      url: '/api/client/forgot-password-guide',
      payload: { account: '13999999999' },
    });
    expect(fgMissing.statusCode).toBe(200);
    expect(fgMissing.json().found).toBe(false);

    // 4. Client self-pause -> unlists immediately, share card returns 404, audit log recorded!
    const pauseRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/me/pause',
      headers: { authorization: `Bearer ${gCard.clientToken}` },
    });
    expect(pauseRes.statusCode).toBe(200);
    expect(pauseRes.json().ok).toBe(true);
    expect(pauseRes.json().profile.guestPublicVisible).toBe(false);
    expect(pauseRes.json().profile.isFeatured).toBe(false);

    const cardAfterPause = await created.app.inject({
      method: 'GET',
      url: `/api/client/card/${gCard.guestCode}`,
    });
    expect(cardAfterPause.statusCode).toBe(404);
    expect(cardAfterPause.json().code).toBe('GUEST_NOT_AVAILABLE');

    const pauseAudit = await created.app.inject({
      method: 'GET',
      url: '/api/admin/audit-logs?action=client_pause',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(pauseAudit.statusCode).toBe(200);
    expect(pauseAudit.json().total).toBeGreaterThanOrEqual(1);
  });

  it('Feature G: client profile & pending_showcase photo review queue (upload isolation, approve promotion, reject physical cleanup, RBAC)', async () => {
    const gClient = await createGuest(mmAQr, mmAToken, {
      fullName: '周待审客户',
      gender: 'male',
      birthYear: 1994,
      phone: '13835000001',
      city: '北京',
      guestPublicVisible: true,
      clientPassword: 'ReviewClient30!',
    });
    const otherClient = await createGuest(mmBQr, mmBToken, {
      fullName: '旁观客户',
      gender: 'female',
      birthYear: 1995,
      phone: '13835000002',
      clientPassword: 'OtherClient30!',
    });
    const clientRawPhoto = await uploadStaffPhoto(mmAToken, gClient.submissionId, 'raw');

    // 1. Client uploads 2 pending_showcase photos
    async function uploadClientPending(): Promise<string> {
      const png = await createSamplePng(40, 120, 220);
      const mp = buildMultipart('file', 'pending.png', 'image/png', png);
      const res = await created.app.inject({
        method: 'POST',
        url: '/api/client/me/photos',
        headers: {
          authorization: `Bearer ${gClient.clientToken}`,
          'content-type': `multipart/form-data; boundary=${mp.boundary}`,
        },
        payload: mp.payload,
      });
      expect(res.statusCode).toBe(201);
      return String(res.json().photoId);
    }

    const pendingPhoto1 = await uploadClientPending();
    const pendingPhoto2 = await uploadClientPending();

    // Isolation: client can preview own pending_showcase, CANNOT view own raw via /me/media, other client gets 404, public /client/media gets 404!
    expect(
      (
        await created.app.inject({
          method: 'GET',
          url: `/api/client/me/media/${pendingPhoto1}`,
          headers: { authorization: `Bearer ${gClient.clientToken}` },
        })
      ).statusCode
    ).toBe(200);
    expect(
      (
        await created.app.inject({
          method: 'GET',
          url: `/api/client/me/media/${clientRawPhoto}`,
          headers: { authorization: `Bearer ${gClient.clientToken}` },
        })
      ).statusCode
    ).toBe(404);
    expect(
      (
        await created.app.inject({
          method: 'GET',
          url: `/api/client/me/media/${pendingPhoto1}`,
          headers: { authorization: `Bearer ${otherClient.clientToken}` },
        })
      ).statusCode
    ).toBe(404);
    expect(
      (await created.app.inject({ method: 'GET', url: `/api/client/media/${pendingPhoto1}` }))
        .statusCode
    ).toBe(404);

    // Empty change rejected with 400 EMPTY_CHANGE
    const emptyReq = await created.app.inject({
      method: 'POST',
      url: '/api/client/me/profile-requests',
      headers: { authorization: `Bearer ${gClient.clientToken}` },
      payload: { payload: {}, uploadedPhotoIds: [] },
    });
    expect(emptyReq.statusCode).toBe(400);
    expect(emptyReq.json().code).toBe('EMPTY_CHANGE');

    // 2. Client submits request #1 (updates occupation, city, soulProfile.bio + photo1, tries sneaking forbidden isPaired: true!)
    const req1Res = await created.app.inject({
      method: 'POST',
      url: '/api/client/me/profile-requests',
      headers: { authorization: `Bearer ${gClient.clientToken}` },
      payload: {
        payload: {
          occupation: '资深架构师',
          city: '深圳',
          soulProfile: { bio: '刚调动到深圳，期待认识同频的你' },
          isPaired: true, // MUST BE IGNORED
        },
        uploadedPhotoIds: [pendingPhoto1],
        clientNote: '请红娘帮忙审核一下新工作城市和生活照',
      },
    });
    expect(req1Res.statusCode).toBe(201);
    const req1Id = Number(req1Res.json().item.id);
    expect(req1Res.json().item.status).toBe('pending');
    expect(req1Res.json().item.payload).not.toHaveProperty('isPaired');

    // Matchmaker overview & admin dashboard reflect pendingProfileRequestCount >= 1
    const ovA = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(ovA.json().pendingProfileRequestCount).toBe(1);

    // Cross-matchmaker review -> 403
    const crossRev = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/profile-requests/${req1Id}/review`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { action: 'approve' },
    });
    expect(crossRev.statusCode).toBe(403);

    // Matchmaker A approves request #1 -> fields applied, photo1 promoted to showcase!
    const approveRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/profile-requests/${req1Id}/review`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { action: 'approve', reviewNote: '资料核实无误，已通过' },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().item.status).toBe('approved');

    // Re-reviewing returns 400 ALREADY_REVIEWED
    const doubleRev = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/profile-requests/${req1Id}/review`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { action: 'reject' },
    });
    expect(doubleRev.statusCode).toBe(400);

    // Verify submission updated & photo1 now publicly accessible on /api/client/media!
    const subAfterApprove = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${gClient.submissionId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(subAfterApprove.json().occupation).toBe('资深架构师');
    expect(subAfterApprove.json().city).toBe('深圳');
    expect(subAfterApprove.json().soulProfile.bio).toBe('刚调动到深圳，期待认识同频的你');
    expect(subAfterApprove.json().isPaired).toBe(false);

    expect(
      (await created.app.inject({ method: 'GET', url: `/api/client/media/${pendingPhoto1}` }))
        .statusCode
    ).toBe(200);

    // 3. Client submits request #2 with photo2 -> Admin rejects -> photo2 deleted from DB & disk!
    const p2Paths = created.ctx.db
      .prepare(`SELECT orig_path, thumb_path FROM submission_photos WHERE id = ?`)
      .get(pendingPhoto2) as { orig_path: string; thumb_path: string };
    expect(fs.existsSync(resolveUploadPath(created.ctx.config.uploadsDir, p2Paths.orig_path))).toBe(true);

    const req2Res = await created.app.inject({
      method: 'POST',
      url: '/api/client/me/profile-requests',
      headers: { authorization: `Bearer ${gClient.clientToken}` },
      payload: { uploadedPhotoIds: [pendingPhoto2], clientNote: '再传一张照片' },
    });
    expect(req2Res.statusCode).toBe(201);
    const req2Id = Number(req2Res.json().item.id);

    const rejectRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/profile-requests/${req2Id}/review`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'reject', reviewNote: '照片较模糊请重拍' },
    });
    expect(rejectRes.statusCode).toBe(200);
    expect(rejectRes.json().item.status).toBe('rejected');

    // Photo2 deleted from DB & disk!
    expect(
      created.ctx.db.prepare(`SELECT id FROM submission_photos WHERE id = ?`).get(pendingPhoto2)
    ).toBeUndefined();
    expect(fs.existsSync(resolveUploadPath(created.ctx.config.uploadsDir, p2Paths.orig_path))).toBe(false);

    // Client GET /api/client/me/profile-requests shows both reviewed requests
    const myReqs = await created.app.inject({
      method: 'GET',
      url: '/api/client/me/profile-requests',
      headers: { authorization: `Bearer ${gClient.clientToken}` },
    });
    expect(myReqs.statusCode).toBe(200);
    expect((myReqs.json().items as ProfileChangeRequestItem[]).map((i) => i.status)).toEqual([
      'rejected',
      'approved',
    ]);
  });

  it('Feature H: admin conversion funnel, matchmaker pairRate/matchRequestCount, and GET /api/admin/backups', async () => {
    const dashRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(dashRes.statusCode).toBe(200);
    const dash = dashRes.json() as AdminDashboardResponse;

    // 7-stage conversion funnel
    expect(dash.funnel).toHaveLength(7);
    expect(dash.funnel!.map((f) => f.key)).toEqual([
      'total',
      'verified',
      'public',
      'matched',
      'meetup',
      'paired',
      'deal',
    ]);
    expect(dash.funnel![0].count).toBeGreaterThan(0);
    expect(dash.funnel![0].rateFromPrev).toBe(100);
    expect(dash.funnel![0].rateFromTotal).toBe(100);

    // Matchmaker stats include matchRequestCount, pairedCount, pairRate
    const statA = dash.matchmakerStats.find((m) => m.matchmakerId === mmAId)!;
    expect(statA).toBeTruthy();
    expect(typeof statA.matchRequestCount).toBe('number');
    expect(statA.pairedCount).toBeGreaterThanOrEqual(2);
    expect(typeof statA.pairRate).toBe('number');
    expect(statA.pairRate!).toBeGreaterThan(0);

    // Matchmaker CANNOT access /api/admin/backups (403)
    const mmBackups = await created.app.inject({
      method: 'GET',
      url: '/api/admin/backups',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(mmBackups.statusCode).toBe(403);

    // Backups endpoint with non-existent dir -> empty list cleanly
    const prevBackupDir = process.env.BACKUP_DIR;
    const testBackupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-backups-v30-'));
    try {
      process.env.BACKUP_DIR = path.join(testBackupDir, 'nonexistent');
      const emptyBk = await created.app.inject({
        method: 'GET',
        url: '/api/admin/backups',
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(emptyBk.statusCode).toBe(200);
      expect(emptyBk.json().items).toEqual([]);
      expect(emptyBk.json().totalBytes).toBe(0);

      // Populate backup dir with .db.gz, .db, and non-db noise file
      process.env.BACKUP_DIR = testBackupDir;
      fs.writeFileSync(path.join(testBackupDir, 'hongniang-2026-12-01.db.gz'), Buffer.alloc(1024));
      fs.writeFileSync(path.join(testBackupDir, 'hongniang-2026-12-06.db'), Buffer.alloc(2048));
      fs.writeFileSync(path.join(testBackupDir, 'notes.txt'), 'ignore me');

      const bkRes = await created.app.inject({
        method: 'GET',
        url: '/api/admin/backups',
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(bkRes.statusCode).toBe(200);
      const bkBody = bkRes.json() as AdminBackupsResponse;
      expect(bkBody.backupDir).toBe(testBackupDir);
      expect(bkBody.items).toHaveLength(2);
      expect(bkBody.items.map((f) => f.filename).sort()).toEqual([
        'hongniang-2026-12-01.db.gz',
        'hongniang-2026-12-06.db',
      ]);
      expect(bkBody.totalBytes).toBe(3072);
    } finally {
      if (prevBackupDir === undefined) {
        delete process.env.BACKUP_DIR;
      } else {
        process.env.BACKUP_DIR = prevBackupDir;
      }
      fs.rmSync(testBackupDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});
