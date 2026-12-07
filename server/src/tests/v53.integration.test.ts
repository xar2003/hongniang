import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { runMigrations } from '../db/migrations.js';
import type {
  AttributionFingerprintItem,
  AttributionFingerprintsResponse,
  BoardPostItem,
  SystemSettings,
} from '../types.js';
import { computeIdCardCheckDigit } from '../utils/idcard.js';
import {
  resetRiskInterceptCounterForTest,
  resetWechatCopyCooldownForTest,
} from '../utils/webhookOps.js';
import { buildOpsWebhookBody } from '../utils/webhookOpsFormatters.js';

function makeValidIdCard(seq: number, gender: 'male' | 'female'): string {
  let code = 100 + (seq % 800);
  if (gender === 'female' && code % 2 === 1) code += 1;
  if (gender === 'male' && code % 2 === 0) code += 1;
  const base17 = `33010619940919${String(code).padStart(3, '0')}`;
  return `${base17}${computeIdCardCheckDigit(base17)}`;
}

async function waitFor<T>(
  predicate: () => T | undefined | false,
  timeoutMs = 2000
): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = predicate();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for async webhook delivery');
}

describe('Hongniang V5.3 Ops Webhook Formatter Unit Tests (All 4 Providers)', () => {
  it('formats OpsWebhookCard cleanly across wecom, dingtalk, feishu, and custom JSON', () => {
    const card = {
      event: 'client.wechat_copy',
      title: '【高意向复制红娘微信】',
      orgName: '非诚勿扰婚恋',
      fields: [
        { label: '高意向场景', value: '开通 / 了解 VIP 会员', emphasis: 'warning' as const },
        { label: '客户身份', value: '林清雅（FC-100001）', emphasis: 'bold' as const },
        { label: '对接红娘', value: '红娘林梅（红娘编号 #2 / MM02）', emphasis: 'info' as const },
      ],
      callout: '请第一时间承接！',
      actionLabel: '前往后台',
      actionUrl: 'https://example.com/admin',
      createdAt: '2026-12-07T01:00:00.000Z',
      meta: { purpose: 'vip_upgrade' },
    };

    const wecom = buildOpsWebhookBody('wecom', card) as {
      msgtype: string;
      markdown: { content: string };
    };
    expect(wecom.msgtype).toBe('markdown');
    expect(wecom.markdown.content).toContain('红娘编号 #2 / MM02');
    expect(wecom.markdown.content).toContain('开通 / 了解 VIP 会员');

    const dingtalk = buildOpsWebhookBody('dingtalk', card) as {
      msgtype: string;
      markdown: { title: string; text: string };
    };
    expect(dingtalk.msgtype).toBe('markdown');
    expect(dingtalk.markdown.text).toContain('林清雅');

    const feishu = buildOpsWebhookBody('feishu', card) as {
      msg_type: string;
      content: { text: string };
    };
    expect(feishu.msg_type).toBe('text');
    expect(feishu.content.text).toContain('非诚勿扰婚恋');

    const custom = buildOpsWebhookBody('custom', card) as {
      event: string;
      data: { purpose: string; fields: Array<{ label: string; value: string }> };
    };
    expect(custom.event).toBe('client.wechat_copy');
    expect(custom.data.purpose).toBe('vip_upgrade');
    expect(custom.data.fields.some((f) => f.value.includes('#2 / MM02'))).toBe(true);
  });
});

