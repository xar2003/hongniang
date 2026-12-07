import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { initDatabase, runMigrations } from '../db/index.js';
import type {
  AmbientStreamResponse,
  BoardListResponse,
  BoardPostItem,
  BoardRepliesResponse,
  BoardReplyItem,
  ClientSelfProfile,
  SystemSettings,
} from '../types.js';
import { computeIdCardCheckDigit } from '../utils/idcard.js';

function makeValidIdCard(seq: number, gender: 'male' | 'female'): string {
  let code = 100 + (seq % 800);
  if (gender === 'female' && code % 2 === 1) code += 1;
  if (gender === 'male' && code % 2 === 0) code += 1;
  const base17 = `33010619940818${String(code).padStart(3, '0')}`;
  return `${base17}${computeIdCardCheckDigit(base17)}`;
}

describe('Hongniang V5.2 Idempotent Live SQLite Migration (V5.1 -> V5.2)', () => {
  it('adds board_banned_until, board_ban_reason, and board_replies + indexes idempotently without data loss', async () => {
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v51-to-v52-'));
    try {
      const dbPath = path.join(migDir, 'hongniang.db');
      const oldDb = new DatabaseSync(dbPath);
      oldDb.exec('PRAGMA foreign_keys = ON;');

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
          last_active_at TEXT NOT NULL DEFAULT '',
          verified_badges_json TEXT NOT NULL DEFAULT '[]',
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
           VALUES ('admin', 'x', 'admin', '总管', 'ADM52', '{}', ?, ?)`
        )
        .run(now, now);
      oldDb
        .prepare(
          `INSERT INTO submissions (
             guest_code, owner_matchmaker_id, source_matchmaker_id, locked_until,
             full_name, gender, phone_enc, phone_masked, phone_hash, city, created_at, updated_at
           ) VALUES ('FC-V51001', 1, 1, ?, '顾旧档', 'female', 'enc', '138****5200', 'h52', '杭州市', ?, ?)`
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
      expect(subCols).toContain('board_banned_until');
      expect(subCols).toContain('board_ban_reason');

      const tables = (
        db
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
          .all() as Array<{ name: string }>
      ).map((t) => t.name);
      expect(tables).toContain('board_replies');

      const indexes = (
        db
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
          .all() as Array<{ name: string }>
      ).map((i) => i.name);
      expect(indexes).toContain('idx_board_replies_post');
      expect(indexes).toContain('idx_board_replies_submission');
      expect(indexes).toContain('idx_board_replies_unread');

      const preserved = db
        .prepare(
          `SELECT full_name, board_banned_until, board_ban_reason FROM submissions WHERE guest_code = 'FC-V51001'`
        )
        .get() as { full_name: string; board_banned_until: string; board_ban_reason: string };
      expect(preserved.full_name).toBe('顾旧档');
      expect(preserved.board_banned_until).toBe('');
      expect(preserved.board_ban_reason).toBe('');

      db.close();
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

describe('Hongniang V5.2 Full Integration (Board Gate, Daily Aliases, Replies/Quotas, Anti-Poaching Patrol, Ban/Words & Ambient Stream)', () => {
  let tmpDir: string;
  let created: CreatedApp;
  let adminToken: string;
  let mm1Token: string;
  let mm2Token: string;
  let mm1Qr: string;
  let mm2Qr: string;

  interface TestGuest {
    id: number;
    guestCode: string;
    token: string;
    fullName: string;
  }

  let guestUnverifiedNoId: TestGuest;
  let guestVerifiedNoId: TestGuest;
  let guestFreeA: TestGuest; // owned by mm1, verified + ID card
  let guestVipB: TestGuest; // owned by mm2, verified + ID card + active VIP
  let guestFreeC: TestGuest; // owned by mm1, verified + ID card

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

  async function registerGuest(opts: {
    qr: string;
    fullName: string;
    gender: 'male' | 'female';
    phone: string;
    city: string;
    withIdCard: boolean;
    verified: boolean;
    vip?: boolean;
    seq: number;
  }): Promise<TestGuest> {
    const capRes = await created.app.inject({ method: 'GET', url: '/api/public/captcha' });
    const { captchaId } = capRes.json() as { captchaId: string };
    const captchaCode = created.ctx.captcha.getCodeForTest(captchaId)!;

    const res = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${opts.qr}`,
      payload: {
        captchaId,
        captchaCode,
        privacyAccepted: true,
        fullName: opts.fullName,
        gender: opts.gender,
        birthYear: 1994,
        phone: opts.phone,
        ...(opts.withIdCard ? { idCard: makeValidIdCard(opts.seq, opts.gender) } : {}),
        city: opts.city,
        education: '本科',
        occupation: '设计师',
        clientPassword: 'Password123!',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { submissionId: number; guestCode: string; clientToken: string };

    if (opts.verified) {
      created.ctx.db
        .prepare(`UPDATE submissions SET status = 'verified', guest_public_visible = 1 WHERE id = ?`)
        .run(body.submissionId);
    }
    if (opts.vip) {
      const future = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
      created.ctx.db
        .prepare(
          `UPDATE submissions SET member_tier = 'vip_year', member_expires_at = ?, member_quota_total = 12 WHERE id = ?`
        )
        .run(future, body.submissionId);
    }

    return {
      id: body.submissionId,
      guestCode: body.guestCode,
      token: body.clientToken,
      fullName: opts.fullName,
    };
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v52-test-'));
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
        username: 'mm1_v52',
        password: 'Password123!',
        displayName: '红娘张梅',
        phone: '13952000001',
      },
    });
    expect(mm1Res.statusCode).toBe(201);
    mm1Qr = (mm1Res.json() as { user: { qrCode: string } }).user.qrCode;

    const mm2Res = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm2_v52',
        password: 'Password123!',
        displayName: '红娘李兰',
        phone: '13952000002',
      },
    });
    expect(mm2Res.statusCode).toBe(201);
    mm2Qr = (mm2Res.json() as { user: { qrCode: string } }).user.qrCode;

    mm1Token = await loginStaff('mm1_v52', 'Password123!');
    mm2Token = await loginStaff('mm2_v52', 'Password123!');

    guestUnverifiedNoId = await registerGuest({
      qr: mm1Qr,
      fullName: '王未核验',
      gender: 'male',
      phone: '13852000001',
      city: '杭州市',
      withIdCard: false,
      verified: false,
      seq: 11,
    });

    guestVerifiedNoId = await registerGuest({
      qr: mm1Qr,
      fullName: '周缺证件',
      gender: 'female',
      phone: '13852000002',
      city: '杭州市',
      withIdCard: false,
      verified: true,
      seq: 22,
    });

    guestFreeA = await registerGuest({
      qr: mm1Qr,
      fullName: '林星河',
      gender: 'female',
      phone: '13852000003',
      city: '杭州市',
      withIdCard: true,
      verified: true,
      seq: 33,
    });

    guestVipB = await registerGuest({
      qr: mm2Qr,
      fullName: '陆金陵',
      gender: 'male',
      phone: '13852000004',
      city: '南京市',
      withIdCard: true,
      verified: true,
      vip: true,
      seq: 44,
    });

    guestFreeC = await registerGuest({
      qr: mm1Qr,
      fullName: '赵云端',
      gender: 'male',
      phone: '13852000005',
      city: '苏州市',
      withIdCard: true,
      verified: true,
      seq: 55,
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

  it('1. enforces Real-Name + 18-digit ID card gate on board posts & replies and exposes boardEligibility on /me', async () => {
    // Unverified + no ID -> blocked (403 BOARD_VERIFY_REQUIRED)
    const meUnv = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { Authorization: `Bearer ${guestUnverifiedNoId.token}` },
    });
    expect(meUnv.statusCode).toBe(200);
    const profUnv = (meUnv.json() as { profile: ClientSelfProfile }).profile;
    expect(profUnv.boardEligibility?.canPost).toBe(false);
    expect(profUnv.boardEligibility?.reasonCode).toBe('BOARD_VERIFY_REQUIRED');
    expect(profUnv.idCardVerifiedFormat).toBe(false);

    const postUnv = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestUnverifiedNoId.token}` },
      payload: { category: 'treehole', content: '未核验用户尝试发帖应该被门禁拦住' },
    });
    expect(postUnv.statusCode).toBe(403);
    expect((postUnv.json() as { code: string }).code).toBe('BOARD_VERIFY_REQUIRED');

    // Verified status WITHOUT ID card -> still blocked (403 BOARD_VERIFY_REQUIRED)
    const postNoId = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestVerifiedNoId.token}` },
      payload: { category: 'treehole', content: '仅有核验状态但缺身份证号同样不能发帖' },
    });
    expect(postNoId.statusCode).toBe(403);
    expect((postNoId.json() as { code: string }).code).toBe('BOARD_VERIFY_REQUIRED');

    // Verified + valid ID card -> eligible and succeeds!
    const meA = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
    });
    const profA = (meA.json() as { profile: ClientSelfProfile }).profile;
    expect(profA.boardEligibility?.canPost).toBe(true);
    expect(profA.idCardVerifiedFormat).toBe(true);
  });

  it('2. assigns deterministic per-category daily anonymous aliases and preserves post author alias on own thread', async () => {
    const pTreehole = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
      payload: {
        category: 'treehole',
        content: '树洞首帖：希望能遇到三观合拍、沟通温柔的伴侣。',
        isAnonymous: true,
      },
    });
    expect(pTreehole.statusCode).toBe(201);
    const treeholeItem = (pTreehole.json() as { item: BoardPostItem }).item;

    const pConfession = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
      payload: {
        category: 'confession',
        content: '匿名喊话：祝大家今年都能找到心仪的有缘人！',
        isAnonymous: true,
      },
    });
    expect(pConfession.statusCode).toBe(201);
    const confessionItem = (pConfession.json() as { item: BoardPostItem }).item;

    // Different category on same day => DIFFERENT anonymous alias!
    expect(confessionItem.authorLabel).not.toBe(treeholeItem.authorLabel);

    // Same user replying in same category on same day => SAME alias; and post author gets isPostAuthor=true
    const selfReply = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${treeholeItem.id}/replies`,
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
      payload: { content: '补充一句：平时喜欢阅读和散步。', isAnonymous: true },
    });
    expect(selfReply.statusCode).toBe(201);
    const selfReplyItem = (selfReply.json() as { item: BoardReplyItem }).item;
    expect(selfReplyItem.authorLabel).toBe(treeholeItem.authorLabel);
    expect(selfReplyItem.isPostAuthor).toBe(true);
    expect(selfReplyItem.isReadByAuthor).toBe(true);

    // VIP user replying to treehole gets same alias on two replies in treehole, different alias in confession
    const bReplyTreehole = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${treeholeItem.id}/replies`,
      headers: { Authorization: `Bearer ${guestVipB.token}` },
      payload: { content: '非常认同，沟通温柔真的很重要！', isAnonymous: true },
    });
    expect(bReplyTreehole.statusCode).toBe(201);
    const bAliasTreehole = (bReplyTreehole.json() as { item: BoardReplyItem }).item.authorLabel;

    const bPostTreehole = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestVipB.token}` },
      payload: {
        category: 'treehole',
        content: '我在南京工作，平时喜欢徒步和咖啡，期待真诚交流。',
        isAnonymous: true,
      },
    });
    expect(bPostTreehole.statusCode).toBe(201);
    expect((bPostTreehole.json() as { item: BoardPostItem }).item.authorLabel).toBe(bAliasTreehole);

    const bReplyConfession = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${confessionItem.id}/replies`,
      headers: { Authorization: `Bearer ${guestVipB.token}` },
      payload: { content: '借楼接好运！', isAnonymous: true },
    });
    expect(bReplyConfession.statusCode).toBe(201);
    expect((bReplyConfession.json() as { item: BoardReplyItem }).item.authorLabel).not.toBe(
      bAliasTreehole
    );

    // Unverified user also blocked from replying (403 BOARD_VERIFY_REQUIRED)
    const unvReply = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${treeholeItem.id}/replies`,
      headers: { Authorization: `Bearer ${guestUnverifiedNoId.token}` },
      payload: { content: '未认证尝试回复' },
    });
    expect(unvReply.statusCode).toBe(403);
    expect((unvReply.json() as { code: string }).code).toBe('BOARD_VERIFY_REQUIRED');
  });

  it('3. enforces Free(5/30/5) vs VIP(40/200/50) quotas, unread reply tracking, auto-mark-read, and reply deletion', async () => {
    // Check Guest A's unread replies from previous test (B replied on A's treehole + confession => 2 unread!)
    const meBefore = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
    });
    const meBeforeBody = meBefore.json() as {
      profile: ClientSelfProfile;
      stats: { unreadBoardReplyCount: number; myBoardPostCount: number };
    };
    expect(meBeforeBody.profile.unreadBoardReplyCount).toBe(2);
    expect(meBeforeBody.stats.unreadBoardReplyCount).toBe(2);
    expect(meBeforeBody.stats.myBoardPostCount).toBe(2);

    // GET /api/client/board?onlyUnread=1 surfaces A's posts with unread replies
    const unreadFeed = await created.app.inject({
      method: 'GET',
      url: '/api/client/board?onlyUnread=1',
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
    });
    expect(unreadFeed.statusCode).toBe(200);
    const unreadBody = unreadFeed.json() as BoardListResponse;
    expect(unreadBody.items.length).toBe(2);
    expect(unreadBody.dailyPostLimit).toBe(5);
    expect(unreadBody.dailyReplyLimit).toBe(30);
    expect(unreadBody.unreadBoardReplyCount).toBe(2);

    const aTreeholePost = unreadBody.items.find((p) => p.category === 'treehole')!;
    const aConfessionPost = unreadBody.items.find((p) => p.category === 'confession')!;
    expect(aTreeholePost.replyLimit).toBe(5);
    expect(aTreeholePost.unreadReplyCount).toBe(1);

    // Author reading GET /api/client/board/:id/replies auto-marks that post's replies read
    const readTreehole = await created.app.inject({
      method: 'GET',
      url: `/api/client/board/${aTreeholePost.id}/replies`,
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
    });
    expect(readTreehole.statusCode).toBe(200);
    const readTreeholeBody = readTreehole.json() as BoardRepliesResponse;
    expect(readTreeholeBody.unreadBoardReplyCount).toBe(1);

    // Explicit POST /api/client/board/:id/replies/read clears remaining unread count to 0
    const markReadRes = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${aConfessionPost.id}/replies/read`,
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
    });
    expect(markReadRes.statusCode).toBe(200);
    expect(markReadRes.json()).toEqual({ ok: true, unreadBoardReplyCount: 0 });

    // Free post capacity = 5: aTreeholePost already has 2 replies (A + B), add 3 more to reach 5, 6th hits 403 BOARD_REPLY_LIMIT_REACHED
    let deletableReplyId = 0;
    for (let i = 0; i < 3; i++) {
      const r = await created.app.inject({
        method: 'POST',
        url: `/api/client/board/${aTreeholePost.id}/replies`,
        headers: { Authorization: `Bearer ${guestFreeC.token}` },
        payload: { content: `支持楼主第 ${i + 3} 条温暖回复`, replyToAlias: aTreeholePost.authorLabel },
      });
      expect(r.statusCode).toBe(201);
      deletableReplyId = (r.json() as { item: BoardReplyItem }).item.id;
    }

    const hitFreeCap = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${aTreeholePost.id}/replies`,
      headers: { Authorization: `Bearer ${guestVipB.token}` },
      payload: { content: '第 6 条回复应触发普通帖 5 条上限拦截' },
    });
    expect(hitFreeCap.statusCode).toBe(403);
    expect((hitFreeCap.json() as { code: string }).code).toBe('BOARD_REPLY_LIMIT_REACHED');

    // Non-author cannot delete C's reply (403); author C deletes own reply
    const forbidDelReply = await created.app.inject({
      method: 'DELETE',
      url: `/api/client/board/replies/${deletableReplyId}`,
      headers: { Authorization: `Bearer ${guestVipB.token}` },
    });
    expect(forbidDelReply.statusCode).toBe(403);

    const ownDelReply = await created.app.inject({
      method: 'DELETE',
      url: `/api/client/board/replies/${deletableReplyId}`,
      headers: { Authorization: `Bearer ${guestFreeC.token}` },
    });
    expect(ownDelReply.statusCode).toBe(200);

    // Re-fill 5th reply so post stays at 5/5 for testing matchmaker official reply bypass later!
    const refill = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${aTreeholePost.id}/replies`,
      headers: { Authorization: `Bearer ${guestFreeC.token}` },
      payload: { content: '补齐第 5 条回复' },
    });
    expect(refill.statusCode).toBe(201);

    // VIP user B's post has replyLimit=50 and accepts 6+ replies effortlessly, AND VIP can post >5 times/day (limit 40)
    const bList = await created.app.inject({
      method: 'GET',
      url: '/api/client/board?onlyMine=1',
      headers: { Authorization: `Bearer ${guestVipB.token}` },
    });
    const bListBody = bList.json() as BoardListResponse;
    expect(bListBody.dailyPostLimit).toBe(40);
    expect(bListBody.dailyReplyLimit).toBe(200);
    const bPost = bListBody.items[0];
    expect(bPost.replyLimit).toBe(50);

    for (let i = 0; i < 6; i++) {
      const r = await created.app.inject({
        method: 'POST',
        url: `/api/client/board/${bPost.id}/replies`,
        headers: { Authorization: `Bearer ${guestFreeA.token}` },
        payload: { content: `VIP 大容量帖回复测试 #${i + 1}` },
      });
      expect(r.statusCode).toBe(201);
    }

    // VIP creates 5 more posts (total 6 today > free limit 5) -> all succeed!
    for (let i = 0; i < 5; i++) {
      const vp = await created.app.inject({
        method: 'POST',
        url: '/api/client/board',
        headers: { Authorization: `Bearer ${guestVipB.token}` },
        payload: { category: 'topic', content: `VIP 每日 40 帖权益验证第 ${i + 2} 帖，讨论择偶观念。` },
      });
      expect(vp.statusCode).toBe(201);
    }

    // Free user C daily reply limit (30/day): seed remaining count up to 30 today, then next fails with 429 DAILY_REPLY_LIMIT
    const nowIso = new Date().toISOString();
    const existingCReplies = (
      created.ctx.db
        .prepare(`SELECT COUNT(*) AS cnt FROM board_replies WHERE submission_id = ? AND status != 'deleted'`)
        .get(guestFreeC.id) as { cnt: number }
    ).cnt;
    const toSeed = Math.max(0, 30 - Number(existingCReplies));
    const seedStmt = created.ctx.db.prepare(
      `INSERT INTO board_replies (post_id, submission_id, staff_user_id, is_anonymous, alias_name, reply_to_alias, content, ip_region, status, is_read_by_author, created_at)
       VALUES (?, ?, NULL, 1, '测试别名#100', '', '配额验证占位回复', '苏州市', 'published', 1, ?)`
    );
    for (let i = 0; i < toSeed; i++) {
      seedStmt.run(bPost.id, guestFreeC.id, nowIso);
    }

    const dailyReplyHit = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${bPost.id}/replies`,
      headers: { Authorization: `Bearer ${guestFreeC.token}` },
      payload: { content: '超出每日 30 条回复上限' },
    });
    expect(dailyReplyHit.statusCode).toBe(429);
    expect((dailyReplyHit.json() as { code: string }).code).toBe('DAILY_REPLY_LIMIT');
  });

  it('4. enforces matchmaker anti-poaching patrol, hide with audit logs, and official reply bypassing free 5-reply cap', async () => {
    // MM1 owns Guest A; MM2 owns Guest B.
    const patrolRes = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/board?pageSize=50',
      headers: { Authorization: `Bearer ${mm1Token}` },
    });
    expect(patrolRes.statusCode).toBe(200);
    const patrolItems = (patrolRes.json() as BoardListResponse).items;

    const aPostInPatrol = patrolItems.find((p) => p.authorRealGuestCode === guestFreeA.guestCode)!;
    expect(aPostInPatrol).toBeDefined();
    expect(aPostInPatrol.isMyGuest).toBe(true);
    expect(aPostInPatrol.authorFullName).toBe(guestFreeA.fullName);
    expect(aPostInPatrol.ownerMatchmakerName).toBe('红娘张梅');

    const bPostInPatrol = patrolItems.find((p) => p.ownerMatchmakerName === '红娘李兰')!;
    expect(bPostInPatrol).toBeDefined();
    expect(bPostInPatrol.isMyGuest).toBe(false);
    expect(bPostInPatrol.authorMaskedLabel).toBe('陆先生');
    expect('authorFullName' in bPostInPatrol).toBe(false);
    expect('authorRealGuestCode' in bPostInPatrol).toBe(false);
    expect(JSON.stringify(bPostInPatrol)).not.toContain(guestVipB.fullName);
    expect(JSON.stringify(bPostInPatrol)).not.toContain(guestVipB.guestCode);

    // Anti-poaching search: MM1 cannot probe MM2's client by searching their fullName
    const probeSearch = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/board?q=${encodeURIComponent(guestVipB.fullName)}`,
      headers: { Authorization: `Bearer ${mm1Token}` },
    });
    expect(probeSearch.statusCode).toBe(200);
    expect((probeSearch.json() as BoardListResponse).items).toHaveLength(0);

    // Patrol replies also enforce anti-poaching!
    const aTreehole = patrolItems.find(
      (p) => p.authorRealGuestCode === guestFreeA.guestCode && p.category === 'treehole'
    )!;
    const patrolReplies = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/board/${aTreehole.id}/replies`,
      headers: { Authorization: `Bearer ${mm1Token}` },
    });
    expect(patrolReplies.statusCode).toBe(200);
    const repliesList = (patrolReplies.json() as BoardRepliesResponse).items;
    const bReplyInPatrol = repliesList.find((r) => r.ownerMatchmakerName === '红娘李兰')!;
    expect(bReplyInPatrol).toBeDefined();
    expect(bReplyInPatrol.isMyGuest).toBe(false);
    expect(bReplyInPatrol.authorMaskedLabel).toBe('陆先生');
    expect('authorFullName' in bReplyInPatrol).toBe(false);
    expect('authorRealGuestCode' in bReplyInPatrol).toBe(false);

    // Official matchmaker reply SUCCEEDS even though aTreehole is already at 5/5 free reply cap!
    const officialReplyRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/board/${aTreehole.id}/official-reply`,
      headers: { Authorization: `Bearer ${mm1Token}` },
      payload: { content: '红娘张梅温馨提示：平台已为优质嘉宾提供一对一牵线服务，欢迎私信专属红娘！' },
    });
    expect(officialReplyRes.statusCode).toBe(201);
    const officialReply = (officialReplyRes.json() as { item: BoardReplyItem }).item;
    expect(officialReply.isOfficial).toBe(true);
    expect(officialReply.authorGender).toBe('official');
    expect(officialReply.authorLabel).toBe('红娘张梅（红娘）');

    // MM1 hides B's reply and one of B's posts -> audit logs record board_moderate
    const hideReplyRes = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/board/replies/${bReplyInPatrol.id}`,
      headers: { Authorization: `Bearer ${mm1Token}` },
      payload: { status: 'hidden' },
    });
    expect(hideReplyRes.statusCode).toBe(200);
    expect((hideReplyRes.json() as { item: BoardReplyItem }).item.status).toBe('hidden');

    const hidePostRes = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/board/${bPostInPatrol.id}`,
      headers: { Authorization: `Bearer ${mm1Token}` },
      payload: { status: 'hidden' },
    });
    expect(hidePostRes.statusCode).toBe(200);
    expect((hidePostRes.json() as { item: BoardPostItem }).item.status).toBe('hidden');

    const modAuditCnt = (
      created.ctx.db
        .prepare(`SELECT COUNT(*) AS cnt FROM ownership_logs WHERE action = 'board_moderate'`)
        .get() as { cnt: number }
    ).cnt;
    expect(Number(modAuditCnt)).toBeGreaterThanOrEqual(2);
  });

  it('5. enforces admin banned words filter, board ban (3d/permanent/unban), and admin reply moderation', async () => {
    // Configure custom banned words via PUT /api/admin/settings
    const putSettings = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { boardBannedWords: '杀猪盘, 外汇投资\n兼职刷单' },
    });
    expect(putSettings.statusCode).toBe(200);
    expect((putSettings.json() as SystemSettings).boardBannedWords).toContain('杀猪盘');

    // Client post containing custom banned word blocked with 400 SENSITIVE_WORD_BLOCKED
    const badPost = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
      payload: { category: 'treehole', content: '最近听说有人做外汇投资收益超高，大家怎么看' },
    });
    expect(badPost.statusCode).toBe(400);
    expect((badPost.json() as { code: string }).code).toBe('SENSITIVE_WORD_BLOCKED');

    // Client reply containing custom banned word blocked with 400 SENSITIVE_WORD_BLOCKED
    const pubBoard = await created.app.inject({ method: 'GET', url: '/api/client/board' });
    const anyPostId = (pubBoard.json() as BoardListResponse).items[0].id;

    const badReply = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${anyPostId}/replies`,
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
      payload: { content: '小心兼职刷单陷阱哦' },
    });
    expect(badReply.statusCode).toBe(400);
    expect((badReply.json() as { code: string }).code).toBe('SENSITIVE_WORD_BLOCKED');

    // Admin bans Guest A for 3d
    const ban3d = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${guestFreeA.id}/board-ban`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { duration: '3d', reason: '多次发送引流内容' },
    });
    expect(ban3d.statusCode).toBe(200);
    const ban3dBody = ban3d.json() as {
      ok: boolean;
      boardBannedUntil: string;
      boardBanReason: string;
    };
    expect(ban3dBody.boardBannedUntil).toBeTruthy();
    expect(ban3dBody.boardBanReason).toBe('多次发送引流内容');

    // Banned Guest A blocked on BOTH post & reply with 403 BOARD_BANNED
    const bannedPost = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
      payload: { category: 'treehole', content: '禁言期间正常内容也必须被拦住' },
    });
    expect(bannedPost.statusCode).toBe(403);
    expect((bannedPost.json() as { code: string }).code).toBe('BOARD_BANNED');

    const bannedReply = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${anyPostId}/replies`,
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
      payload: { content: '禁言期间回复也必须拦住' },
    });
    expect(bannedReply.statusCode).toBe(403);
    expect((bannedReply.json() as { code: string }).code).toBe('BOARD_BANNED');

    // Admin board list exposes ban fields + ownerMatchmakerName
    const adminBoard = await created.app.inject({
      method: 'GET',
      url: '/api/admin/board',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminBoard.statusCode).toBe(200);
    const aInAdmin = (adminBoard.json() as BoardListResponse).items.find(
      (p) => p.submissionId === guestFreeA.id
    )!;
    expect(aInAdmin.ownerMatchmakerName).toBe('红娘张梅');
    expect(aInAdmin.authorBoardBanReason).toBe('多次发送引流内容');

    // Escalate to permanent ban -> then unban -> Guest A can post again!
    const banPerm = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${guestFreeA.id}/board-ban`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { duration: 'permanent', reason: '严重违规' },
    });
    expect((banPerm.json() as { boardBannedUntil: string }).boardBannedUntil).toBe('permanent');

    const unban = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${guestFreeA.id}/board-ban`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { duration: 'unban', reason: '申诉核实后解封' },
    });
    expect(unban.statusCode).toBe(200);
    expect((unban.json() as { boardBannedUntil: string }).boardBannedUntil).toBe('');

    const postAfterUnban = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
      payload: { category: 'qa', content: '解封后正常提问：第一次见面聊什么最自然？' },
    });
    expect(postAfterUnban.statusCode).toBe(201);

    // Admin official reply + delete reply endpoints
    const adminReply = await created.app.inject({
      method: 'POST',
      url: `/api/admin/board/${anyPostId}/official-reply`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { content: '官方客服答疑：轻松聊旅行和美食最自然！' },
    });
    expect(adminReply.statusCode).toBe(201);
    const adminReplyId = (adminReply.json() as { item: BoardReplyItem }).item.id;

    const adminRepliesList = await created.app.inject({
      method: 'GET',
      url: `/api/admin/board/${anyPostId}/replies`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminRepliesList.statusCode).toBe(200);
    expect(
      (adminRepliesList.json() as BoardRepliesResponse).items.some((r) => r.id === adminReplyId)
    ).toBe(true);

    const adminDelReply = await created.app.inject({
      method: 'DELETE',
      url: `/api/admin/board/replies/${adminReplyId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminDelReply.statusCode).toBe(200);

    const banLogsCnt = (
      created.ctx.db
        .prepare(`SELECT COUNT(*) AS cnt FROM ownership_logs WHERE action = 'board_ban'`)
        .get() as { cnt: number }
    ).cnt;
    expect(Number(banLogsCnt)).toBe(3);
  });

  it('6. returns interleaved celebrations + board items in GET /api/client/ambient-stream with zero PII and mutual block filtering', async () => {
    // Seed a visible success story celebration
    const nowIso = new Date().toISOString();
    created.ctx.db
      .prepare(
        `INSERT INTO success_stories (
           source, message, guest_a_label, guest_b_label, matchmaker_name, celebrated_date,
           is_visible, is_pinned, sort_order, created_at, updated_at
         ) VALUES ('manual', '恭喜杭州94年陈女士与南京93年周先生在红娘老师引荐下甜蜜牵手！', '94年·陈女士', '93年·周先生', '红娘张梅', '2026-12-06', 1, 1, 10, ?, ?)`
      )
      .run(nowIso, nowIso);

    const pubStream = await created.app.inject({
      method: 'GET',
      url: '/api/client/ambient-stream',
    });
    expect(pubStream.statusCode).toBe(200);
    const streamBody = pubStream.json() as AmbientStreamResponse;
    expect(streamBody.items.length).toBeGreaterThanOrEqual(3);
    expect(streamBody.items.some((i) => i.type === 'celebration')).toBe(true);
    expect(streamBody.items.some((i) => i.type === 'board')).toBe(true);
    // First item is celebration, second is board (clean interleaving)
    expect(streamBody.items[0].type).toBe('celebration');
    expect(streamBody.items[1].type).toBe('board');

    // Strictly ZERO PII / raw IP leakage
    const serialized = JSON.stringify(streamBody);
    expect(serialized).not.toContain(guestFreeA.fullName);
    expect(serialized).not.toContain(guestVipB.fullName);
    expect(serialized).not.toContain(guestFreeA.guestCode);
    expect(serialized).not.toContain(guestVipB.guestCode);

    // Mutual block filtering: Guest A blocks Guest B -> B's board posts disappear from A's ambient stream
    const blockRes = await created.app.inject({
      method: 'POST',
      url: `/api/client/blocks/${guestVipB.guestCode}`,
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
    });
    expect(blockRes.statusCode).toBe(200);

    const bPostIds = new Set(
      (
        created.ctx.db
          .prepare(`SELECT id FROM board_posts WHERE submission_id = ?`)
          .all(guestVipB.id) as Array<{ id: number }>
      ).map((r) => Number(r.id))
    );

    const aStream = await created.app.inject({
      method: 'GET',
      url: '/api/client/ambient-stream',
      headers: { Authorization: `Bearer ${guestFreeA.token}` },
    });
    expect(aStream.statusCode).toBe(200);
    const aItems = (aStream.json() as AmbientStreamResponse).items;
    expect(aItems.some((i) => i.boardPostId !== undefined && bPostIds.has(i.boardPostId))).toBe(
      false
    );
  });
});
