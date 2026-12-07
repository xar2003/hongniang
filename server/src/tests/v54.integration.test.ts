import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { runMigrations } from '../db/migrations.js';
import type {
  BoardListResponse,
  BoardPostItem,
  BoardRepliesResponse,
  ClientBootstrapResponse,
  ClientLikesResponse,
  ClientMatchRequestItem,
  ClientSelfProfile,
  ProfileViewsResponse,
  StaffMatchRequestItem,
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

// 1x1 PNG buffer for real showcase photo testing
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

describe('Hongniang V5.4 Idempotent Live SQLite Migration (V5.3.1 -> V5.4)', () => {
  let tmpDir: string;
  let created: CreatedApp;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v54-mig-'));
    const dbPath = path.join(tmpDir, 'legacy-v531.db');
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
      CREATE TABLE match_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
        to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
        handler_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
        is_mutual INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','contacted','evaluating','agreed','meetup','completed','closed')),
        matchmaker_reply TEXT NOT NULL DEFAULT '',
        is_deleted INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT NOT NULL DEFAULT '',
        deleted_by_user_id INTEGER DEFAULT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE board_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
        category TEXT NOT NULL DEFAULT 'treehole' CHECK(category IN ('treehole','confession','topic','qa')),
        is_anonymous INTEGER NOT NULL DEFAULT 1,
        alias_name TEXT NOT NULL DEFAULT '',
        target_guest_code TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL,
        ip_region TEXT NOT NULL DEFAULT '',
        like_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','hidden','deleted')),
        is_pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    rawDb
      .prepare(
        `INSERT INTO users (username, password_hash, role, display_name, qr_code, form_config_json, created_at, updated_at)
         VALUES ('legacy_mm', 'hash', 'matchmaker', '旧红娘', 'LEGQR54', '{}', ?, ?)`
      )
      .run(now, now);
    rawDb
      .prepare(
        `INSERT INTO submissions (guest_code, owner_matchmaker_id, source_matchmaker_id, status, locked_until, full_name, gender, phone_enc, phone_masked, phone_hash, created_at, updated_at)
         VALUES ('FC-OLD541', 1, 1, 'verified', ?, '旧嘉宾甲', 'female', 'enc', '138****0001', 'h1', ?, ?),
                ('FC-OLD542', 1, 1, 'verified', ?, '旧嘉宾乙', 'male', 'enc', '138****0002', 'h2', ?, ?)`
      )
      .run(now, now, now, now, now, now);
    rawDb
      .prepare(
        `INSERT INTO board_posts (submission_id, category, is_anonymous, alias_name, target_guest_code, content, ip_region, created_at, updated_at)
         VALUES (2, 'confession', 1, '星河旅人#101', 'FC-OLD541', '旧库留存的匿名表白内容', '浙江', ?, ?)`
      )
      .run(now, now);
    rawDb
      .prepare(
        `INSERT INTO match_requests (from_submission_id, to_submission_id, handler_matchmaker_id, note, status, created_at, updated_at)
         VALUES (2, 1, 1, '旧库牵线单', 'pending', ?, ?)`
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
    if (created) {
      await created.app.close();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('adds V5.4 columns & index idempotently without data loss and seeds all 9 quota defaults', async () => {
    // Run migrations a second time to verify strict idempotency
    runMigrations(created.ctx.db);

    const bpCols = new Set(
      (created.ctx.db.prepare(`PRAGMA table_info(board_posts)`).all() as Array<{ name: string }>).map(
        (c) => String(c.name)
      )
    );
    expect(bpCols.has('target_read_at')).toBe(true);

    const idxRows = created.ctx.db
      .prepare(`PRAGMA index_list(board_posts)`)
      .all() as Array<{ name: string }>;
    expect(idxRows.some((r) => r.name === 'idx_board_posts_target')).toBe(true);

    const mrCols = new Set(
      (
        created.ctx.db.prepare(`PRAGMA table_info(match_requests)`).all() as Array<{ name: string }>
      ).map((c) => String(c.name))
    );
    expect(mrCols.has('source_board_post_id')).toBe(true);
    expect(mrCols.has('source_anonymous_alias')).toBe(true);
    expect(mrCols.has('is_anonymous_origin')).toBe(true);
    expect(mrCols.has('identity_unlocked')).toBe(true);

    // Pre-existing rows preserved intact
    const postRow = created.ctx.db
      .prepare(`SELECT content, target_guest_code, target_read_at FROM board_posts WHERE id = 1`)
      .get() as { content: string; target_guest_code: string; target_read_at: string };
    expect(postRow.content).toBe('旧库留存的匿名表白内容');
    expect(postRow.target_guest_code).toBe('FC-OLD541');
    expect(postRow.target_read_at).toBe('');

    const mrRow = created.ctx.db
      .prepare(
        `SELECT note, is_anonymous_origin, identity_unlocked FROM match_requests WHERE id = 1`
      )
      .get() as { note: string; is_anonymous_origin: number; identity_unlocked: number };
    expect(mrRow.note).toBe('旧库牵线单');
    expect(mrRow.is_anonymous_origin).toBe(0);
    expect(mrRow.identity_unlocked).toBe(0);

    // Bootstrap returns all 9 new defaults
    const bootRes = await created.app.inject({ method: 'GET', url: '/api/client/bootstrap' });
    expect(bootRes.statusCode).toBe(200);
    const boot = bootRes.json() as ClientBootstrapResponse;
    expect(boot.vipRequireForViewedMe).toBe(true);
    expect(boot.guestPreviewLimit).toBe(6);
    expect(boot.boardRequireVerifiedId).toBe(true);
    expect(boot.freeDailyBoardPostLimit).toBe(5);
    expect(boot.vipDailyBoardPostLimit).toBe(40);
    expect(boot.freeDailyBoardReplyLimit).toBe(30);
    expect(boot.vipDailyBoardReplyLimit).toBe(200);
    expect(boot.freePostReplyCapacity).toBe(5);
    expect(boot.vipPostReplyCapacity).toBe(50);
  });
});

describe('Hongniang V5.4 Full Integration (Confession Alerts, Anonymous Lock/Unlock & All 9 Configurable Quotas)', () => {
  let tmpDir: string;
  let created: CreatedApp;
  let adminToken: string;
  let mmToken: string;
  let mmQr: string;

  interface Guest {
    id: number;
    guestCode: string;
    token: string;
    fullName: string;
    city: string;
    showcasePhotoId: string | null;
  }

  let guestA: Guest; // verified free female with showcase photo
  let guestB: Guest; // verified VIP male with showcase photo
  let guestC: Guest; // verified VIP male
  let guestUnverified: Guest; // unverified, NO ID card
  const extraPublicGuests: Guest[] = [];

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

  async function registerGuest(opts: {
    fullName: string;
    gender: 'male' | 'female';
    phone: string;
    seq: number;
    city: string;
    verified?: boolean;
    withIdCard?: boolean;
    vip?: boolean;
    publicVisible?: boolean;
    withShowcasePhoto?: boolean;
  }): Promise<Guest> {
    const capRes = await created.app.inject({ method: 'GET', url: '/api/public/captcha' });
    const { captchaId } = capRes.json() as { captchaId: string };
    const captchaCode = created.ctx.captcha.getCodeForTest(captchaId)!;

    const payload: Record<string, unknown> = {
      captchaId,
      captchaCode,
      privacyAccepted: true,
      fullName: opts.fullName,
      gender: opts.gender,
      birthYear: 1994,
      phone: opts.phone,
      city: opts.city,
      education: '本科',
      occupation: '工程师',
      clientPassword: 'Password123!',
    };
    if (opts.withIdCard !== false) {
      payload.idCard = makeValidIdCard(opts.seq, opts.gender);
    }

    const res = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mmQr}`,
      payload,
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { submissionId: number; guestCode: string; clientToken: string };

    if (opts.verified !== false || opts.publicVisible !== false) {
      created.ctx.db
        .prepare(`UPDATE submissions SET status = ?, guest_public_visible = ? WHERE id = ?`)
        .run(opts.verified === false ? 'new' : 'verified', opts.publicVisible === false ? 0 : 1, body.submissionId);
    }

    if (opts.vip) {
      const future = new Date(Date.now() + 90 * 86400_000).toISOString();
      created.ctx.db
        .prepare(
          `UPDATE submissions
           SET member_tier = 'vip_year', member_expires_at = ?, member_quota_total = 20, member_meetup_total = 5
           WHERE id = ?`
        )
        .run(future, body.submissionId);
    }

    let showcasePhotoId: string | null = null;
    if (opts.withShowcasePhoto) {
      const photoId = `v54-photo-${body.submissionId}`;
      const relOrig = `v54/${photoId}.png`;
      const absOrig = path.join(created.ctx.config.uploadsDir, relOrig);
      fs.mkdirSync(path.dirname(absOrig), { recursive: true });
      fs.writeFileSync(absOrig, TINY_PNG);
      created.ctx.db
        .prepare(
          `INSERT INTO submission_photos (
             id, submission_id, photo_type, orig_path, thumb_path, size_bytes, mime_type, sort_order, created_at
           ) VALUES (?, ?, 'showcase', ?, ?, ?, 'image/png', 0, ?)`
        )
        .run(photoId, body.submissionId, relOrig, relOrig, TINY_PNG.length, new Date().toISOString());
      showcasePhotoId = photoId;
    }

    return {
      id: body.submissionId,
      guestCode: body.guestCode,
      token: body.clientToken,
      fullName: opts.fullName,
      city: opts.city,
      showcasePhotoId,
    };
  }

  async function updateSettings(patch: Partial<SystemSettings>): Promise<SystemSettings> {
    const res = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: patch,
    });
    expect(res.statusCode).toBe(200);
    return res.json() as SystemSettings;
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v54-int-'));
    const config = createConfig({
      nodeEnv: 'test',
      dataDir: tmpDir,
      dbPath: path.join(tmpDir, 'v54.db'),
      uploadsDir: path.join(tmpDir, 'uploads'),
      initAdminUsername: 'admin',
      initAdminPassword: 'AdminPassword123!',
      bcryptRounds: 4,
    });
    created = await createApp(config);
    await created.app.ready();

    adminToken = await loginStaff(config.initAdminUsername, config.initAdminPassword);

    const mmRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_v54',
        password: 'MmPassword123!',
        displayName: '红娘苏老师',
        phone: '13954000001',
      },
    });
    expect(mmRes.statusCode).toBe(201);
    mmQr = (mmRes.json() as { user: { qrCode: string } }).user.qrCode;
    mmToken = await loginStaff('mm_v54', 'MmPassword123!');

    guestA = await registerGuest({
      fullName: '林星语',
      gender: 'female',
      phone: '13854000001',
      seq: 101,
      city: '杭州市',
      withShowcasePhoto: true,
    });
    guestB = await registerGuest({
      fullName: '周明远',
      gender: 'male',
      phone: '13854000002',
      seq: 102,
      city: '苏州市',
      vip: true,
      withShowcasePhoto: true,
    });
    guestC = await registerGuest({
      fullName: '陈知行',
      gender: 'male',
      phone: '13854000003',
      seq: 103,
      city: '南京市',
      vip: true,
    });
    guestUnverified = await registerGuest({
      fullName: '赵未核验',
      gender: 'female',
      phone: '13854000004',
      seq: 104,
      city: '上海市',
      verified: false,
      withIdCard: false,
      publicVisible: false,
    });

    // Seed 5 more public guests (total 8 public guests) for testing guestPreviewLimit (default 6 vs custom 2)
    for (let i = 0; i < 5; i++) {
      extraPublicGuests.push(
        await registerGuest({
          fullName: `展示嘉宾${i + 1}`,
          gender: i % 2 === 0 ? 'female' : 'male',
          phone: `1385400010${i}`,
          seq: 200 + i,
          city: '杭州市',
        })
      );
    }
  });

  afterAll(async () => {
    if (created) {
      await created.app.close();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. delivers anonymous confession @guestCode alerts, ?onlyMentioned=1, mutual-block isolation, and POST /mentions/read', async () => {
    // B posts anonymous confession targeting A
    const confBRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: {
        category: 'confession',
        isAnonymous: true,
        targetGuestCode: guestA.guestCode.toLowerCase(),
        content: '在广场上看到你的资料，觉得三观和生活节奏都很合拍，悄悄向你表白。',
      },
    });
    expect(confBRes.statusCode).toBe(201);
    const confBId = (confBRes.json() as { item: BoardPostItem }).item.id;

    // C also posts anonymous confession targeting A
    const confCRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestC.token}` },
      payload: {
        category: 'confession',
        isAnonymous: true,
        targetGuestCode: guestA.guestCode,
        content: '很欣赏你的气质，希望能通过红娘认识一下！',
      },
    });
    expect(confCRes.statusCode).toBe(201);

    // Self confession by A targeting A MUST NOT count as unread mention
    const selfConfRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        category: 'confession',
        isAnonymous: true,
        targetGuestCode: guestA.guestCode,
        content: '给自己打打气，期待遇见良人！',
      },
    });
    expect(selfConfRes.statusCode).toBe(201);

    // Non-confession treehole post targeting A MUST NOT count in unreadConfessionCount
    const treeholeMentionRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: {
        category: 'treehole',
        isAnonymous: true,
        targetGuestCode: guestA.guestCode,
        content: '树洞里顺便提一句，今天杭州天气真不错。',
      },
    });
    expect(treeholeMentionRes.statusCode).toBe(201);

    // GET /api/client/me reports unreadConfessionCount = 2 in both profile and stats
    const meRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(meRes.statusCode).toBe(200);
    const meBody = meRes.json() as {
      profile: ClientSelfProfile;
      stats: { unreadConfessionCount: number };
    };
    expect(meBody.profile.unreadConfessionCount).toBe(2);
    expect(meBody.stats.unreadConfessionCount).toBe(2);

    // GET /api/client/board?onlyMentioned=1 excludes self, marks isTargetMe & isUnreadMention
    const mentionedRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/board?onlyMentioned=1',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(mentionedRes.statusCode).toBe(200);
    const mentionedBody = mentionedRes.json() as BoardListResponse;
    expect(mentionedBody.unreadConfessionCount).toBe(2);
    expect(mentionedBody.items).toHaveLength(3); // B confession, C confession, B treehole (excludes self)
    expect(mentionedBody.items.every((p) => p.isTargetMe === true && !p.isMine)).toBe(true);
    const unreadMentions = mentionedBody.items.filter((p) => p.isUnreadMention === true);
    expect(unreadMentions).toHaveLength(2);

    // Mutual-block isolation: A blocks C -> unreadConfessionCount drops to 1 and C's post vanishes
    const blockRes = await created.app.inject({
      method: 'POST',
      url: `/api/client/blocks/${guestC.guestCode}`,
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(blockRes.statusCode).toBe(200);
    const afterBlockRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/board?onlyMentioned=1',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    const afterBlock = afterBlockRes.json() as BoardListResponse;
    expect(afterBlock.unreadConfessionCount).toBe(1);
    expect(afterBlock.items).toHaveLength(2); // only B's confession + B's treehole

    // Unblock C -> unreadConfessionCount returns to 2
    await created.app.inject({
      method: 'POST',
      url: `/api/client/blocks/${guestC.guestCode}`,
      headers: { Authorization: `Bearer ${guestA.token}` },
    });

    // Mark single confession read by postId -> unread drops from 2 to 1
    const readOneRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board/mentions/read',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: { postId: confBId },
    });
    expect(readOneRes.statusCode).toBe(200);
    expect(readOneRes.json()).toEqual({ ok: true, unreadConfessionCount: 1 });

    // Mark all remaining confessions read -> unread drops to 0
    const readAllRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board/mentions/read',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {},
    });
    expect(readAllRes.statusCode).toBe(200);
    expect(readAllRes.json()).toEqual({ ok: true, unreadConfessionCount: 0 });

    const meAfterRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect((meAfterRes.json() as { profile: ClientSelfProfile }).profile.unreadConfessionCount).toBe(0);
  });

  it('2. locks anonymous match-request identities for both sides until matchmaker explicitly unlocks (Option A)', async () => {
    // Guest A publishes an anonymous post AND a named post
    const anonPostRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        category: 'treehole',
        isAnonymous: true,
        content: '想找一个喜欢徒步、热爱做饭、情绪稳定的另一半慢慢相处。',
      },
    });
    expect(anonPostRes.statusCode).toBe(201);
    const anonPost = (anonPostRes.json() as { item: BoardPostItem }).item;
    expect(anonPost.isAnonymous).toBe(true);
    const expectedAlias = anonPost.authorLabel;

    const namedPostRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        category: 'topic',
        isAnonymous: false,
        content: '实名冒泡：周末计划去西溪湿地散步，祝大家早日脱单！',
      },
    });
    expect(namedPostRes.statusCode).toBe(201);
    const namedPostId = (namedPostRes.json() as { item: BoardPostItem }).item.id;

    // Guest B initiates private match request from A's ANONYMOUS post
    const mrAnonRes = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${anonPost.id}/match-request`,
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: { note: '我也非常喜欢徒步和做饭，请红娘帮忙牵线' },
    });
    expect(mrAnonRes.statusCode).toBe(201);
    const anonReqId = (mrAnonRes.json() as { requestId: number }).requestId;

    // Guest C initiates match request from A's NAMED post -> NOT anonymous locked!
    const mrNamedRes = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${namedPostId}/match-request`,
      headers: { Authorization: `Bearer ${guestC.token}` },
      payload: { note: '实名帖很真诚，想认识' },
    });
    expect(mrNamedRes.statusCode).toBe(201);
    const namedReqId = (mrNamedRes.json() as { requestId: number }).requestId;

    // Check Outgoing (Guest B): strictly masked, zero leak of A's code/name/photo/city/age!
    const bListRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/match-requests',
      headers: { Authorization: `Bearer ${guestB.token}` },
    });
    expect(bListRes.statusCode).toBe(200);
    const bItem = (bListRes.json() as { items: ClientMatchRequestItem[] }).items.find(
      (x) => x.id === anonReqId
    )!;
    expect(bItem).toBeTruthy();
    expect(bItem.direction).toBe('outgoing');
    expect(bItem.isAnonymousOrigin).toBe(true);
    expect(bItem.identityUnlocked).toBe(false);
    expect(bItem.isAnonymousLocked).toBe(true);
    expect(bItem.sourceBoardPostId).toBe(anonPost.id);
    expect(bItem.sourceAnonymousAlias).toBe(expectedAlias);
    expect(bItem.toGuestCode).toBe('');
    expect(bItem.toDisplayTitle).toBe(`匿名嘉宾 · ${expectedAlias}`);
    expect(bItem.toGender).toBe('female');
    expect(bItem.toAge).toBeNull();
    expect(bItem.toCity).toBe('');
    expect(bItem.toCoverPhotoId).toBeNull();
    const bItemStr = JSON.stringify(bItem);
    expect(bItemStr).not.toContain(guestA.guestCode);
    expect(bItemStr).not.toContain(guestA.fullName);
    expect(bItemStr).not.toContain(guestA.showcasePhotoId!);
    expect(bItemStr).not.toContain(guestA.city);

    // Check Incoming (Guest A): sees ONLY the anonymous-origin incoming request (NOT the named one), strictly masked!
    const aListRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/match-requests',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect(aListRes.statusCode).toBe(200);
    const aItems = (aListRes.json() as { items: ClientMatchRequestItem[] }).items;
    expect(aItems.some((x) => x.id === namedReqId)).toBe(false);
    const aItem = aItems.find((x) => x.id === anonReqId)!;
    expect(aItem).toBeTruthy();
    expect(aItem.direction).toBe('incoming');
    expect(aItem.isAnonymousOrigin).toBe(true);
    expect(aItem.identityUnlocked).toBe(false);
    expect(aItem.isAnonymousLocked).toBe(true);
    expect(aItem.sourceBoardPostId).toBe(anonPost.id);
    expect(aItem.sourceAnonymousAlias).toBe(expectedAlias);
    expect(aItem.toGuestCode).toBe('');
    expect(aItem.toDisplayTitle).toBe('心动有缘人（红娘匿名核实中）');
    expect(aItem.toGender).toBe('male');
    expect(aItem.toAge).toBeNull();
    expect(aItem.toCity).toBe('');
    expect(aItem.toCoverPhotoId).toBeNull();
    const aItemStr = JSON.stringify(aItem);
    expect(aItemStr).not.toContain(guestB.guestCode);
    expect(aItemStr).not.toContain(guestB.fullName);
    expect(aItemStr).not.toContain(guestB.showcasePhotoId!);
    expect(aItemStr).not.toContain(guestB.city);

    // Check Named Post Request (Guest C outgoing): immediately unlocked with real target public info
    const cListRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/match-requests',
      headers: { Authorization: `Bearer ${guestC.token}` },
    });
    const cItem = (cListRes.json() as { items: ClientMatchRequestItem[] }).items.find(
      (x) => x.id === namedReqId
    )!;
    expect(cItem.isAnonymousOrigin).toBe(false);
    expect(cItem.identityUnlocked).toBe(true);
    expect(cItem.isAnonymousLocked).toBe(false);
    expect(cItem.toGuestCode).toBe(guestA.guestCode);
    expect(cItem.toCoverPhotoId).toBe(guestA.showcasePhotoId);

    // Staff view exposes anonymous origin metadata alongside real names
    const staffListRes = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/match-requests',
      headers: { Authorization: `Bearer ${mmToken}` },
    });
    expect(staffListRes.statusCode).toBe(200);
    const staffAnon = (staffListRes.json() as { items: StaffMatchRequestItem[] }).items.find(
      (x) => x.id === anonReqId
    )!;
    expect(staffAnon.isAnonymousOrigin).toBe(true);
    expect(staffAnon.identityUnlocked).toBe(false);
    expect(staffAnon.sourceBoardPostId).toBe(anonPost.id);
    expect(staffAnon.sourceAnonymousAlias).toBe(expectedAlias);
    expect(staffAnon.fromFullName).toBe(guestB.fullName);
    expect(staffAnon.toFullName).toBe(guestA.fullName);

    // Option A: transitioning through contacted -> evaluating WITHOUT unlockIdentity keeps BOTH sides locked!
    for (const st of ['contacted', 'evaluating'] as const) {
      const stepRes = await created.app.inject({
        method: 'PATCH',
        url: `/api/matchmaker/match-requests/${anonReqId}`,
        headers: { Authorization: `Bearer ${mmToken}` },
        payload: { status: st, matchmakerReply: `正在推进到 ${st}` },
      });
      expect(stepRes.statusCode).toBe(200);
      expect((stepRes.json() as { item: StaffMatchRequestItem }).item.identityUnlocked).toBe(false);
    }

    // Attempting unlockIdentity: true with status='closed' MUST fail with 400 CANNOT_UNLOCK_CLOSED!
    const badCloseUnlock = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${anonReqId}`,
      headers: { Authorization: `Bearer ${mmToken}` },
      payload: { status: 'closed', unlockIdentity: true },
    });
    expect(badCloseUnlock.statusCode).toBe(400);
    expect((badCloseUnlock.json() as { code: string }).code).toBe('CANNOT_UNLOCK_CLOSED');

    // Explicit matchmaker unlock on 'agreed' unlocks BOTH sides and appends unlock log!
    const unlockRes = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${anonReqId}`,
      headers: { Authorization: `Bearer ${mmToken}` },
      payload: {
        status: 'agreed',
        unlockIdentity: true,
        matchmakerReply: '双方已同意进一步了解',
      },
    });
    expect(unlockRes.statusCode).toBe(200);
    const unlockedStaff = (unlockRes.json() as { item: StaffMatchRequestItem }).item;
    expect(unlockedStaff.identityUnlocked).toBe(true);
    expect(
      unlockedStaff.progressLogs.some((l) =>
        l.note.includes('【红娘已确认进入牵线流程，已解锁双方公开档案】')
      )
    ).toBe(true);

    // Outgoing (Guest B) now sees Guest A's real public fields & showcase photo
    const bAfterRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/match-requests',
      headers: { Authorization: `Bearer ${guestB.token}` },
    });
    const bUnlocked = (bAfterRes.json() as { items: ClientMatchRequestItem[] }).items.find(
      (x) => x.id === anonReqId
    )!;
    expect(bUnlocked.isAnonymousLocked).toBe(false);
    expect(bUnlocked.identityUnlocked).toBe(true);
    expect(bUnlocked.toGuestCode).toBe(guestA.guestCode);
    expect(bUnlocked.toCity).toBe(guestA.city);
    expect(bUnlocked.toAge).not.toBeNull();
    expect(bUnlocked.toCoverPhotoId).toBe(guestA.showcasePhotoId);

    // Incoming (Guest A) now sees Guest B's real public fields & showcase photo
    const aAfterRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/match-requests',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    const aUnlocked = (aAfterRes.json() as { items: ClientMatchRequestItem[] }).items.find(
      (x) => x.id === anonReqId
    )!;
    expect(aUnlocked.direction).toBe('incoming');
    expect(aUnlocked.isAnonymousLocked).toBe(false);
    expect(aUnlocked.identityUnlocked).toBe(true);
    expect(aUnlocked.toGuestCode).toBe(guestB.guestCode);
    expect(aUnlocked.toCity).toBe(guestB.city);
    expect(aUnlocked.toAge).not.toBeNull();
    expect(aUnlocked.toCoverPhotoId).toBe(guestB.showcasePhotoId);
  });

  it('3. enforces all 9 admin-configurable VIP & free quotas dynamically without restart', async () => {
    // Reject out-of-range quota inputs
    const badRes = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { guestPreviewLimit: 0 },
    });
    expect(badRes.statusCode).toBe(400);

    // A) guestPreviewLimit: default 6 -> dynamic 2
    const sqDefault = await created.app.inject({ method: 'GET', url: '/api/client/square' });
    expect(sqDefault.statusCode).toBe(200);
    const sqDefaultBody = sqDefault.json() as { items: unknown[]; guestPreviewLimit: number; guestPreviewLimited: boolean };
    expect(sqDefaultBody.guestPreviewLimit).toBe(6);
    expect(sqDefaultBody.items).toHaveLength(6);
    expect(sqDefaultBody.guestPreviewLimited).toBe(true);

    await updateSettings({ guestPreviewLimit: 2 });
    const sqTwo = await created.app.inject({ method: 'GET', url: '/api/client/square' });
    const sqTwoBody = sqTwo.json() as { items: unknown[]; guestPreviewLimit: number };
    expect(sqTwoBody.guestPreviewLimit).toBe(2);
    expect(sqTwoBody.items).toHaveLength(2);

    // B) vipRequireForViewedMe decoupled from vipRequireForLikedMe
    // Guest B views Guest A & likes Guest A
    await created.app.inject({
      method: 'GET',
      url: `/api/client/square/${guestA.guestCode}`,
      headers: { Authorization: `Bearer ${guestB.token}` },
    });
    await created.app.inject({
      method: 'POST',
      url: `/api/client/likes/${guestA.guestCode}`,
      headers: { Authorization: `Bearer ${guestB.token}` },
    });

    await updateSettings({ vipRequireForLikedMe: true, vipRequireForViewedMe: false });
    const likesLockedRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/likes',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect((likesLockedRes.json() as ClientLikesResponse).likedMeLocked).toBe(true);

    const viewsUnlockedRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/views',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    const viewsUnlocked = viewsUnlockedRes.json() as ProfileViewsResponse;
    expect(viewsUnlocked.locked).toBe(false);
    expect(viewsUnlocked.viewers.some((v) => v.guest.guestCode === guestB.guestCode)).toBe(true);

    await updateSettings({ vipRequireForViewedMe: true });
    const viewsReLockedRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/views',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });
    expect((viewsReLockedRes.json() as ProfileViewsResponse).locked).toBe(true);

    // C) boardRequireVerifiedId: unverified user blocked when true, allowed when false
    const blockedUnv = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestUnverified.token}` },
      payload: { category: 'treehole', content: '未核验测试发帖内容。' },
    });
    expect(blockedUnv.statusCode).toBe(403);
    expect((blockedUnv.json() as { code: string }).code).toBe('BOARD_VERIFY_REQUIRED');

    await updateSettings({
      boardRequireVerifiedId: false,
      freeDailyBoardPostLimit: 1,
      vipDailyBoardPostLimit: 2,
      freeDailyBoardReplyLimit: 1,
      vipDailyBoardReplyLimit: 2,
      freePostReplyCapacity: 1,
      vipPostReplyCapacity: 3,
    });

    // Verify bootstrap exposes updated values
    const bootUpdated = (
      await created.app.inject({ method: 'GET', url: '/api/client/bootstrap' })
    ).json() as ClientBootstrapResponse;
    expect(bootUpdated.boardRequireVerifiedId).toBe(false);
    expect(bootUpdated.freeDailyBoardPostLimit).toBe(1);
    expect(bootUpdated.vipDailyBoardPostLimit).toBe(2);
    expect(bootUpdated.freeDailyBoardReplyLimit).toBe(1);
    expect(bootUpdated.vipDailyBoardReplyLimit).toBe(2);
    expect(bootUpdated.freePostReplyCapacity).toBe(1);
    expect(bootUpdated.vipPostReplyCapacity).toBe(3);

    // Unverified guest now succeeds on 1st post (limit=1) and hits 429 on 2nd!
    const unvPost1 = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestUnverified.token}` },
      payload: { category: 'treehole', content: '放开核验门槛后，未核验嘉宾成功发布了第一条留言！' },
    });
    expect(unvPost1.statusCode).toBe(201);
    const freePostId = (unvPost1.json() as { item: BoardPostItem }).item.id;

    const unvPost2 = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestUnverified.token}` },
      payload: { category: 'treehole', content: '尝试发送第二条留言应触发自定义上限 1 条！' },
    });
    expect(unvPost2.statusCode).toBe(429);
    expect((unvPost2.json() as { code: string }).code).toBe('DAILY_BOARD_LIMIT');

    // Board list & replies expose dynamic vipPostReplyCapacity=3 and free post replyLimit=1
    const boardRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestUnverified.token}` },
    });
    const boardBody = boardRes.json() as BoardListResponse;
    expect(boardBody.vipPostReplyCapacity).toBe(3);
    expect(boardBody.dailyPostLimit).toBe(1);
    expect(boardBody.dailyReplyLimit).toBe(1);
    expect(boardBody.boardEligibility?.canPost).toBe(true);
    const freePostInList = boardBody.items.find((p) => p.id === freePostId)!;
    expect(freePostInList.replyLimit).toBe(1);

    // D) freePostReplyCapacity=1 & vipDailyBoardReplyLimit=2 & freeDailyBoardReplyLimit=1
    // First reply on freePostId by guestB (VIP) succeeds (1/1)
    const rep1 = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${freePostId}/replies`,
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: { content: '欢迎加入缘分留言墙，祝顺利！' },
    });
    expect(rep1.statusCode).toBe(201);

    // Replies endpoint exposes dynamic vipPostReplyCapacity=3
    const repList = (
      await created.app.inject({
        method: 'GET',
        url: `/api/client/board/${freePostId}/replies`,
        headers: { Authorization: `Bearer ${guestB.token}` },
      })
    ).json() as BoardRepliesResponse;
    expect(repList.replyLimit).toBe(1);
    expect(repList.vipPostReplyCapacity).toBe(3);

    // 2nd reply to freePostId hits 403 BOARD_REPLY_LIMIT_REACHED mentioning dynamic vipPostReplyCapacity (3)
    const repCapHit = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${freePostId}/replies`,
      headers: { Authorization: `Bearer ${guestC.token}` },
      payload: { content: '第二条回复应当被单帖容量 1 条拦截' },
    });
    expect(repCapHit.statusCode).toBe(403);
    const repCapBody = repCapHit.json() as { code: string; error: string };
    expect(repCapBody.code).toBe('BOARD_REPLY_LIMIT_REACHED');
    expect(repCapBody.error).toContain('3');

    // Create a VIP post -> replyLimit should be 3; test freeDailyBoardReplyLimit=1 on guestUnverified
    const vipPost = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestC.token}` },
      payload: { category: 'topic', content: 'VIP 嘉宾发布的话题帖，单帖回复上限应为 3 条' },
    });
    expect(vipPost.statusCode).toBe(201);
    const vipPostItem = (vipPost.json() as { item: BoardPostItem }).item;
    expect(vipPostItem.replyLimit).toBe(3);

    const freeRep1 = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${vipPostItem.id}/replies`,
      headers: { Authorization: `Bearer ${guestUnverified.token}` },
      payload: { content: '普通用户今日第一条回复成功' },
    });
    expect(freeRep1.statusCode).toBe(201);

    const freeRep2 = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${vipPostItem.id}/replies`,
      headers: { Authorization: `Bearer ${guestUnverified.token}` },
      payload: { content: '普通用户今日第二条回复应被每日限额 1 拦截' },
    });
    expect(freeRep2.statusCode).toBe(429);
    expect((freeRep2.json() as { code: string }).code).toBe('DAILY_REPLY_LIMIT');

    // Setting freeDailyBoardPostLimit=0 disables posting for free tier with clear 403
    await updateSettings({ freeDailyBoardPostLimit: 0 });
    const zeroPostRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${extraPublicGuests[0].token}` },
      payload: { category: 'treehole', content: '额度设为 0 时应当清晰拦截' },
    });
    expect(zeroPostRes.statusCode).toBe(403);
    expect((zeroPostRes.json() as { code: string }).code).toBe('DAILY_BOARD_LIMIT');
  });

  it('4. optionally syncs updated 3-tier VIP quotas to active existing VIPs without shrinking below used or touching expired VIPs', async () => {
    // Prepare active vip_year (guestC has used some quota) & an expired vip_year (extraPublicGuests[1])
    const futureIso = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
    const pastIso = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    created.ctx.db
      .prepare(
        `UPDATE submissions
         SET member_tier = 'vip_year',
             member_expires_at = ?,
             member_quota_total = 12,
             member_quota_used = 7,
             member_meetup_total = 6,
             member_meetup_used = 2
         WHERE id = ?`
      )
      .run(futureIso, guestC.id);

    const expiredVipId = extraPublicGuests[1].id;
    created.ctx.db
      .prepare(
        `UPDATE submissions
         SET member_tier = 'vip_year',
             member_expires_at = ?,
             member_quota_total = 12,
             member_quota_used = 0,
             member_meetup_total = 6,
             member_meetup_used = 0
         WHERE id = ?`
      )
      .run(pastIso, expiredVipId);

    // 1) Update vipYearQuota=18, vipYearMeetup=10 WITHOUT syncActiveVipQuotas -> existing VIP stays at 12/6
    const noSyncRes = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { vipYearQuota: 18, vipYearMeetup: 10, syncActiveVipQuotas: false },
    });
    expect(noSyncRes.statusCode).toBe(200);
    const beforeRow = created.ctx.db
      .prepare(`SELECT member_quota_total, member_meetup_total FROM submissions WHERE id = ?`)
      .get(guestC.id) as { member_quota_total: number; member_meetup_total: number };
    expect(beforeRow.member_quota_total).toBe(12);
    expect(beforeRow.member_meetup_total).toBe(6);

    // 2) Update with syncActiveVipQuotas=true -> active VIP updates to 18/10, expired VIP untouched, ledger logged!
    const syncRes = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { vipYearQuota: 18, vipYearMeetup: 10, syncActiveVipQuotas: true },
    });
    expect(syncRes.statusCode).toBe(200);
    const syncBody = syncRes.json() as { syncedVipCount?: number };
    expect(syncBody.syncedVipCount).toBeGreaterThanOrEqual(1);

    const afterActive = created.ctx.db
      .prepare(`SELECT member_quota_total, member_quota_used, member_meetup_total, member_meetup_used, member_expires_at FROM submissions WHERE id = ?`)
      .get(guestC.id) as {
        member_quota_total: number;
        member_quota_used: number;
        member_meetup_total: number;
        member_meetup_used: number;
        member_expires_at: string;
      };
    expect(afterActive.member_quota_total).toBe(18);
    expect(afterActive.member_quota_used).toBe(7);
    expect(afterActive.member_meetup_total).toBe(10);
    expect(afterActive.member_meetup_used).toBe(2);
    expect(afterActive.member_expires_at).toBe(futureIso);

    const afterExpired = created.ctx.db
      .prepare(`SELECT member_quota_total, member_meetup_total FROM submissions WHERE id = ?`)
      .get(expiredVipId) as { member_quota_total: number; member_meetup_total: number };
    expect(afterExpired.member_quota_total).toBe(12);
    expect(afterExpired.member_meetup_total).toBe(6);

    // 3) Lowering vipYearQuota to 4 (< used 7) clamps at used=7 (never breaks quota invariant), and 0 unlocks unlimited
    const clampRes = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { vipYearQuota: 4, vipYearMeetup: 0, syncActiveVipQuotas: true },
    });
    expect(clampRes.statusCode).toBe(200);
    const afterClamp = created.ctx.db
      .prepare(`SELECT member_quota_total, member_meetup_total FROM submissions WHERE id = ?`)
      .get(guestC.id) as { member_quota_total: number; member_meetup_total: number };
    expect(afterClamp.member_quota_total).toBe(7);
    expect(afterClamp.member_meetup_total).toBe(0);

    const logCount = (
      created.ctx.db
        .prepare(`SELECT COUNT(*) AS cnt FROM membership_logs WHERE submission_id = ? AND action = 'adjust_quota'`)
        .get(guestC.id) as { cnt: number }
    ).cnt;
    expect(logCount).toBeGreaterThanOrEqual(2);
  });
});
