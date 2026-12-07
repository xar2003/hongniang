import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import type {
  PublicGuestCard,
  SubmissionItem,
  SubmissionMembershipResponse,
} from '../types.js';

describe('Hongniang V4.1 Quick-Create Guest & Client Square Search/VIP Filter', () => {
  let tmpDir: string;
  let created: CreatedApp;

  let adminToken = '';
  let mmAId = 0;
  let mmAToken = '';
  let mmBId = 0;
  let mmBToken = '';

  const solveCaptcha = async (
    endpoint: '/api/auth/captcha' | '/api/client/captcha'
  ): Promise<{ captchaId: string; captchaCode: string }> => {
    const res = await created.app.inject({ method: 'GET', url: endpoint });
    expect(res.statusCode).toBe(200);
    const { captchaId } = res.json() as { captchaId: string };
    const code = created.ctx.captcha.getCodeForTest(captchaId);
    expect(code).toBeTruthy();
    return { captchaId, captchaCode: code! };
  };

  const loginStaff = async (username: string, password: string): Promise<string> => {
    const cap = await solveCaptcha('/api/auth/captcha');
    const res = await created.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username, password, ...cap },
    });
    expect(res.statusCode).toBe(200);
    return (res.json() as { token: string }).token;
  };

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v41-int-'));
    const config = createConfig({
      nodeEnv: 'test',
      dataDir: tmpDir,
      dbPath: path.join(tmpDir, 'data', 'hongniang.db'),
      uploadsDir: path.join(tmpDir, 'uploads'),
      jwtSecret: 'test-jwt-secret-v41',
      dataEncryptionKey: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      dataHashPepper: 'test-pepper-v41',
      initAdminUsername: 'admin',
      initAdminPassword: 'AdminPassword123!',
      bcryptRounds: 4,
    });
    created = await createApp(config);
    await created.app.ready();

    adminToken = await loginStaff('admin', 'AdminPassword123!');

    const mmARes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { username: 'mm_v41_a', displayName: '红娘一', password: 'Password123!' },
    });
    expect(mmARes.statusCode).toBe(201);
    mmAId = (mmARes.json() as { user: { id: number } }).user.id;
    mmAToken = await loginStaff('mm_v41_a', 'Password123!');

    const mmBRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { username: 'mm_v41_b', displayName: '红娘二', password: 'Password123!' },
    });
    expect(mmBRes.statusCode).toBe(201);
    mmBId = (mmBRes.json() as { user: { id: number } }).user.id;
    mmBToken = await loginStaff('mm_v41_b', 'Password123!');
  });

  afterAll(async () => {
    await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('quick-creates verified guest with encrypted PII, FC-XXXXXX, optional initial VIP + logs, and enforces 90-day collision lock across matchmakers', async () => {
    // 1. Matchmaker A quick-creates a walk-in guest with valid ID card, client password, and initial VIP
    const createRes = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/submissions/quick-create',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        fullName: '顾清欢',
        gender: 'female',
        phone: '13855550001',
        wechat: 'wx_guqinghuan',
        idCard: '110105199506150027', // valid GB 11643-1999 check digit: 7
        heightCm: 166,
        weightKg: 50,
        education: '硕士',
        occupation: '建筑设计师',
        city: '杭州市',
        housingStatus: '已购房无贷',
        carStatus: '已购车',
        partnerExpectation: '希望对方真诚稳重',
        matchmakerNote: '门店面谈核实原件',
        clientPassword: 'GuestPass123!',
        initialMemberTier: 'vip_year',
        initialMemberDays: 365,
        initialMemberQuota: 8,
        initialMemberAmountYuan: 2999,
        initialMemberNote: '门店签约年度VIP',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const body = createRes.json() as {
      ok: true;
      isCollision: boolean;
      collisionMessage: string;
      submission: SubmissionItem;
    };
    expect(body.ok).toBe(true);
    expect(body.isCollision).toBe(false);
    expect(body.collisionMessage).toBe('');
    expect(body.submission.status).toBe('verified');
    expect(body.submission.guestCode).toMatch(/^FC-[A-Z0-9]{6,8}$/);
    expect(body.submission.ownerMatchmakerId).toBe(mmAId);
    expect(body.submission.phoneMasked).toBe('138****0001');
    expect(body.submission.idCardVerifiedFormat).toBe(true);
    expect(body.submission.birthYear).toBe(1995);
    expect(body.submission.birthDate).toBe('1995-06-15');
    expect(body.submission.memberTier).toBe('vip_year');
    expect(body.submission.memberStatus).toBe('active');
    expect(body.submission.memberQuotaTotal).toBe(8);
    expect(body.submission.memberQuotaUsed).toBe(0);
    expect(body.submission.memberNote).toBe('门店签约年度VIP');

    // Verify PII encrypted & decryptable via reveal
    const revealRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${body.submission.id}/reveal`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(revealRes.statusCode).toBe(200);
    expect((revealRes.json() as { phone: string; idCard: string }).phone).toBe('13855550001');
    expect((revealRes.json() as { idCard: string }).idCard).toBe('110105199506150027');

    // Verify membership_logs recorded initial VIP activation
    const memRes = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${body.submission.id}/membership`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(memRes.statusCode).toBe(200);
    const mem = memRes.json() as SubmissionMembershipResponse;
    expect(mem.logs.length).toBe(1);
    expect(mem.logs[0].action).toBe('activate');
    expect(mem.logs[0].nextTier).toBe('vip_year');
    expect(mem.logs[0].deltaDays).toBe(365);
    expect(mem.logs[0].deltaQuota).toBe(8);
    expect(mem.logs[0].amountYuan).toBe(2999);

    // Verify client can log in using clientPassword immediately
    const clientCap = await solveCaptcha('/api/client/captcha');
    const clientLoginRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/auth/login',
      payload: {
        account: body.submission.guestCode,
        password: 'GuestPass123!',
        ...clientCap,
      },
    });
    expect(clientLoginRes.statusCode).toBe(200);

    // 2. Matchmaker B tries to quick-create the SAME phone within 90 days -> collision locked to Matchmaker A!
    const colRes = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/submissions/quick-create',
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: {
        fullName: '顾清欢重复',
        gender: 'female',
        phone: '13855550001',
        initialMemberTier: 'vip_quarter',
        initialMemberAmountYuan: 888,
      },
    });
    expect(colRes.statusCode).toBe(201);
    const colBody = colRes.json() as {
      ok: true;
      isCollision: boolean;
      collisionMessage: string;
      submission: SubmissionItem;
    };
    expect(colBody.isCollision).toBe(true);
    expect(colBody.collisionMessage).toContain('保护期');
    expect(colBody.collisionMessage).toContain('红娘一');
    expect(colBody.submission.ownerMatchmakerId).toBe(mmAId);
    expect(colBody.submission.sourceMatchmakerId).toBe(mmBId);
    // Matchmaker B cannot activate VIP on a collided record belonging to Matchmaker A
    expect(colBody.submission.memberTier).toBe('free');

    // Matchmaker B cannot access the collided submission
    const forbiddenGet = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${colBody.submission.id}`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(forbiddenGet.statusCode).toBe(403);

    // 3. Admin quick-create can assign ownerMatchmakerId directly
    const adminCreate = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/quick-create',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        fullName: '沈砚书',
        gender: 'male',
        phone: '13855550002',
        birthYear: 1992,
        ownerMatchmakerId: mmBId,
      },
    });
    expect(adminCreate.statusCode).toBe(201);
    const adminSub = (adminCreate.json() as { submission: SubmissionItem }).submission;
    expect(adminSub.ownerMatchmakerId).toBe(mmBId);
    expect(adminSub.status).toBe('verified');
  });

  it('supports safe non-PII keyword search (zero full_name/phone/wechat leakage) and vipOnly filter on Client Square', async () => {
    // Create viewer + 3 public female candidates (active VIP, expired VIP, free)
    const viewerCreate = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/quick-create',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        fullName: '观察男嘉宾',
        gender: 'male',
        phone: '13966660000',
        clientPassword: 'ViewerPass123!',
      },
    });
    expect(viewerCreate.statusCode).toBe(201);
    const viewerCode = (viewerCreate.json() as { submission: SubmissionItem }).submission.guestCode;
    const cap = await solveCaptcha('/api/client/captcha');
    const loginRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/auth/login',
      payload: { account: viewerCode, password: 'ViewerPass123!', ...cap },
    });
    expect(loginRes.statusCode).toBe(200);
    const viewerToken = (loginRes.json() as { token: string }).token;

    const activeVipRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/quick-create',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        fullName: '绝对机密真名甲',
        gender: 'female',
        phone: '13966661111',
        wechat: 'secret_wx_alpha_999',
        education: '博士及以上',
        occupation: '量子算法研究员',
        city: '苏州市',
        partnerExpectation: '喜欢户外徒步与古典音乐',
        initialMemberTier: 'vip_exclusive',
        initialMemberDays: 180,
      },
    });
    const activeVipSub = (activeVipRes.json() as { submission: SubmissionItem }).submission;

    const expiredVipRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/quick-create',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        fullName: '过期女嘉宾乙',
        gender: 'female',
        phone: '13966662222',
        education: '硕士',
        occupation: '金融分析师',
        city: '苏州市',
      },
    });
    const expiredVipSub = (expiredVipRes.json() as { submission: SubmissionItem }).submission;
    await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${expiredVipSub.id}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'activate',
        tier: 'vip_quarter',
        expiresAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      },
    });

    const freeRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/quick-create',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        fullName: '普通女嘉宾丙',
        gender: 'female',
        phone: '13966663333',
        education: '本科',
        occupation: '咖啡师',
        city: '成都市',
      },
    });
    const freeSub = (freeRes.json() as { submission: SubmissionItem }).submission;

    // Publish all 3 + enrich activeVipSub tags & soul bio
    await created.app.inject({
      method: 'PUT',
      url: `/api/admin/submissions/${activeVipSub.id}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        guestPublicVisible: true,
        guestTags: ['猫奴星人', '慢生活'],
        soulProfile: { bio: '热爱手冲咖啡与星象摄影' },
      },
    });
    for (const sid of [expiredVipSub.id, freeSub.id]) {
      await created.app.inject({
        method: 'PUT',
        url: `/api/admin/submissions/${sid}/profile`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { guestPublicVisible: true },
      });
    }

    const searchSquare = async (qs: string): Promise<PublicGuestCard[]> => {
      const res = await created.app.inject({
        method: 'GET',
        url: `/api/client/square?${qs}`,
        headers: { authorization: `Bearer ${viewerToken}` },
      });
      expect(res.statusCode).toBe(200);
      return (res.json() as { items: PublicGuestCard[] }).items;
    };

    // 1. Safe keyword matches city / occupation / education / tags / soul bio
    expect((await searchSquare('keyword=' + encodeURIComponent('量子算法'))).map((c) => c.guestCode)).toEqual([
      activeVipSub.guestCode,
    ]);
    expect((await searchSquare('keyword=' + encodeURIComponent('博士及以上'))).map((c) => c.guestCode)).toEqual([
      activeVipSub.guestCode,
    ]);
    expect((await searchSquare('keyword=' + encodeURIComponent('猫奴星人'))).map((c) => c.guestCode)).toEqual([
      activeVipSub.guestCode,
    ]);
    expect((await searchSquare('keyword=' + encodeURIComponent('星象摄影'))).map((c) => c.guestCode)).toEqual([
      activeVipSub.guestCode,
    ]);
    expect((await searchSquare('keyword=' + encodeURIComponent('成都市'))).map((c) => c.guestCode)).toEqual([
      freeSub.guestCode,
    ]);

    // 2. STRICT PII PROTECTION: NEVER match full_name, phone, or wechat!
    expect(await searchSquare('keyword=' + encodeURIComponent('绝对机密真名甲'))).toHaveLength(0);
    expect(await searchSquare('keyword=13966661111')).toHaveLength(0);
    expect(await searchSquare('keyword=66661111')).toHaveLength(0);
    expect(await searchSquare('keyword=secret_wx_alpha_999')).toHaveLength(0);

    // 3. vipOnly=true returns ONLY active non-expired VIPs (excludes expired VIP & free)
    const vipOnlyCards = await searchSquare('vipOnly=true');
    const vipCodes = vipOnlyCards.map((c) => c.guestCode);
    expect(vipCodes).toContain(activeVipSub.guestCode);
    expect(vipCodes).not.toContain(expiredVipSub.guestCode);
    expect(vipCodes).not.toContain(freeSub.guestCode);
    expect(vipOnlyCards.every((c) => c.isVip === true)).toBe(true);

    // 4. Combined vipOnly=true + keyword='苏州市' excludes expiredVipSub (also in 苏州市!)
    const combinedCards = await searchSquare('vipOnly=true&keyword=' + encodeURIComponent('苏州市'));
    expect(combinedCards.map((c) => c.guestCode)).toEqual([activeVipSub.guestCode]);
  });
});