describe('Hongniang V5.3 Enterprise Ops Webhook Suite Integration Tests', () => {
  let tmpDir: string;
  let created: CreatedApp;
  let collectorServer: http.Server;
  let collectorUrl: string;
  const receivedHooks: Array<Record<string, unknown>> = [];

  let adminToken: string;
  let mmToken: string;
  let mmId: number;
  let mmQr: string;

  interface Guest {
    id: number;
    guestCode: string;
    token: string;
    fullName: string;
  }

  let guestA: Guest;
  let guestB: Guest;
  let guestPurgeTarget: Guest;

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
    vip?: boolean;
  }): Promise<Guest> {
    const capRes = await created.app.inject({ method: 'GET', url: '/api/public/captcha' });
    const { captchaId } = capRes.json() as { captchaId: string };
    const captchaCode = created.ctx.captcha.getCodeForTest(captchaId)!;

    const res = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mmQr}`,
      payload: {
        captchaId,
        captchaCode,
        privacyAccepted: true,
        fullName: opts.fullName,
        gender: opts.gender,
        birthYear: 1994,
        phone: opts.phone,
        idCard: makeValidIdCard(opts.seq, opts.gender),
        city: '杭州市',
        education: '本科',
        occupation: '产品经理',
        clientPassword: 'Password123!',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { submissionId: number; guestCode: string; clientToken: string };
    created.ctx.db
      .prepare(`UPDATE submissions SET status = 'verified', guest_public_visible = 1 WHERE id = ?`)
      .run(body.submissionId);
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
    collectorServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<
            string,
            unknown
          >;
          receivedHooks.push(parsed);
        } catch {
          // ignore malformed
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true }));
      });
    });

    await new Promise<void>((resolve) => {
      collectorServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = collectorServer.address() as { port: number };
    collectorUrl = `http://127.0.0.1:${addr.port}/hook`;

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v53-test-'));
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

    const mmRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_v53',
        password: 'Password123!',
        displayName: '红娘沈老师',
        phone: '13953000001',
      },
    });
    expect(mmRes.statusCode).toBe(201);
    const mmUser = (mmRes.json() as { user: { id: number; qrCode: string } }).user;
    mmId = mmUser.id;
    mmQr = mmUser.qrCode;
    mmToken = await loginStaff('mm_v53', 'Password123!');

    guestA = await registerGuest({
      fullName: '林星澜',
      gender: 'female',
      phone: '13853000001',
      seq: 11,
      vip: true,
    });
    guestB = await registerGuest({
      fullName: '陈景深',
      gender: 'male',
      phone: '13853000002',
      seq: 22,
    });
    guestPurgeTarget = await registerGuest({
      fullName: '赵待删',
      gender: 'male',
      phone: '13853000003',
      seq: 33,
    });
  });

  beforeEach(() => {
    receivedHooks.length = 0;
    resetWechatCopyCooldownForTest();
    resetRiskInterceptCounterForTest();
  });

  afterAll(async () => {
    if (created?.app) {
      await created.app.close();
    }
    if (collectorServer) {
      await new Promise<void>((resolve) => collectorServer.close(() => resolve()));
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it('1. enforces admin-only access on /api/admin/settings and persists all 10 webhookNotify* flags', async () => {
    // Matchmaker strictly forbidden
    const mmGet = await created.app.inject({
      method: 'GET',
      url: '/api/admin/settings',
      headers: { Authorization: `Bearer ${mmToken}` },
    });
    expect(mmGet.statusCode).toBe(403);

    const mmPut = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { Authorization: `Bearer ${mmToken}` },
      payload: { webhookNotifyBoardQa: false },
    });
    expect(mmPut.statusCode).toBe(403);

    // Admin sees exact defaults (9 true, webhookNotifyMembershipAmount false)
    const adminGet = await created.app.inject({
      method: 'GET',
      url: '/api/admin/settings',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminGet.statusCode).toBe(200);
    const defaults = adminGet.json() as SystemSettings;
    expect(defaults.webhookNotifyProfileRequest).toBe(true);
    expect(defaults.webhookNotifyWechatCopy).toBe(true);
    expect(defaults.webhookNotifyBoardQa).toBe(true);
    expect(defaults.webhookNotifyReport).toBe(true);
    expect(defaults.webhookNotifyRiskIntercept).toBe(true);
    expect(defaults.webhookNotifyClientPause).toBe(true);
    expect(defaults.webhookNotifyCelebration).toBe(true);
    expect(defaults.webhookNotifyMembership).toBe(true);
    expect(defaults.webhookNotifyMembershipAmount).toBe(false);
    expect(defaults.webhookNotifySecurityAudit).toBe(true);

    // Configure loopback custom webhook for remaining integration tests
    const updated = await updateSettings({
      webhookEnabled: true,
      webhookType: 'custom',
      webhookUrl: collectorUrl,
      dailyRevealLimit: 1,
    });
    expect(updated.webhookEnabled).toBe(true);
    expect(updated.webhookUrl).toBe(collectorUrl);
  });

  it('2. fires profile_request.created webhook with matchmaker #id / qrCode badge and respects toggle', async () => {
    const res = await created.app.inject({
      method: 'POST',
      url: '/api/client/me/profile-requests',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        payload: { occupation: '资深架构师', city: '杭州市' },
        clientNote: '刚换新岗位，麻烦红娘审核更新',
      },
    });
    expect(res.statusCode).toBe(201);

    const hook = await waitFor(() =>
      receivedHooks.find((h) => h.event === 'profile_request.created')
    );
    const serialized = JSON.stringify(hook);
    expect(serialized).toContain(guestA.fullName);
    expect(serialized).toContain(guestA.guestCode);
    expect(serialized).toContain(`#${mmId} / ${mmQr}`);

    // Toggle off -> stays silent
    await updateSettings({ webhookNotifyProfileRequest: false });
    receivedHooks.length = 0;
    await created.app.inject({
      method: 'POST',
      url: '/api/client/me/profile-requests',
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: { payload: { occupation: '投行经理' } },
    });
    await new Promise((r) => setTimeout(r, 120));
    expect(receivedHooks.some((h) => h.event === 'profile_request.created')).toBe(false);
    await updateSettings({ webhookNotifyProfileRequest: true });
  });

  it('3. handles POST /api/client/events/wechat-copy for logged-in & anonymous visitors with 10-min dedup', async () => {
    // Invalid purpose rejected
    const badRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/events/wechat-copy',
      payload: { purpose: 'invalid_purpose' },
    });
    expect(badRes.statusCode).toBe(400);

    // Logged-in client triggers vip_upgrade -> fires immediately
    const first = await created.app.inject({
      method: 'POST',
      url: '/api/client/events/wechat-copy',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: { purpose: 'vip_upgrade', contextNote: '想了解年度 VIP' },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ ok: true, throttled: false });

    const vipHook = await waitFor(() =>
      receivedHooks.find(
        (h) =>
          h.event === 'client.wechat_copy' &&
          (h.data as Record<string, unknown>)?.purpose === 'vip_upgrade'
      )
    );
    const vipText = JSON.stringify(vipHook);
    expect(vipText).toContain('开通 / 了解 VIP 会员');
    expect(vipText).toContain(guestA.fullName);
    expect(vipText).toContain(`#${mmId} / ${mmQr}`);

    // Repeat same purpose within 10 minutes -> throttled: true, NO extra webhook!
    const countBeforeRepeat = receivedHooks.length;
    const repeat = await created.app.inject({
      method: 'POST',
      url: '/api/client/events/wechat-copy',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: { purpose: 'vip_upgrade' },
    });
    expect(repeat.statusCode).toBe(200);
    expect(repeat.json()).toEqual({ ok: true, throttled: true });
    await new Promise((r) => setTimeout(r, 80));
    expect(receivedHooks.length).toBe(countBeforeRepeat);

    // Different purpose (match_apply with targetGuestCode) -> NOT throttled!
    const matchApply = await created.app.inject({
      method: 'POST',
      url: '/api/client/events/wechat-copy',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: { purpose: 'match_apply', targetGuestCode: guestB.guestCode },
    });
    expect(matchApply.json()).toEqual({ ok: true, throttled: false });
    await waitFor(() =>
      receivedHooks.find(
        (h) =>
          h.event === 'client.wechat_copy' &&
          (h.data as Record<string, unknown>)?.purpose === 'match_apply'
      )
    );

    // Unauthenticated public visitor triggers share_card_inquiry with matchmakerQrCode
    const visitor = await created.app.inject({
      method: 'POST',
      url: '/api/client/events/wechat-copy',
      payload: {
        purpose: 'share_card_inquiry',
        matchmakerQrCode: mmQr,
        targetGuestCode: guestB.guestCode,
      },
    });
    expect(visitor.statusCode).toBe(200);
    expect(visitor.json()).toEqual({ ok: true, throttled: false });

    const visitorHook = await waitFor(() =>
      receivedHooks.find(
        (h) =>
          h.event === 'client.wechat_copy' &&
          (h.data as Record<string, unknown>)?.purpose === 'share_card_inquiry'
      )
    );
    expect(JSON.stringify(visitorHook)).toContain('外部分享嘉宾名片引流咨询');
    expect(JSON.stringify(visitorHook)).toContain(`#${mmId} / ${mmQr}`);
  });

  it('4. fires board.qa_posted ONLY for qa category and adds anonymity privacy callout on anonymous board match request', async () => {
    // treehole post -> NO board.qa_posted
    const treeholeRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: {
        category: 'treehole',
        content: '树洞随笔：周末在西湖边散步心情很舒畅，祝大家好运。',
        isAnonymous: true,
      },
    });
    expect(treeholeRes.statusCode).toBe(201);
    const treeholePostId = (treeholeRes.json() as { item: BoardPostItem }).item.id;
    await new Promise((r) => setTimeout(r, 100));
    expect(receivedHooks.some((h) => h.event === 'board.qa_posted')).toBe(false);

    // qa post -> fires board.qa_posted with real guest info & matchmaker badge
    const qaRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        category: 'qa',
        content: '请问红娘老师：如果父母希望同城定居，初次见面需要直接沟通吗？',
        isAnonymous: true,
      },
    });
    expect(qaRes.statusCode).toBe(201);

    const qaHook = await waitFor(() => receivedHooks.find((h) => h.event === 'board.qa_posted'));
    expect(JSON.stringify(qaHook)).toContain(guestA.fullName);
    expect(JSON.stringify(qaHook)).toContain(`#${mmId} / ${mmQr}`);

    // Anonymous board match request -> fires match_request.created with privacy callout + handler badge
    const mrRes = await created.app.inject({
      method: 'POST',
      url: `/api/client/board/${treeholePostId}/match-request`,
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: { note: '很喜欢这位嘉宾的心态，请红娘私下牵线' },
    });
    expect(mrRes.statusCode).toBe(201);

    const mrHook = await waitFor(() =>
      receivedHooks.find((h) => h.event === 'match_request.created')
    );
    expect(String(mrHook.note)).toContain(`来源：匿名留言墙 #${treeholePostId}`);
    expect(String(mrHook.note)).toContain('请红娘严守发帖人匿名隐私，私下转介');
    expect(String(mrHook.handlerMatchmakerBadge)).toContain(`#${mmId} / ${mmQr}`);
  });

  it('5. fires content_report.created immediately and escalates board.risk_intercept on 2nd hit (silent on 1st)', async () => {
    // Content report fires immediately
    const repRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/reports',
      headers: { Authorization: `Bearer ${guestA.token}` },
      payload: {
        targetType: 'submission',
        targetGuestCode: guestB.guestCode,
        reason: 'fake_info',
        detail: '请核实学历资料',
      },
    });
    expect(repRes.statusCode).toBe(201);
    const repHook = await waitFor(() =>
      receivedHooks.find((h) => h.event === 'content_report.created')
    );
    expect(JSON.stringify(repHook)).toContain('虚假资料 / 照骗');
    expect(JSON.stringify(repHook)).toContain(`#${mmId} / ${mmQr}`);

    // Risk intercept: 1st contact-leak hit -> SILENT!
    const hit1 = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: { category: 'treehole', content: '欢迎加我手机 13812345678 聊聊' },
    });
    expect(hit1.statusCode).toBe(400);
    expect((hit1.json() as { code: string }).code).toBe('CONTACT_INFO_BLOCKED');
    await new Promise((r) => setTimeout(r, 120));
    expect(receivedHooks.some((h) => h.event === 'board.risk_intercept')).toBe(false);

    // 2nd contact-leak hit -> fires board.risk_intercept!
    const hit2 = await created.app.inject({
      method: 'POST',
      url: '/api/client/board',
      headers: { Authorization: `Bearer ${guestB.token}` },
      payload: { category: 'treehole', content: '再次尝试发微信号 vx12345678' },
    });
    expect(hit2.statusCode).toBe(400);
    const riskHook = await waitFor(() =>
      receivedHooks.find((h) => h.event === 'board.risk_intercept')
    );
    expect(JSON.stringify(riskHook)).toContain('留联系方式防跳单');
    expect(JSON.stringify(riskHook)).toContain('第 2 次');
    expect(JSON.stringify(riskHook)).toContain(`#${mmId} / ${mmQr}`);
  });

  it('6. fires client.paused, couple.paired, membership.deal (NEVER leaking ¥ amount!), security audits, and honors disabled switches', async () => {
    // 1) Client pause
    const pauseRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/me/pause',
      headers: { Authorization: `Bearer ${guestB.token}` },
    });
    expect(pauseRes.statusCode).toBe(200);
    const pauseHook = await waitFor(() => receivedHooks.find((h) => h.event === 'client.paused'));
    expect(JSON.stringify(pauseHook)).toContain(guestB.fullName);
    expect(JSON.stringify(pauseHook)).toContain(`#${mmId} / ${mmQr}`);

    // 2) VIP membership deal — EVEN when webhookNotifyMembershipAmount=true and amountYuan=2999, NEVER leak ¥ / 2999!
    await updateSettings({ webhookNotifyMembershipAmount: true });
    const vipRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${guestB.id}/membership`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'activate',
        tier: 'vip_year',
        addDays: 365,
        quotaTotal: 12,
        meetupTotal: 4,
        amountYuan: 2999,
      },
    });
    expect(vipRes.statusCode).toBe(200);
    const vipDealHook = await waitFor(() =>
      receivedHooks.find((h) => h.event === 'membership.deal')
    );
    const vipDealStr = JSON.stringify(vipDealHook);
    expect(vipDealStr).toContain(guestB.fullName);
    expect(vipDealStr).toContain('年度 VIP');
    expect(vipDealStr).not.toContain('2999');
    expect(vipDealStr).not.toContain('实收金额');
    expect(vipDealStr).not.toContain('¥');

    // 3) Paired celebration
    const pairRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${guestA.id}/pair`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        partnerMode: 'internal',
        partnerGuestCode: guestB.guestCode,
        publishToBanner: true,
      },
    });
    expect(pairRes.statusCode).toBe(200);
    const pairHook = await waitFor(() => receivedHooks.find((h) => h.event === 'couple.paired'));
    expect(JSON.stringify(pairHook)).toContain(guestA.fullName);
    expect(JSON.stringify(pairHook)).toContain(guestB.fullName);
    expect(JSON.stringify(pairHook)).toContain(`#${mmId} / ${mmQr}`);

    // 4) Security audit: reveal_limit_hit (dailyRevealLimit = 1; 1st reveal succeeds, 2nd triggers 429 + webhook)
    const rev1 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${guestA.id}/reveal`,
      headers: { Authorization: `Bearer ${mmToken}` },
    });
    expect(rev1.statusCode).toBe(200);

    const rev2 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${guestB.id}/reveal`,
      headers: { Authorization: `Bearer ${mmToken}` },
    });
    expect(rev2.statusCode).toBe(429);
    const revealAuditHook = await waitFor(() =>
      receivedHooks.find((h) => h.event === 'security.reveal_limit_hit')
    );
    expect(JSON.stringify(revealAuditHook)).toContain(`#${mmId} / ${mmQr}`);

    // 5) Security audit: purge_submission (delete_all)
    const purgeRes = await created.app.inject({
      method: 'DELETE',
      url: `/api/admin/submissions/${guestPurgeTarget.id}/purge`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { mode: 'delete_all', password: 'AdminPassword123!', reason: '测试归档彻底清除' },
    });
    expect(purgeRes.statusCode).toBe(200);
    const purgeAuditHook = await waitFor(() =>
      receivedHooks.find((h) => h.event === 'security.purge_submission')
    );
    expect(JSON.stringify(purgeAuditHook)).toContain(guestPurgeTarget.guestCode);

    // 6) Verify individual toggles silence webhooks when disabled
    await updateSettings({
      webhookNotifyMembership: false,
      webhookNotifySecurityAudit: false,
      webhookNotifyClientPause: false,
    });
    receivedHooks.length = 0;

    await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${guestB.id}/membership`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { action: 'renew', addDays: 90, amountYuan: 999 },
    });
    await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${guestA.id}/reveal`,
      headers: { Authorization: `Bearer ${mmToken}` },
    });
    await created.app.inject({
      method: 'POST',
      url: '/api/client/me/pause',
      headers: { Authorization: `Bearer ${guestA.token}` },
    });

    await new Promise((r) => setTimeout(r, 150));
    expect(receivedHooks).toHaveLength(0);
  });
});

