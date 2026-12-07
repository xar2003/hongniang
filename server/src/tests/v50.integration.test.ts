import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { FastifyRequest } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { initDatabase, runMigrations } from '../db/index.js';
import type {
  BoardListResponse,
  BoardPostItem,
  ClientSelfProfile,
  PublicGuestCard,
  PublicGuestShareCardResponse,
} from '../types.js';
import {
  extractClientIp,
  extractNearbyMatchToken,
  formatDisplayIpRegion,
  isPrivateOrLocalIp,
  resolveIpRegion,
} from '../utils/ipRegion.js';
import { computeIdCardCheckDigit } from '../utils/idcard.js';

describe('Hongniang V5.0 Idempotent Live SQLite Migration (V4.2 -> V5.0)', () => {
  it('adds last_ip, ip_region, board_posts, and board_likes without losing rows and stays idempotent', async () => {
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v42-to-v50-'));
    try {
      const dbPath = path.join(migDir, 'hongniang.db');
      const oldDb = new DatabaseSync(dbPath);
      oldDb.exec('PRAGMA foreign_keys = ON;');

      // Pre-V5.0 (V4.2) schema: submissions has V4.2 columns but NO last_ip / ip_region, and NO board_posts / board_likes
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
          user_agent TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      const now = new Date().toISOString();
      oldDb
        .prepare(
          `INSERT INTO users (username, password_hash, role, display_name, qr_code, form_config_json, created_at, updated_at)
           VALUES ('admin', 'x', 'admin', '管理员', 'ADMIN01', '{}', ?, ?)`
        )
        .run(now, now);
      oldDb
        .prepare(
          `INSERT INTO submissions (
             guest_code, owner_matchmaker_id, source_matchmaker_id, locked_until,
             full_name, gender, phone_enc, phone_masked, phone_hash, city, created_at, updated_at
           ) VALUES ('FC-V42001', 1, 1, ?, '林旧档', 'female', 'enc', '138****0001', 'h1', '杭州市', ?, ?)`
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
      const migratedDb = await initDatabase(cfg);
      // Run migrations a second time to verify strict idempotency
      runMigrations(migratedDb);

      const subCols = (
        migratedDb.prepare(`PRAGMA table_info(submissions)`).all() as Array<{ name: string }>
      ).map((c) => c.name);
      expect(subCols).toContain('last_ip');
      expect(subCols).toContain('ip_region');

      const tables = (
        migratedDb
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
          .all() as Array<{ name: string }>
      ).map((t) => t.name);
      expect(tables).toContain('board_posts');
      expect(tables).toContain('board_likes');

      const indexes = (
        migratedDb
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
          .all() as Array<{ name: string }>
      ).map((i) => i.name);
      expect(indexes).toContain('idx_board_posts_feed');
      expect(indexes).toContain('idx_board_posts_submission');
      expect(indexes).toContain('idx_board_likes_post');

      const preserved = migratedDb
        .prepare(`SELECT guest_code, full_name, last_ip, ip_region FROM submissions WHERE guest_code = 'FC-V42001'`)
        .get() as { guest_code: string; full_name: string; last_ip: string; ip_region: string };
      expect(preserved.full_name).toBe('林旧档');
      expect(preserved.last_ip).toBe('');
      expect(preserved.ip_region).toBe('');

      migratedDb.close();
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

describe('Hongniang V5.0 IP Region Resolver Unit Helpers', () => {
  it('extracts proxy IPs, strips ::ffff:, classifies private IPs, and formats MIIT regions', async () => {
    const reqXff = {
      headers: { 'x-forwarded-for': ' 203.0.113.10 , 10.0.0.1 ', 'x-real-ip': '198.51.100.1' },
      ip: '127.0.0.1',
    } as unknown as FastifyRequest;
    expect(extractClientIp(reqXff)).toBe('203.0.113.10');

    const reqReal = {
      headers: { 'x-real-ip': '::ffff:198.51.100.22' },
      ip: '127.0.0.1',
    } as unknown as FastifyRequest;
    expect(extractClientIp(reqReal)).toBe('198.51.100.22');

    const reqFallback = {
      headers: {},
      ip: '::ffff:127.0.0.1',
    } as unknown as FastifyRequest;
    expect(extractClientIp(reqFallback)).toBe('127.0.0.1');

    expect(isPrivateOrLocalIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrLocalIp('192.168.1.5')).toBe(true);
    expect(isPrivateOrLocalIp('10.20.30.40')).toBe(true);
    expect(isPrivateOrLocalIp('172.16.0.1')).toBe(true);
    expect(isPrivateOrLocalIp('::1')).toBe(true);
    expect(isPrivateOrLocalIp('203.0.113.10')).toBe(false);

    expect(await resolveIpRegion('127.0.0.1')).toBe('本地');
    expect(await resolveIpRegion('203.0.113.10', { skipRemote: true })).toBe('');

    expect(formatDisplayIpRegion('浙江·杭州', '南京市')).toBe('浙江·杭州');
    expect(formatDisplayIpRegion('本地', '杭州市')).toBe('杭州市');
    expect(formatDisplayIpRegion('', '北京市')).toBe('北京市');
    expect(formatDisplayIpRegion('本地', '')).toBe('本地');

    expect(extractNearbyMatchToken('浙江·杭州')).toBe('杭州');
    expect(extractNearbyMatchToken('常州市')).toBe('常州');
    expect(extractNearbyMatchToken('本地')).toBe('');
  });
});

describe('Hongniang V5.0 Full Integration (IP Region, Square Nearby & Fate Treehole Board)', () => {
  let tmpDir: string;
  let created: CreatedApp;
  let adminToken: string;
  let matchmakerToken: string;
  let matchmakerQr: string;

  let guestHangzhou: { id: number; guestCode: string; token: string; fullName: string };
  let guestNanjingVip: { id: number; guestCode: string; token: string; fullName: string };
  let guestBeijingFree: { id: number; guestCode: string; token: string; fullName: string };
  let guestPaired: { id: number; guestCode: string; token: string; fullName: string };

  async function registerGuest(opts: {
    fullName: string;
    gender: 'male' | 'female';
    phone: string;
    city: string;
    password: string;
    headers?: Record<string, string>;
  }): Promise<{ id: number; guestCode: string; token: string; fullName: string }> {
    const capRes = await created.app.inject({ method: 'GET', url: '/api/public/captcha' });
    const { captchaId } = capRes.json() as { captchaId: string };
    const captchaCode = created.ctx.captcha.getCodeForTest(captchaId)!;

    let seq = Number(opts.phone.slice(-3)) || 101;
    if (opts.gender === 'female' && seq % 2 === 1) seq += 1;
    if (opts.gender === 'male' && seq % 2 === 0) seq += 1;
    const base17 = `33010619950615${String(seq).padStart(3, '0')}`;
    const validIdCard = `${base17}${computeIdCardCheckDigit(base17)}`;

    const res = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${matchmakerQr}`,
      headers: opts.headers,
      payload: {
        captchaId,
        captchaCode,
        privacyAccepted: true,
        fullName: opts.fullName,
        gender: opts.gender,
        birthYear: 1995,
        phone: opts.phone,
        idCard: validIdCard,
        city: opts.city,
        education: '本科',
        occupation: '产品经理',
        clientPassword: opts.password,
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { submissionId: number; guestCode: string; clientToken: string };
    return {
      id: body.submissionId,
      guestCode: body.guestCode,
      token: body.clientToken,
      fullName: opts.fullName,
    };
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v50-test-'));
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

    const loginStaff = async (username: string, password: string): Promise<string> => {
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
    };

    // Login default admin
    adminToken = await loginStaff(config.initAdminUsername, config.initAdminPassword);

    // Create a matchmaker
    const mmRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_v50',
        password: 'Password123!',
        displayName: '红娘林老师',
        phone: '13900005000',
      },
    });
    expect(mmRes.statusCode).toBe(201);
    matchmakerQr = (mmRes.json() as { user: { qrCode: string } }).user.qrCode;

    matchmakerToken = await loginStaff('mm_v50', 'Password123!');

    // Register 4 test guests
    guestHangzhou = await registerGuest({
      fullName: '陈西湖',
      gender: 'female',
      phone: '13850000001',
      city: '杭州市',
      password: 'Password123!',
      headers: { 'x-forwarded-for': '203.0.113.55, 10.0.0.2' },
    });

    guestNanjingVip = await registerGuest({
      fullName: '周金陵',
      gender: 'male',
      phone: '13850000002',
      city: '南京市',
      password: 'Password123!',
      headers: { 'x-real-ip': '::ffff:198.51.100.77' },
    });

    guestBeijingFree = await registerGuest({
      fullName: '赵燕京',
      gender: 'male',
      phone: '13850000003',
      city: '北京市',
      password: 'Password123!',
    });

    guestPaired = await registerGuest({
      fullName: '孙已脱单',
      gender: 'female',
      phone: '13850000004',
      city: '杭州市',
      password: 'Password123!',
    });

    // Make Hangzhou, Nanjing, Beijing public visible; set realistic resolved ip_region on Hangzhou & Nanjing
    created.ctx.db
      .prepare(
        `UPDATE submissions SET guest_public_visible = 1, status = 'verified', ip_region = '浙江·杭州' WHERE id = ?`
      )
      .run(guestHangzhou.id);

    // Nanjing guest is Featured + Active VIP (so normally ranks #1 on recommend tab!)
    const futureExpiry = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
    created.ctx.db
      .prepare(
        `UPDATE submissions
         SET guest_public_visible = 1,
             status = 'verified',
             is_featured = 1,
             ip_region = '江苏·南京',
             member_tier = 'vip_quarter',
             member_expires_at = ?,
             member_quota_total = 3,
             member_quota_used = 0
         WHERE id = ?`
      )
      .run(futureExpiry, guestNanjingVip.id);

    created.ctx.db
      .prepare(
        `UPDATE submissions SET guest_public_visible = 1, status = 'verified' WHERE id = ?`
      )
      .run(guestBeijingFree.id);

    created.ctx.db
      .prepare(
        `UPDATE submissions SET status = 'verified', is_paired = 1, paired_at = ? WHERE id = ?`
      )
      .run(new Date().toISOString(), guestPaired.id);
  });

  afterAll(async () => {
    if (created?.app) {
      await created.app.close();
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it('1. records client IP on submit & login, exposes ipRegion cleanly, and never leaks raw IPs publicly', async () => {
    // Check submit IP recorded from X-Forwarded-For / X-Real-IP
    const hzRow = created.ctx.db
      .prepare(`SELECT submit_ip, last_ip, ip_region FROM submissions WHERE id = ?`)
      .get(guestHangzhou.id) as { submit_ip: string; last_ip: string; ip_region: string };
    expect(hzRow.submit_ip).toBe('203.0.113.55');
    expect(hzRow.last_ip).toBe('203.0.113.55');

    const njRow = created.ctx.db
      .prepare(`SELECT last_ip FROM submissions WHERE id = ?`)
      .get(guestNanjingVip.id) as { last_ip: string };
    expect(njRow.last_ip).toBe('198.51.100.77');

    // Login updates last_ip from X-Real-IP
    const capRes = await created.app.inject({ method: 'GET', url: '/api/client/captcha' });
    const { captchaId } = capRes.json() as { captchaId: string };
    const captchaCode = created.ctx.captcha.getCodeForTest(captchaId)!;

    const loginRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/auth/login',
      headers: { 'x-real-ip': '::ffff:198.51.100.99' },
      payload: {
        account: guestHangzhou.guestCode,
        password: 'Password123!',
        captchaId,
        captchaCode,
      },
    });
    expect(loginRes.statusCode).toBe(200);
    const loginBody = loginRes.json() as { token: string; profile: ClientSelfProfile };
    expect(loginBody.profile.ipRegion).toBe('浙江·杭州');
    expect(JSON.stringify(loginBody)).not.toContain('198.51.100.99');
    expect(JSON.stringify(loginBody)).not.toContain('last_ip');
    expect(JSON.stringify(loginBody)).not.toContain('lastIp');

    const updatedHz = created.ctx.db
      .prepare(`SELECT last_ip FROM submissions WHERE id = ?`)
      .get(guestHangzhou.id) as { last_ip: string };
    expect(updatedHz.last_ip).toBe('198.51.100.99');

    // Public card & square & /me expose ipRegion and NEVER leak raw IP fields
    const cardRes = await created.app.inject({
      method: 'GET',
      url: `/api/client/card/${guestHangzhou.guestCode}`,
    });
    expect(cardRes.statusCode).toBe(200);
    const cardBody = cardRes.json() as PublicGuestShareCardResponse;
    expect(cardBody.guest.ipRegion).toBe('浙江·杭州');
    expect(JSON.stringify(cardBody)).not.toContain('198.51.100.99');
    expect(JSON.stringify(cardBody)).not.toContain('203.0.113.55');

    // Beijing guest submitted from loopback ('本地') gracefully falls back to city ('北京市')
    const bjCardRes = await created.app.inject({
      method: 'GET',
      url: `/api/client/card/${guestBeijingFree.guestCode}`,
    });
    expect(bjCardRes.statusCode).toBe(200);
    expect((bjCardRes.json() as PublicGuestShareCardResponse).guest.ipRegion).toBe('北京市');
  });

  it('2. supports Square tab=nearby prioritizing same-region locals without returning an empty wall', async () => {
    // Register a second Hangzhou local guest so Hangzhou viewer sees a Hangzhou local on the wall
    const hzLocal2 = await registerGuest({
      fullName: '吴钱塘',
      gender: 'male',
      phone: '13850000005',
      city: '杭州市',
      password: 'Password123!',
    });
    created.ctx.db
      .prepare(
        `UPDATE submissions SET guest_public_visible = 1, status = 'verified', ip_region = '浙江·杭州' WHERE id = ?`
      )
      .run(hzLocal2.id);

    // Default recommend tab: Featured+VIP Nanjing guest appears FIRST
    const recRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/square',
      headers: { Authorization: `Bearer ${guestHangzhou.token}` },
    });
    expect(recRes.statusCode).toBe(200);
    const recItems = (recRes.json() as { items: PublicGuestCard[] }).items;
    expect(recItems[0].guestCode).toBe(guestNanjingVip.guestCode);

    // tab=nearby as Hangzhou viewer: Hangzhou local guest rises ABOVE featured+VIP Nanjing guest, and other cities remain in feed
    const nearbyRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?tab=nearby',
      headers: { Authorization: `Bearer ${guestHangzhou.token}` },
    });
    expect(nearbyRes.statusCode).toBe(200);
    const nearbyItems = (nearbyRes.json() as { items: PublicGuestCard[] }).items;
    expect(nearbyItems.length).toBeGreaterThanOrEqual(3);
    expect(nearbyItems[0].guestCode).toBe(hzLocal2.guestCode);
    expect(nearbyItems.some((c) => c.guestCode === guestNanjingVip.guestCode)).toBe(true);

    // tab=nearby with explicit ?city=北京 puts Beijing first without emptying non-Beijing guests
    const nearbyBjRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?tab=nearby&city=%E5%8C%97%E4%BA%AC',
      headers: { Authorization: `Bearer ${guestHangzhou.token}` },
    });
    expect(nearbyBjRes.statusCode).toBe(200);
    const nearbyBjItems = (nearbyBjRes.json() as { items: PublicGuestCard[] }).items;
    expect(nearbyBjItems[0].guestCode).toBe(guestBeijingFree.guestCode);
    expect(nearbyBjItems.length).toBeGreaterThanOrEqual(3);

    // Standard ?city=北京 (recommend tab) continues hard-filtering to Beijing only
    const filterBjRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?city=%E5%8C%97%E4%BA%AC',
      headers: { Authorization: `Bearer ${guestHangzhou.token}` },
    });
    expect(filterBjRes.statusCode).toBe(200);
    const filterBjItems = (filterBjRes.json() as { items: PublicGuestCard[] }).items;
    expect(filterBjItems).toHaveLength(1);
    expect(filterBjItems[0].guestCode).toBe(guestBeijingFree.guestCode);
  });

  it('3. blocks phone numbers, obfuscated phones, QQ, WeChat keywords, and URLs in board content', async () => {
    const blockedSamples = [
      '诚心交友，欢迎直接联系我13812345678详聊',
      '平时比较忙，手机 139-8765-4321 可以短信联系',
      '我的号码是 123456789 欢迎一起聊聊天',
      '想找同城靠谱的另一半，方便加个vx聊聊吗',
      '真诚找对象，喜欢户外运动，可以加个好友认识一下',
      '这里不常看消息，可以加我扣扣联系呀',
      '个人介绍放在 https://example.com 欢迎来看',
      '我的相册主页在 www.test-site.cn 欢迎了解',
    ];

    for (const content of blockedSamples) {
      const res = await created.app.inject({
        method: 'POST',
        url: '/api/client/board',
        headers: { Authorization: `Bearer ${guestHangzhou.token}` },
        payload: { category: 'treehole', content, isAnonymous: true },
      });
      expect(res.statusCode).toBe(400);
      expect((res.json() as { code: string }).code).toBe('CONTACT_INFO_BLOCKED');
    }

    // Length checks
    const shortRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestHangzhou.token}` },
      payload: { category: 'treehole', content: '太短啦', isAnonymous: true },
    });
    expect(shortRes.statusCode).toBe(400);
    expect((shortRes.json() as { code: string }).code).toBe('INVALID_CONTENT');
  });

  it('4. supports anonymous/named posts with strict anonymity, likes, 5/day limit, and author-only delete', async () => {
    // Clean post containing a calendar date (must NOT false-positive on 2026-12-06)
    const anonRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestHangzhou.token}` },
      payload: {
        category: 'treehole',
        content: '期待2026-12-06能遇到一位喜欢散步和看展的同频伴侣，真诚相处慢慢了解。',
        isAnonymous: true,
      },
    });
    expect(anonRes.statusCode).toBe(201);
    const anonBody = anonRes.json() as {
      ok: boolean;
      item: BoardPostItem;
      remainingPostsToday: number;
    };
    expect(anonBody.ok).toBe(true);
    expect(anonBody.remainingPostsToday).toBe(4);
    expect(anonBody.item.isAnonymous).toBe(true);
    expect(anonBody.item.authorLabel).toMatch(/#\d{3}$/);
    expect(anonBody.item.authorGuestCode).toBeNull();
    expect(anonBody.item.isMine).toBe(true);
    expect(anonBody.item.canMatchApply).toBe(false);
    expect(anonBody.item.ipRegion).toBe('浙江·杭州');
    expect('authorFullName' in anonBody.item).toBe(false);
    expect('authorRealGuestCode' in anonBody.item).toBe(false);
    expect('submissionId' in anonBody.item).toBe(false);

    const anonPostId = anonBody.item.id;

    // Public GET as unauthenticated and as another viewer must NEVER leak author fullName / guestCode / submissionId
    const pubRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestBeijingFree.token}` },
    });
    expect(pubRes.statusCode).toBe(200);
    const pubJson = pubRes.json() as BoardListResponse;
    expect(pubJson.remainingPostsToday).toBe(5);
    const foundAnon = pubJson.items.find((p) => p.id === anonPostId)!;
    expect(foundAnon).toBeDefined();
    expect(foundAnon.isMine).toBe(false);
    expect(foundAnon.canMatchApply).toBe(true);
    expect(foundAnon.authorGuestCode).toBeNull();
    expect(JSON.stringify(foundAnon)).not.toContain(guestHangzhou.fullName);
    expect(JSON.stringify(foundAnon)).not.toContain(guestHangzhou.guestCode);
    expect('submissionId' in foundAnon).toBe(false);

    // Non-anonymous confession post displays public title & guestCode
    const namedRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestHangzhou.token}` },
      payload: {
        category: 'confession',
        content: '在广场看到一位很欣赏的嘉宾，希望有机会通过红娘老师互相了解一下。',
        isAnonymous: false,
        targetGuestCode: guestNanjingVip.guestCode,
      },
    });
    expect(namedRes.statusCode).toBe(201);
    const namedItem = (namedRes.json() as { item: BoardPostItem }).item;
    expect(namedItem.isAnonymous).toBe(false);
    expect(namedItem.authorGuestCode).toBe(guestHangzhou.guestCode);
    expect(namedItem.targetGuestCode).toBe(guestNanjingVip.guestCode);

    // Empathy like toggle
    const likeOn = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${anonPostId}/like`,
      headers: { Authorization: `Bearer ${guestBeijingFree.token}` },
    });
    expect(likeOn.statusCode).toBe(200);
    expect(likeOn.json()).toEqual({ ok: true, liked: true, likeCount: 1 });

    const likeOff = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${anonPostId}/like`,
      headers: { Authorization: `Bearer ${guestBeijingFree.token}` },
    });
    expect(likeOff.statusCode).toBe(200);
    expect(likeOff.json()).toEqual({ ok: true, liked: false, likeCount: 0 });

    // Other user cannot delete Hangzhou's post (403)
    const forbidDel = await created.app.inject({
      method: 'DELETE',
      url: `/api/client/board/${namedItem.id}`,
      headers: { Authorization: `Bearer ${guestBeijingFree.token}` },
    });
    expect(forbidDel.statusCode).toBe(403);

    // Author deletes own named post -> soft-deleted
    const ownDel = await created.app.inject({
      method: 'DELETE',
      url: `/api/client/board/${namedItem.id}`,
      headers: { Authorization: `Bearer ${guestHangzhou.token}` },
    });
    expect(ownDel.statusCode).toBe(200);
    expect(ownDel.json()).toEqual({ ok: true });

    // Reach 5/day limit (currently 1 non-deleted post today; create 4 more, then 6th fails with 429)
    for (let i = 0; i < 4; i++) {
      const okPost = await created.app.inject({
        method: 'POST',
        url: '/api/client/board',
        headers: { Authorization: `Bearer ${guestHangzhou.token}` },
        payload: {
          category: 'qa',
          content: `第${i + 2}条真诚提问：大家觉得第一次线下见面选咖啡馆还是书店更放松？`,
          isAnonymous: true,
        },
      });
      expect(okPost.statusCode).toBe(201);
    }

    const limitHit = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestHangzhou.token}` },
      payload: {
        category: 'treehole',
        content: '这是今天第六条超出每日配额限制的留言，应该被优雅拦截。',
        isAnonymous: true,
      },
    });
    expect(limitHit.statusCode).toBe(429);
    expect((limitHit.json() as { code: string }).code).toBe('DAILY_BOARD_LIMIT');
  });

  it('5. enforces V4.2 VIP paywall and strict anonymity on anonymous-to-matchmaker private bridge', async () => {
    // Grab Hangzhou's published anonymous post
    const listRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/board?category=treehole',
    });
    const anonPost = (listRes.json() as BoardListResponse).items[0];
    expect(anonPost).toBeDefined();

    // Self match-request rejected (400 CANNOT_MATCH_SELF)
    const selfReq = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${anonPost.id}/match-request`,
      headers: { Authorization: `Bearer ${guestHangzhou.token}` },
      payload: { note: '测试自己' },
    });
    expect(selfReq.statusCode).toBe(400);
    expect((selfReq.json() as { code: string }).code).toBe('CANNOT_MATCH_SELF');

    // Non-VIP user (Beijing Free) blocked by V4.2 VIP paywall (403 VIP_REQUIRED)
    const freeReq = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${anonPost.id}/match-request`,
      headers: { Authorization: `Bearer ${guestBeijingFree.token}` },
      payload: { note: '很认同您的三观，希望红娘帮我牵线' },
    });
    expect(freeReq.statusCode).toBe(403);
    expect((freeReq.json() as { code: string }).code).toBe('VIP_REQUIRED');

    // Active VIP (Nanjing VIP) succeeds (201) WITHOUT leaking anonymous author identity or guestCode
    const vipReq = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${anonPost.id}/match-request`,
      headers: { Authorization: `Bearer ${guestNanjingVip.token}` },
      payload: { note: '看到您的树洞很有共鸣，请红娘老师私密引荐' },
    });
    expect(vipReq.statusCode).toBe(201);
    const vipBody = vipReq.json() as { ok: boolean; requestId: number; message: string };
    expect(vipBody.ok).toBe(true);
    expect(vipBody.requestId).toBeGreaterThan(0);
    expect(vipBody.message).toContain('私密牵线申请');
    expect(JSON.stringify(vipBody)).not.toContain(guestHangzhou.fullName);
    expect(JSON.stringify(vipBody)).not.toContain(guestHangzhou.guestCode);
    expect('toGuestCode' in vipBody).toBe(false);

    // Verify match_requests DB row targets Hangzhou's submission with tagged note
    const mrRow = created.ctx.db
      .prepare(`SELECT from_submission_id, to_submission_id, note, status FROM match_requests WHERE id = ?`)
      .get(vipBody.requestId) as {
      from_submission_id: number;
      to_submission_id: number;
      note: string;
      status: string;
    };
    expect(mrRow.from_submission_id).toBe(guestNanjingVip.id);
    expect(mrRow.to_submission_id).toBe(guestHangzhou.id);
    expect(mrRow.note).toBe('[留言墙私密牵线] 看到您的树洞很有共鸣，请红娘老师私密引荐');
    expect(mrRow.status).toBe('pending');

    // 24h duplicate guard
    const dupReq = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${anonPost.id}/match-request`,
      headers: { Authorization: `Bearer ${guestNanjingVip.token}` },
      payload: { note: '再次提交' },
    });
    expect(dupReq.statusCode).toBe(409);
    expect((dupReq.json() as { code: string }).code).toBe('DUPLICATE_MATCH_REQUEST');

    // Paired author's post cannot receive private match requests (400 TARGET_UNAVAILABLE)
    const pairedPostRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestPaired.token}` },
      payload: {
        category: 'treehole',
        content: '感谢平台红娘牵线，我已经顺利脱单啦，祝大家早日遇到幸福！',
        isAnonymous: true,
      },
    });
    expect(pairedPostRes.statusCode).toBe(201);
    const pairedPostId = (pairedPostRes.json() as { item: BoardPostItem }).item.id;

    const pairedReq = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${pairedPostId}/match-request`,
      headers: { Authorization: `Bearer ${guestNanjingVip.token}` },
      payload: { note: '尝试申请已脱单作者' },
    });
    expect(pairedReq.statusCode).toBe(400);
    expect((pairedReq.json() as { code: string }).code).toBe('TARGET_UNAVAILABLE');
  });

  it('6. supports admin official pinned posts, real author audit visibility, and moderation (hide/pin/delete)', async () => {
    // Matchmaker cannot access admin board moderation
    const mmForbid = await created.app.inject({
      method: 'GET',
      url: '/api/admin/board',
      headers: { Authorization: `Bearer ${matchmakerToken}` },
    });
    expect(mmForbid.statusCode).toBe(403);

    // Admin creates official pinned topic (allowed to include official contact/wechat info)
    const officialRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/board',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        category: 'topic',
        aliasName: '非诚勿扰红娘官方',
        content: '【本周官方话题】你最看重伴侣的哪三个特质？活动咨询可联系红娘微信 official_mm88。',
        isPinned: true,
      },
    });
    expect(officialRes.statusCode).toBe(201);
    const officialItem = (officialRes.json() as { item: BoardPostItem }).item;
    expect(officialItem.authorGender).toBe('official');
    expect(officialItem.isPinned).toBe(true);
    expect(officialItem.canMatchApply).toBe(false);
    expect(officialItem.submissionId).toBeNull();

    // Official post rejects private match requests (400 TARGET_UNAVAILABLE)
    const officialMatchReq = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${officialItem.id}/match-request`,
      headers: { Authorization: `Bearer ${guestNanjingVip.token}` },
      payload: {},
    });
    expect(officialMatchReq.statusCode).toBe(400);
    expect((officialMatchReq.json() as { code: string }).code).toBe('TARGET_UNAVAILABLE');

    // Public feed places pinned official topic FIRST
    const pubFeed = await created.app.inject({ method: 'GET', url: '/api/client/board' });
    const pubItems = (pubFeed.json() as BoardListResponse).items;
    expect(pubItems[0].id).toBe(officialItem.id);

    // Admin GET reveals real author fullName, guestCode, and submissionId even on anonymous posts
    const adminList = await created.app.inject({
      method: 'GET',
      url: '/api/admin/board',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminList.statusCode).toBe(200);
    const adminItems = (adminList.json() as BoardListResponse).items;
    const hzAnonInAdmin = adminItems.find(
      (p) => p.isAnonymous && p.submissionId === guestHangzhou.id
    )!;
    expect(hzAnonInAdmin).toBeDefined();
    expect(hzAnonInAdmin.authorFullName).toBe(guestHangzhou.fullName);
    expect(hzAnonInAdmin.authorRealGuestCode).toBe(guestHangzhou.guestCode);

    // Admin hides the anonymous post -> vanishes from public feed, visible under status=hidden
    const hideRes = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/board/${hzAnonInAdmin.id}`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { status: 'hidden' },
    });
    expect(hideRes.statusCode).toBe(200);
    expect((hideRes.json() as { item: BoardPostItem }).item.status).toBe('hidden');

    const pubAfterHide = await created.app.inject({ method: 'GET', url: '/api/client/board' });
    expect(
      (pubAfterHide.json() as BoardListResponse).items.some((p) => p.id === hzAnonInAdmin.id)
    ).toBe(false);

    const hiddenList = await created.app.inject({
      method: 'GET',
      url: '/api/admin/board?status=hidden',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(
      (hiddenList.json() as BoardListResponse).items.some((p) => p.id === hzAnonInAdmin.id)
    ).toBe(true);

    // Admin unpins official post and soft-deletes it
    const unpinRes = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/board/${officialItem.id}`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { isPinned: false },
    });
    expect(unpinRes.statusCode).toBe(200);
    expect((unpinRes.json() as { item: BoardPostItem }).item.isPinned).toBe(false);

    const delRes = await created.app.inject({
      method: 'DELETE',
      url: `/api/admin/board/${officialItem.id}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(delRes.statusCode).toBe(200);

    const pubAfterDel = await created.app.inject({ method: 'GET', url: '/api/client/board' });
    expect(
      (pubAfterDel.json() as BoardListResponse).items.some((p) => p.id === officialItem.id)
    ).toBe(false);
  });
});
