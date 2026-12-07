import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { initDatabase, runMigrations } from '../db/index.js';
import type {
  AdminDashboardResponse,
  BlockedGuestItem,
  BoardListResponse,
  BoardPostItem,
  ClientLikesResponse,
  ClientSelfProfile,
  ContentReportItem,
  ProfileViewsResponse,
  PublicGuestCard,
  SubmissionItem,
} from '../types.js';
import { computeActivityState } from '../utils/activityBadges.js';
import { computeIdCardCheckDigit } from '../utils/idcard.js';

describe('Hongniang V5.1 Idempotent Live SQLite Migration (V5.0 -> V5.1)', () => {
  it('adds last_active_at, verified_badges_json, profile_views, user_blocks, and content_reports idempotently without data loss', async () => {
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v50-to-v51-'));
    try {
      const dbPath = path.join(migDir, 'hongniang.db');
      const oldDb = new DatabaseSync(dbPath);
      oldDb.exec('PRAGMA foreign_keys = ON;');

      // Pre-V5.1 (V5.0) schema: has V5.0 columns/tables, NO last_active_at / verified_badges_json / V5.1 tables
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
          is_slimmed INTEGER NOT NULL DEFAULT 0,
          member_tier TEXT NOT NULL DEFAULT 'free',
          member_started_at TEXT NOT NULL DEFAULT '',
          member_expires_at TEXT NOT NULL DEFAULT '',
          member_quota_total INTEGER NOT NULL DEFAULT 0,
          member_quota_used INTEGER NOT NULL DEFAULT 0,
          member_meetup_total INTEGER NOT NULL DEFAULT 0,
          member_meetup_used INTEGER NOT NULL DEFAULT 0,
          member_note TEXT NOT NULL DEFAULT '',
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
          last_ip TEXT NOT NULL DEFAULT '',
          ip_region TEXT NOT NULL DEFAULT '',
          user_agent TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE board_posts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
          category TEXT NOT NULL DEFAULT 'treehole',
          is_anonymous INTEGER NOT NULL DEFAULT 1,
          alias_name TEXT NOT NULL DEFAULT '',
          target_guest_code TEXT NOT NULL DEFAULT '',
          content TEXT NOT NULL,
          ip_region TEXT NOT NULL DEFAULT '',
          like_count INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'published',
          is_pinned INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      const now = new Date().toISOString();
      oldDb
        .prepare(
          `INSERT INTO users (username, password_hash, role, display_name, qr_code, form_config_json, created_at, updated_at)
           VALUES ('admin', 'x', 'admin', '总管', 'ADM51', '{}', ?, ?)`
        )
        .run(now, now);
      oldDb
        .prepare(
          `INSERT INTO submissions (
             guest_code, owner_matchmaker_id, source_matchmaker_id, locked_until,
             full_name, gender, phone_enc, phone_masked, phone_hash, city, created_at, updated_at
           ) VALUES ('FC-V50001', 1, 1, ?, '宋老档', 'male', 'enc', '139****5100', 'h51', '苏州市', ?, ?)`
        )
        .run(now, now, now);
      oldDb.close();

      const cfg = createConfig({
        nodeEnv: 'test',
        dataDir: migDir,
        dbPath,
        uploadsDir: path.join(migDir, 'uploads'),
        bcryptRounds: 4,
      });

      const db = await initDatabase(cfg);
      runMigrations(db);

      const subCols = (
        db.prepare(`PRAGMA table_info(submissions)`).all() as Array<{ name: string }>
      ).map((c) => c.name);
      expect(subCols).toContain('last_active_at');
      expect(subCols).toContain('verified_badges_json');

      const tables = (
        db
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
          .all() as Array<{ name: string }>
      ).map((t) => t.name);
      expect(tables).toContain('profile_views');
      expect(tables).toContain('user_blocks');
      expect(tables).toContain('content_reports');

      const indexes = (
        db
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
          .all() as Array<{ name: string }>
      ).map((i) => i.name);
      expect(indexes).toContain('idx_profile_views_target');
      expect(indexes).toContain('idx_user_blocks_blocker');
      expect(indexes).toContain('idx_user_blocks_blocked');
      expect(indexes).toContain('idx_content_reports_status');

      const preserved = db
        .prepare(
          `SELECT full_name, last_active_at, verified_badges_json FROM submissions WHERE guest_code = 'FC-V50001'`
        )
        .get() as { full_name: string; last_active_at: string; verified_badges_json: string };
      expect(preserved.full_name).toBe('宋老档');
      expect(preserved.last_active_at).toBe('');
      expect(preserved.verified_badges_json).toBe('[]');

      db.close();
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

describe('Hongniang V5.1 Activity State Unit Helpers', () => {
  it('computes accurate activityStatus and Chinese activityLabel across all time buckets', () => {
    const now = Date.parse('2026-12-06T12:00:00.000Z');
    expect(computeActivityState(new Date(now - 5 * 60 * 1000).toISOString(), now)).toEqual({
      activityStatus: 'just_now',
      activityLabel: '刚刚活跃',
    });
    expect(computeActivityState(new Date(now - 3 * 60 * 60 * 1000).toISOString(), now)).toEqual({
      activityStatus: 'today',
      activityLabel: '今日活跃',
    });
    expect(
      computeActivityState(new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(), now)
    ).toEqual({
      activityStatus: 'recent_3d',
      activityLabel: '3天内活跃',
    });
    expect(
      computeActivityState(new Date(now - 5 * 24 * 60 * 60 * 1000).toISOString(), now)
    ).toEqual({
      activityStatus: 'recent_7d',
      activityLabel: '近期活跃',
    });
    expect(
      computeActivityState(new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString(), now)
    ).toEqual({
      activityStatus: 'inactive',
      activityLabel: '',
    });
    expect(computeActivityState('', now)).toEqual({
      activityStatus: 'inactive',
      activityLabel: '',
    });
  });
});

describe('Hongniang V5.1 Full Integration (Activity/Visitors, Mutual Blocks, Reports, Verified Badges & Marriage Values Q&A)', () => {
  let tmpDir: string;
  let created: CreatedApp;
  let adminToken: string;
  let mm1Token: string;
  let mm2Token: string;
  let mm1Qr: string;

  let guestA: { id: number; guestCode: string; token: string; fullName: string };
  let guestB: { id: number; guestCode: string; token: string; fullName: string };
  let guestC: { id: number; guestCode: string; token: string; fullName: string };

  async function loginStaff(username: string, password: string): Promise<string> {
    const capRes = await created.app.inject({ method: 'GET', url: '/api/auth/captcha' });
    expect(capRes.statusCode).toBe(200);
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

  async function registerPublicGuest(opts: {
    fullName: string;
    gender: 'male' | 'female';
    phone: string;
    city: string;
  }): Promise<{ id: number; guestCode: string; token: string; fullName: string }> {
    const capRes = await created.app.inject({ method: 'GET', url: '/api/public/captcha' });
    const { captchaId } = capRes.json() as { captchaId: string };
    const captchaCode = created.ctx.captcha.getCodeForTest(captchaId)!;

    let seq = Number(opts.phone.slice(-3)) || 201;
    if (opts.gender === 'female' && seq % 2 === 1) seq += 1;
    if (opts.gender === 'male' && seq % 2 === 0) seq += 1;
    const base17 = `33010619940520${String(seq).padStart(3, '0')}`;
    const validIdCard = `${base17}${computeIdCardCheckDigit(base17)}`;

    const res = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mm1Qr}`,
      payload: {
        captchaId,
        captchaCode,
        privacyAccepted: true,
        fullName: opts.fullName,
        gender: opts.gender,
        birthYear: 1994,
        phone: opts.phone,
        idCard: validIdCard,
        city: opts.city,
        education: '硕士',
        occupation: '算法工程师',
        clientPassword: 'Password123!',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { submissionId: number; guestCode: string; clientToken: string };
    created.ctx.db
      .prepare(`UPDATE submissions SET guest_public_visible = 1, status = 'verified' WHERE id = ?`)
      .run(body.submissionId);
    return {
      id: body.submissionId,
      guestCode: body.guestCode,
      token: body.clientToken,
      fullName: opts.fullName,
    };
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v51-test-'));
    const config = createConfig({
      nodeEnv: 'test',
      dataDir: tmpDir,
      dbPath: path.join(tmpDir, 'hongniang.db'),
      uploadsDir: path.join(tmpDir, 'uploads'),
      initAdminUsername: 'admin',
      initAdminPassword: 'AdminPassword123!',
      bcryptRounds: 4,
    });
    created = await createApp(config);
    await created.app.ready();

    adminToken = await loginStaff(config.initAdminUsername, config.initAdminPassword);

    const mm1Res = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm1_v51',
        password: 'Password123!',
        displayName: '王牌红娘一号',
        phone: '13951000001',
      },
    });
    expect(mm1Res.statusCode).toBe(201);
    mm1Qr = (mm1Res.json() as { user: { qrCode: string } }).user.qrCode;

    const mm2Res = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm2_v51',
        password: 'Password123!',
        displayName: '红娘二号',
        phone: '13951000002',
      },
    });
    expect(mm2Res.statusCode).toBe(201);

    mm1Token = await loginStaff('mm1_v51', 'Password123!');
    mm2Token = await loginStaff('mm2_v51', 'Password123!');

    guestA = await registerPublicGuest({
      fullName: '林清雅',
      gender: 'female',
      phone: '13851000001',
      city: '杭州市',
    });
    guestB = await registerPublicGuest({
      fullName: '陆明远',
      gender: 'male',
      phone: '13851000002',
      city: '杭州市',
    });
    guestC = await registerPublicGuest({
      fullName: '许风控',
      gender: 'male',
      phone: '13851000003',
      city: '上海市',
    });
  });

  afterAll(async () => {
    if (created?.app) {
      await created.app.close();
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it('1. tracks activity heartbeat, records profile views, and enforces VIP paywall on GET /api/client/views', async () => {
    // Calling /api/client/me updates last_active_at and exposes activityStatus='just_now'
    const meRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { Authorization: `Bearer ${guestB.token}` },
    });
    expect(meRes.statusCode).toBe(200);
    const meProfile = (meRes.json() as { profile: ClientSelfProfile }).profile;
    expect(meProfile.activityStatus).toBe('just_now');
    expect(meProfile.activityLabel).toBe('刚刚活跃');
    expect(meProfile.lastActiveAt).toBeTruthy();

    // Guest B views Guest A's square detail twice -> increments view_count to 2
    for (let i = 0; i < 2; i++) {
      const viewRes = await created.app.inject({
        method: 'GET',
        url: `/api/client/square/${guestA.guestCode}`,
        headers: { Authorization: `Bearer ${guestB.token}` },
      });
      expect(viewRes.statusCode).toBe(200);
    }

    // Guest A is non-VIP and vipRequireForLikedMe is true by default -> locked blurred previews with zero PII
    const lockedViewsRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/views',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(lockedViewsRes.statusCode).toBe(200);
    const lockedBody = lockedViewsRes.json() as ProfileViewsResponse;
    expect(lockedBody.locked).toBe(true);
    expect(lockedBody.totalViewers).toBe(1);
    expect(lockedBody.viewers).toEqual([]);
    expect(lockedBody.blurredPreviews).toHaveLength(1);
    expect(lockedBody.blurredPreviews[0].hintGender).toBe('male');
    expect(lockedBody.blurredPreviews[0].hintCity).toBe('杭州市');
    expect(JSON.stringify(lockedBody)).not.toContain(guestB.guestCode);
    expect(JSON.stringify(lockedBody)).not.toContain(guestB.fullName);

    // Upgrade Guest A to active VIP -> unlocked full viewer card with viewCount=2 and activityLabel
    const futureExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    created.ctx.db
      .prepare(
        `UPDATE submissions
         SET member_tier = 'vip_quarter', member_expires_at = ?, member_quota_total = 5
         WHERE id = ?`
      )
      .run(futureExpiry, guestA.id);

    const unlockedViewsRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/views',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(unlockedViewsRes.statusCode).toBe(200);
    const unlockedBody = unlockedViewsRes.json() as ProfileViewsResponse;
    expect(unlockedBody.locked).toBe(false);
    expect(unlockedBody.totalViewers).toBe(1);
    expect(unlockedBody.blurredPreviews).toEqual([]);
    expect(unlockedBody.viewers).toHaveLength(1);
    expect(unlockedBody.viewers[0].guest.guestCode).toBe(guestB.guestCode);
    expect(unlockedBody.viewers[0].guest.activityLabel).toBe('刚刚活跃');
    expect(unlockedBody.viewers[0].viewCount).toBe(2);
  });

  it('2. enforces mutual blocking across square, detail, likes, views, board, and match-requests, and restores on unblock', async () => {
    // Prepare cross-interactions: A likes B, B posts on board
    const likeRes = await created.app.inject({
      method: 'POST',
      url: `/api/client/likes/${guestB.guestCode}`,
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(likeRes.statusCode).toBe(200);

    const postRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: {
        category: 'treehole',
        content: '周末喜欢在西湖边骑行看书，希望遇到同频的朋友。',
        isAnonymous: true,
      },
    });
    expect(postRes.statusCode).toBe(201);
    const bPostId = (postRes.json() as { item: BoardPostItem }).item.id;

    // Self-block rejected (400 CANNOT_BLOCK_SELF)
    const selfBlock = await created.app.inject({
      method: 'POST',
      url: `/api/client/blocks/${guestA.guestCode}`,
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(selfBlock.statusCode).toBe(400);
    expect((selfBlock.json() as { code: string }).code).toBe('CANNOT_BLOCK_SELF');

    // A blocks B
    const blockOn = await created.app.inject({
      method: 'POST',
      url: `/api/client/blocks/${guestB.guestCode}`,
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(blockOn.statusCode).toBe(200);
    expect(blockOn.json()).toEqual({ ok: true, blocked: true });

    // A's block list includes B
    const blocksList = await created.app.inject({
      method: 'GET',
      url: '/api/client/blocks',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(blocksList.statusCode).toBe(200);
    const blockedItems = (blocksList.json() as { items: BlockedGuestItem[] }).items;
    expect(blockedItems.some((item) => item.guestCode === guestB.guestCode)).toBe(true);

    // B vanishes from A's square, detail, likes, views, and board
    const aSquare = await created.app.inject({
      method: 'GET',
      url: '/api/client/square',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(
      (aSquare.json() as { items: PublicGuestCard[] }).items.some(
        (c) => c.guestCode === guestB.guestCode
      )
    ).toBe(false);

    const aDetailB = await created.app.inject({
      method: 'GET',
      url: `/api/client/square/${guestB.guestCode}`,
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(aDetailB.statusCode).toBe(404);

    const aLikes = await created.app.inject({
      method: 'GET',
      url: '/api/client/likes',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(
      (aLikes.json() as ClientLikesResponse).myLikes.some((c) => c.guestCode === guestB.guestCode)
    ).toBe(false);

    const aViews = await created.app.inject({
      method: 'GET',
      url: '/api/client/views',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect((aViews.json() as ProfileViewsResponse).viewers).toHaveLength(0);

    const aBoard = await created.app.inject({
      method: 'GET',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect((aBoard.json() as BoardListResponse).items.some((p) => p.id === bPostId)).toBe(false);

    // MUTUAL enforcement: A also vanishes from B's square/detail, and B cannot like or match-request A
    const bSquare = await created.app.inject({
      method: 'GET',
      url: '/api/client/square',
      headers: { Authorization: `Bearer ${guestB.token}` },
    });
    expect(
      (bSquare.json() as { items: PublicGuestCard[] }).items.some(
        (c) => c.guestCode === guestA.guestCode
      )
    ).toBe(false);

    const bDetailA = await created.app.inject({
      method: 'GET',
      url: `/api/client/square/${guestA.guestCode}`,
      headers: { Authorization: `Bearer ${guestB.token}` },
    });
    expect(bDetailA.statusCode).toBe(404);

    const bLikeA = await created.app.inject({
      method: 'POST',
      url: `/api/client/likes/${guestA.guestCode}`,
      headers: { Authorization: `Bearer ${guestB.token}` },
    });
    expect(bLikeA.statusCode).toBe(403);
    expect((bLikeA.json() as { code: string }).code).toBe('BLOCKED');

    const bMatchA = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: { toGuestCode: guestA.guestCode, note: '尝试绕过屏蔽' },
    });
    expect(bMatchA.statusCode).toBe(403);
    expect((bMatchA.json() as { code: string }).code).toBe('BLOCKED');

    // A unblocks B -> visibility restored on both sides!
    const blockOff = await created.app.inject({
      method: 'POST',
      url: `/api/client/blocks/${guestB.guestCode}`,
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(blockOff.statusCode).toBe(200);
    expect(blockOff.json()).toEqual({ ok: true, blocked: false });

    const aSquareRestored = await created.app.inject({
      method: 'GET',
      url: '/api/client/square',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(
      (aSquareRestored.json() as { items: PublicGuestCard[] }).items.some(
        (c) => c.guestCode === guestB.guestCode
      )
    ).toBe(true);
  });

  it('3. handles guest & board-post reports, updates dashboard pendingReportCount, and executes unlist_guest / hide_post dispositions', async () => {
    // Self-report rejected (400 CANNOT_REPORT_SELF)
    const selfRep = await created.app.inject({
      method: 'POST',
      url: '/api/client/reports',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        targetType: 'submission',
        targetGuestCode: guestA.guestCode,
        reason: 'fake_info',
      },
    });
    expect(selfRep.statusCode).toBe(400);
    expect((selfRep.json() as { code: string }).code).toBe('CANNOT_REPORT_SELF');

    // Guest A reports Guest C
    const repGuest = await created.app.inject({
      method: 'POST',
      url: '/api/client/reports',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        targetType: 'submission',
        targetGuestCode: guestC.guestCode,
        reason: 'fake_info',
        detail: '个人资料与实际情况不符，请平台核查',
      },
    });
    expect(repGuest.statusCode).toBe(201);
    const guestReportId = (repGuest.json() as { reportId: number }).reportId;

    // Duplicate pending report rejected (409 ALREADY_REPORTED)
    const dupRep = await created.app.inject({
      method: 'POST',
      url: '/api/client/reports',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        targetType: 'submission',
        targetGuestCode: guestC.guestCode,
        reason: 'fake_info',
      },
    });
    expect(dupRep.statusCode).toBe(409);
    expect((dupRep.json() as { code: string }).code).toBe('ALREADY_REPORTED');

    // Grab B's board post and report it
    const boardRes = await created.app.inject({ method: 'GET', url: '/api/client/board' });
    const targetPostId = (boardRes.json() as BoardListResponse).items[0].id;

    const repPost = await created.app.inject({
      method: 'POST',
      url: '/api/client/reports',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        targetType: 'board_post',
        targetBoardPostId: targetPostId,
        reason: 'ads_spam',
        detail: '疑似引流营销内容',
      },
    });
    expect(repPost.statusCode).toBe(201);
    const postReportId = (repPost.json() as { reportId: number }).reportId;

    // Dashboard exposes pendingReportCount = 2
    const dashBefore = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(dashBefore.statusCode).toBe(200);
    expect((dashBefore.json() as AdminDashboardResponse).summary.pendingReportCount).toBe(2);

    // Matchmaker cannot access admin reports (403)
    const mmForbid = await created.app.inject({
      method: 'GET',
      url: '/api/admin/reports',
      headers: { Authorization: `Bearer ${mm1Token}` },
    });
    expect(mmForbid.statusCode).toBe(403);

    // Admin lists pending reports
    const adminList = await created.app.inject({
      method: 'GET',
      url: '/api/admin/reports?status=pending',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminList.statusCode).toBe(200);
    const listBody = adminList.json() as { items: ContentReportItem[]; pendingCount: number };
    expect(listBody.pendingCount).toBe(2);
    expect(listBody.items).toHaveLength(2);

    // Admin handles guest report with unlist_guest -> Guest C unlisted + audit log created
    const unlistRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/reports/${guestReportId}/handle`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { action: 'unlist_guest', handleNote: '核实属实，已下架广场展示' },
    });
    expect(unlistRes.statusCode).toBe(200);
    expect((unlistRes.json() as { item: ContentReportItem }).item.status).toBe('resolved');

    const cRow = created.ctx.db
      .prepare(`SELECT guest_public_visible, is_featured FROM submissions WHERE id = ?`)
      .get(guestC.id) as { guest_public_visible: number; is_featured: number };
    expect(Number(cRow.guest_public_visible)).toBe(0);
    expect(Number(cRow.is_featured)).toBe(0);

    const auditLog = created.ctx.db
      .prepare(`SELECT reason FROM ownership_logs WHERE submission_id = ? ORDER BY id DESC LIMIT 1`)
      .get(guestC.id) as { reason: string };
    expect(auditLog.reason).toContain('风控举报');

    // Admin handles board post report with hide_post -> post hidden from public feed
    const hideRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/reports/${postReportId}/handle`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { action: 'hide_post', handleNote: '已隐藏违规帖子' },
    });
    expect(hideRes.statusCode).toBe(200);
    expect((hideRes.json() as { item: ContentReportItem }).item.status).toBe('resolved');

    const boardAfter = await created.app.inject({ method: 'GET', url: '/api/client/board' });
    expect((boardAfter.json() as BoardListResponse).items.some((p) => p.id === targetPostId)).toBe(
      false
    );

    // Dashboard now shows pendingReportCount = 0
    const dashAfter = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect((dashAfter.json() as AdminDashboardResponse).summary.pendingReportCount).toBe(0);
  });

  it('4. enforces owner-scoped & admin multi-dimensional verified badges and surfaces them on PublicGuestCard', async () => {
    // Owner matchmaker (mm1) updates Guest B's badges; unknown keys filtered strictly
    const mm1Update = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${guestB.id}/verified-badges`,
      headers: { Authorization: `Bearer ${mm1Token}` },
      payload: { verifiedBadges: ['real_name', 'education', 'housing', 'bogus_badge', 'real_name'] },
    });
    expect(mm1Update.statusCode).toBe(200);
    const mm1Body = mm1Update.json() as {
      ok: boolean;
      verifiedBadges: string[];
      item: SubmissionItem;
    };
    expect(mm1Body.verifiedBadges).toEqual(['real_name', 'education', 'housing']);
    expect(mm1Body.item.verifiedBadges).toEqual(['real_name', 'education', 'housing']);

    // Cross-matchmaker (mm2) blocked with 403
    const mm2Forbid = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${guestB.id}/verified-badges`,
      headers: { Authorization: `Bearer ${mm2Token}` },
      payload: { verifiedBadges: ['single'] },
    });
    expect(mm2Forbid.statusCode).toBe(403);

    // Admin updates Guest B's badges across any owner
    const adminUpdate = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${guestB.id}/verified-badges`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { verifiedBadges: ['real_name', 'education', 'housing', 'car', 'income', 'single'] },
    });
    expect(adminUpdate.statusCode).toBe(200);
    expect((adminUpdate.json() as { verifiedBadges: string[] }).verifiedBadges).toEqual([
      'real_name',
      'education',
      'housing',
      'car',
      'income',
      'single',
    ]);

    // Reflected on PublicGuestCard
    const cardRes = await created.app.inject({
      method: 'GET',
      url: `/api/client/square/${guestB.guestCode}`,
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(cardRes.statusCode).toBe(200);
    expect((cardRes.json() as PublicGuestCard).verifiedBadges).toEqual([
      'real_name',
      'education',
      'housing',
      'car',
      'income',
      'single',
    ]);
  });

  it('5. persists Core 6 marriage-values Q&A via PUT /api/client/me/soul and boosts compatibility with 同频 reason chip', async () => {
    // Baseline matchScore between A and B before answering values Q&A
    const beforeCardRes = await created.app.inject({
      method: 'GET',
      url: `/api/client/square/${guestB.guestCode}`,
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    const scoreBefore = (beforeCardRes.json() as PublicGuestCard).matchScore ?? 0;

    // Guest A saves via PUT /api/client/me/soul (flat payload with valuesAnswers + mbti)
    const saveA = await created.app.inject({
      method: 'PUT',
      url: '/api/client/me/soul',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        mbti: 'INFJ',
        valuesAnswers: {
          living: '倾向二人独立小家',
          finance: '建立家庭共同透明账户',
          children: '顺其自然尊重伴侣身体',
          conflict: '当日事当日温和说开',
          weekend: '一起买菜做饭窝家看剧',
          unknownKey: 'should_be_ignored',
        },
      },
    });
    expect(saveA.statusCode).toBe(200);
    const profileA = (saveA.json() as { profile: ClientSelfProfile }).profile;
    expect(profileA.soulProfile.mbti).toBe('INFJ');
    expect(profileA.soulProfile.valuesAnswers).toEqual({
      living: '倾向二人独立小家',
      finance: '建立家庭共同透明账户',
      children: '顺其自然尊重伴侣身体',
      conflict: '当日事当日温和说开',
      weekend: '一起买菜做饭窝家看剧',
    });

    // Guest B saves via PUT /api/client/me/soul-profile (wrapped soulProfile, 4 matching + 1 differing)
    const saveB = await created.app.inject({
      method: 'PUT',
      url: '/api/client/me/soul-profile',
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: {
        soulProfile: {
          valuesAnswers: {
            living: '倾向二人独立小家',
            finance: '建立家庭共同透明账户',
            children: '顺其自然尊重伴侣身体',
            conflict: '当日事当日温和说开',
            weekend: '户外自驾探店看展旅行',
          },
        },
      },
    });
    expect(saveB.statusCode).toBe(200);

    // Check boosted compatibility & values reason chip on Square detail
    const afterCardRes = await created.app.inject({
      method: 'GET',
      url: `/api/client/square/${guestB.guestCode}`,
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(afterCardRes.statusCode).toBe(200);
    const afterCard = afterCardRes.json() as PublicGuestCard;
    expect(afterCard.matchScore!).toBeGreaterThan(scoreBefore);
    expect(afterCard.matchReasons).toContain('三观 5 题中 4 题同频');
  });
});