describe('Hongniang V5.3.1 Admin-Only Attribution Fingerprint Management', () => {
  let tmpDir: string;
  let created: CreatedApp;
  let adminToken: string;
  let mm1Token: string;
  let mm1Id: number;
  let mm1Qr: string;
  let mm2Id: number;
  let mm2Qr: string;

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

  async function publicRegister(opts: {
    qrCode: string;
    fullName: string;
    gender: 'male' | 'female';
    phone: string;
    idCard: string;
  }) {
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
        birthYear: 1994,
        phone: opts.phone,
        idCard: opts.idCard,
        city: '杭州市',
      },
    });
    expect(res.statusCode).toBe(201);
    return res.json() as { submissionId: number; guestCode: string };
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v531-test-'));
    const config = createConfig({
      nodeEnv: 'test',
      dataDir: tmpDir,
      dbPath: path.join(tmpDir, 'v531.db'),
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
        username: 'mm_fp_one',
        displayName: '红娘甲',
        password: 'MmPassword123!',
      },
    });
    expect(mm1Res.statusCode).toBe(201);
    const mm1Data = mm1Res.json() as { user: { id: number; qrCode: string } };
    mm1Id = mm1Data.user.id;
    mm1Qr = mm1Data.user.qrCode;
    mm1Token = await loginStaff('mm_fp_one', 'MmPassword123!');

    const mm2Res = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_fp_two',
        displayName: '红娘乙',
        password: 'MmPassword123!',
      },
    });
    expect(mm2Res.statusCode).toBe(201);
    const mm2Data = mm2Res.json() as { user: { id: number; qrCode: string } };
    mm2Id = mm2Data.user.id;
    mm2Qr = mm2Data.user.qrCode;
  });

  afterAll(async () => {
    await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. enforces admin-only RBAC (403 for matchmaker) across all /api/admin/fingerprints endpoints', async () => {
    const listRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/fingerprints',
      headers: { Authorization: `Bearer ${mm1Token}` },
    });
    expect(listRes.statusCode).toBe(403);

    const patchRes = await created.app.inject({
      method: 'PATCH',
      url: '/api/admin/fingerprints/1',
      headers: { Authorization: `Bearer ${mm1Token}` },
      payload: { unlockNow: true },
    });
    expect(patchRes.statusCode).toBe(403);

    const delRes = await created.app.inject({
      method: 'DELETE',
      url: '/api/admin/fingerprints/1',
      headers: { Authorization: `Bearer ${mm1Token}` },
    });
    expect(delRes.statusCode).toBe(403);

    const cleanupRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/fingerprints/cleanup-expired',
      headers: { Authorization: `Bearer ${mm1Token}` },
    });
    expect(cleanupRes.statusCode).toBe(403);
  });

  it('2. detects orphan fingerprints after matchmaker purge, supports exact phone/ID hash lookup, and lets deleted fingerprints re-register cleanly under another matchmaker', async () => {
    const rawPhone = '13899001122';
    const rawIdCard = makeValidIdCard(201, 'female');

    const reg1 = await publicRegister({
      qrCode: mm1Qr,
      fullName: '林孤儿测试',
      gender: 'female',
      phone: rawPhone,
      idCard: rawIdCard,
    });

    // Matchmaker purges the submission -> keepCollisionHash=true preserves the fingerprint as an orphan!
    const purgeRes = await created.app.inject({
      method: 'DELETE',
      url: `/api/matchmaker/submissions/${reg1.submissionId}/purge`,
      headers: { Authorization: `Bearer ${mm1Token}` },
      payload: {
        mode: 'delete_all',
        password: 'MmPassword123!',
        reason: '客户要求删档重填',
      },
    });
    expect(purgeRes.statusCode).toBe(200);

    // Orphan status list finds it with phoneMasked + guestNameHint intact
    const orphanListRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/fingerprints?status=orphan',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(orphanListRes.statusCode).toBe(200);
    const orphanBody = orphanListRes.json() as AttributionFingerprintsResponse;
    expect(orphanBody.orphanCount).toBe(1);
    expect(orphanBody.activeCount).toBe(1);
    expect(orphanBody.items).toHaveLength(1);
    expect(orphanBody.items[0].isOrphan).toBe(true);
    expect(orphanBody.items[0].isExpired).toBe(false);
    expect(orphanBody.items[0].phoneMasked).toBe('138****1122');
    expect(orphanBody.items[0].guestNameHint).toBe('林孤儿测试');
    expect(orphanBody.items[0].hasIdCardHash).toBe(true);
    expect(orphanBody.items[0].ownerMatchmakerId).toBe(mm1Id);

    const fpId = orphanBody.items[0].id;

    // Exact 11-digit phone reverse-lookup via HMAC
    const phoneLookupRes = await created.app.inject({
      method: 'GET',
      url: `/api/admin/fingerprints?q=${rawPhone}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(phoneLookupRes.statusCode).toBe(200);
    const phoneLookup = phoneLookupRes.json() as AttributionFingerprintsResponse;
    expect(phoneLookup.matchedByExactHash).toBe(true);
    expect(phoneLookup.items).toHaveLength(1);
    expect(phoneLookup.items[0].id).toBe(fpId);

    // Exact 18-digit ID card reverse-lookup via HMAC
    const idLookupRes = await created.app.inject({
      method: 'GET',
      url: `/api/admin/fingerprints?q=${rawIdCard}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(idLookupRes.statusCode).toBe(200);
    const idLookup = idLookupRes.json() as AttributionFingerprintsResponse;
    expect(idLookup.matchedByExactHash).toBe(true);
    expect(idLookup.items).toHaveLength(1);
    expect(idLookup.items[0].id).toBe(fpId);

    // Admin hard-deletes the orphan fingerprint
    const delRes = await created.app.inject({
      method: 'DELETE',
      url: `/api/admin/fingerprints/${fpId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { reason: '解除孤儿指纹以允许重新归属' },
    });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json()).toEqual({ ok: true, deletedId: fpId });

    // Audit log recorded 'fingerprint_manage'
    const delLog = created.ctx.db
      .prepare(
        `SELECT action, reason FROM ownership_logs WHERE action = 'fingerprint_manage' ORDER BY id DESC LIMIT 1`
      )
      .get() as { action: string; reason: string } | undefined;
    expect(delLog?.action).toBe('fingerprint_manage');
    expect(delLog?.reason).toContain('138****1122');
    expect(delLog?.reason).toContain('林孤儿测试');

    // Same phone + ID card now re-registers cleanly under MM2 WITHOUT collision lock!
    const reg2 = await publicRegister({
      qrCode: mm2Qr,
      fullName: '林孤儿重登',
      gender: 'female',
      phone: rawPhone,
      idCard: rawIdCard,
    });
    const sub2 = created.ctx.db
      .prepare(`SELECT owner_matchmaker_id, is_collision FROM submissions WHERE id = ?`)
      .get(reg2.submissionId) as { owner_matchmaker_id: number; is_collision: number };
    expect(sub2.owner_matchmaker_id).toBe(mm2Id);
    expect(sub2.is_collision).toBe(0);
  });

  it('3. supports PATCH (extendDays, ownerMatchmakerId, unlockNow) and POST cleanup-expired', async () => {
    const rawPhone = '13988776655';
    const reg = await publicRegister({
      qrCode: mm2Qr,
      fullName: '陈解冻测试',
      gender: 'male',
      phone: rawPhone,
      idCard: makeValidIdCard(205, 'male'),
    });

    const foundRes = await created.app.inject({
      method: 'GET',
      url: `/api/admin/fingerprints?q=${rawPhone}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(foundRes.statusCode).toBe(200);
    const found = foundRes.json() as AttributionFingerprintsResponse;
    expect(found.items).toHaveLength(1);
    const fpId = found.items[0].id;
    const origLockedMs = Date.parse(found.items[0].lockedUntil);

    // Extend lock by 30 days + switch owner to MM1
    const extendRes = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/fingerprints/${fpId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        extendDays: 30,
        ownerMatchmakerId: mm1Id,
        reason: '管理员延期并调整归属',
      },
    });
    expect(extendRes.statusCode).toBe(200);
    const extended = (extendRes.json() as { ok: boolean; item: AttributionFingerprintItem }).item;
    expect(extended.ownerMatchmakerId).toBe(mm1Id);
    expect(extended.isExpired).toBe(false);
    expect(Date.parse(extended.lockedUntil)).toBeGreaterThan(origLockedMs + 25 * 86400_000);

    // Unlock immediately -> expires fingerprint AND linked submission's locked_until
    const unlockRes = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/fingerprints/${fpId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { unlockNow: true, reason: '立即提前解冻' },
    });
    expect(unlockRes.statusCode).toBe(200);
    const unlocked = (unlockRes.json() as { ok: boolean; item: AttributionFingerprintItem }).item;
    expect(unlocked.isExpired).toBe(true);

    const linkedSub = created.ctx.db
      .prepare(`SELECT locked_until FROM submissions WHERE id = ?`)
      .get(reg.submissionId) as { locked_until: string };
    expect(Date.parse(linkedSub.locked_until)).toBeLessThanOrEqual(Date.now());

    // Cleanup expired removes the unlocked row and keeps active rows intact
    const cleanupRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/fingerprints/cleanup-expired',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { reason: '日常清理过期指纹' },
    });
    expect(cleanupRes.statusCode).toBe(200);
    expect(cleanupRes.json()).toEqual({ ok: true, deletedCount: 1 });

    const expiredAfterRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/fingerprints?status=expired',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(expiredAfterRes.statusCode).toBe(200);
    const expiredAfter = expiredAfterRes.json() as AttributionFingerprintsResponse;
    expect(expiredAfter.expiredCount).toBe(0);
    expect(expiredAfter.items).toHaveLength(0);
    expect(expiredAfter.activeCount).toBe(1);

    // Verify idempotent runMigrations backfills empty phone_masked / guest_name_hint from linked submission
    created.ctx.db
      .prepare(`UPDATE attribution_fingerprints SET phone_masked = '', guest_name_hint = ''`)
      .run();
    runMigrations(created.ctx.db);
    const backfilledRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/fingerprints',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(backfilledRes.statusCode).toBe(200);
    const backfilled = backfilledRes.json() as AttributionFingerprintsResponse;
    expect(backfilled.items).toHaveLength(1);
    expect(backfilled.items[0].phoneMasked).toBe('138****1122');
    expect(backfilled.items[0].guestNameHint).toBe('林孤儿重登');
  });
});
