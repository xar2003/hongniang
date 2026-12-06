import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { getShanghaiTodayDateString } from '../db/submissions.js';
import { maybeRunScheduledDailyDigest } from '../utils/webhook.js';

function shiftDateYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

describe('Hongniang V1.2 End-to-End Integration', () => {
  let tmpDir: string;
  let created: CreatedApp;
  let adminToken = '';
  const adminPassword = 'AdminV12@2026!';

  let mmAQr = '';
  let mmAToken = '';

  let mmBQr = '';
  let mmBToken = '';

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
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v12-test-'));
    created = await createApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      initAdminUsername: 'boss_v12',
      initAdminPassword: adminPassword,
      initAdminName: '总管理员',
      storageQuotaGb: 40,
      bcryptRounds: 4,
      disableRateLimit: true,
    });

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
          res.end(JSON.stringify({ errcode: 310000, errmsg: 'keywords not in content' }));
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

    adminToken = await loginAs('boss_v12', adminPassword);

    const resA = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_a_v12',
        displayName: '张老师',
        phone: '13920000001',
        password: 'PasswordA@12',
      },
    });
    expect(resA.statusCode).toBe(201);
    mmAQr = resA.json().user.qrCode;
    mmAToken = await loginAs('mm_a_v12', 'PasswordA@12');

    const resB = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_b_v12',
        displayName: '李老师',
        phone: '13920000002',
        password: 'PasswordB@12',
      },
    });
    expect(resB.statusCode).toBe(201);
    mmBQr = resB.json().user.qrCode;
    mmBToken = await loginAs('mm_b_v12', 'PasswordB@12');
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => webhookServer.close(() => resolve()));
    await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('filters followUpDue=true overdue-first and computes accurate dueFollowUpCount on overview and dashboard', async () => {
    // Sanity check Asia/Shanghai date string across UTC midnight boundary
    expect(getShanghaiTodayDateString(Date.parse('2026-12-05T15:59:59.000Z'))).toBe('2026-12-05');
    expect(getShanghaiTodayDateString(Date.parse('2026-12-05T16:00:00.000Z'))).toBe('2026-12-06');

    const today = getShanghaiTodayDateString();
    const overdue10 = shiftDateYmd(today, -10);
    const overdue5 = shiftDateYmd(today, -5);
    const overdue3 = shiftDateYmd(today, -3);
    const overdue2 = shiftDateYmd(today, -2);
    const future3 = shiftDateYmd(today, 3);

    // Create 6 clients for Matchmaker A and 1 for Matchmaker B
    const subAOverdue = await submitPublicClient(mmAQr, {
      fullName: '逾期五天甲',
      gender: 'male',
      phone: '13850000001',
      city: '上海',
    });
    const subAToday = await submitPublicClient(mmAQr, {
      fullName: '今日跟进乙',
      gender: 'female',
      phone: '13850000002',
      city: '北京',
    });
    const subASettled = await submitPublicClient(mmAQr, {
      fullName: '已结不计丙',
      gender: 'male',
      phone: '13850000003',
      city: '深圳',
    });
    const subAInvalid = await submitPublicClient(mmAQr, {
      fullName: '无效不计丁',
      gender: 'female',
      phone: '13850000004',
      city: '广州',
    });
    const subAFuture = await submitPublicClient(mmAQr, {
      fullName: '未来计划戊',
      gender: 'male',
      phone: '13850000005',
      city: '杭州',
    });
    await submitPublicClient(mmAQr, {
      fullName: '无计划己',
      gender: 'female',
      phone: '13850000006',
      city: '南京',
    });
    const subBOverdue10 = await submitPublicClient(mmBQr, {
      fullName: '最逾期十天庚',
      gender: 'male',
      phone: '13850000007',
      city: '成都',
    });

    // Set nextFollowUpAt & statuses
    await created.app.inject({
      method: 'PUT',
      url: `/api/admin/submissions/${subAOverdue}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { nextFollowUpAt: overdue5 },
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${subAOverdue}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'verified' },
    });

    await created.app.inject({
      method: 'PUT',
      url: `/api/admin/submissions/${subAToday}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { nextFollowUpAt: today },
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${subAToday}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'matched' },
    });

    // Settled & invalid with overdue dates MUST be excluded
    await created.app.inject({
      method: 'PUT',
      url: `/api/admin/submissions/${subASettled}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { nextFollowUpAt: overdue3 },
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${subASettled}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'settled', commissionAmount: 800, settlementBatch: '历史已结批次' },
    });

    await created.app.inject({
      method: 'PUT',
      url: `/api/admin/submissions/${subAInvalid}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { nextFollowUpAt: overdue2 },
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${subAInvalid}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'invalid', commissionAmount: 500 },
    });

    // Future follow-up date MUST be excluded
    await created.app.inject({
      method: 'PUT',
      url: `/api/admin/submissions/${subAFuture}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { nextFollowUpAt: future3 },
    });

    // Matchmaker B most overdue (-10 days)
    await created.app.inject({
      method: 'PUT',
      url: `/api/admin/submissions/${subBOverdue10}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { nextFollowUpAt: overdue10 },
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${subBOverdue10}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'deal', dealAmount: 12000, commissionRate: 10, commissionAmount: 1200 },
    });

    // Check matchmaker A overview dueFollowUpCount === 2
    const ovA = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(ovA.statusCode).toBe(200);
    expect(ovA.json().dueFollowUpCount).toBe(2);

    // Check matchmaker B overview dueFollowUpCount === 1
    const ovB = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(ovB.statusCode).toBe(200);
    expect(ovB.json().dueFollowUpCount).toBe(1);

    // Check admin dashboard summary.dueFollowUpCount === 3
    const dashRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json().summary.dueFollowUpCount).toBe(3);

    // Matchmaker A followUpDue=true returns strictly own 2 due items sorted overdue-first
    const mmADue = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/submissions?followUpDue=true',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(mmADue.statusCode).toBe(200);
    expect(mmADue.json().total).toBe(2);
    expect(mmADue.json().items.map((x: { id: number }) => x.id)).toEqual([subAOverdue, subAToday]);

    // Also accept followUpDue=1
    const mmADue1 = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/submissions?followUpDue=1',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(mmADue1.statusCode).toBe(200);
    expect(mmADue1.json().total).toBe(2);

    // Admin followUpDue=true returns all 3 due items sorted strictly overdue-first: -10d, -5d, today
    const adminDue = await created.app.inject({
      method: 'GET',
      url: '/api/admin/submissions?followUpDue=true',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminDue.statusCode).toBe(200);
    expect(adminDue.json().total).toBe(3);
    expect(adminDue.json().items.map((x: { id: number }) => x.id)).toEqual([
      subBOverdue10,
      subAOverdue,
      subAToday,
    ]);
  });

  it('batch-settles valid commissions, skips settled/invalid/missing, logs audit entry, and forbids matchmaker role', async () => {
    const deal1 = await submitPublicClient(mmAQr, {
      fullName: '批量结算一',
      gender: 'male',
      phone: '13860000001',
      city: '上海',
    });
    const deal2 = await submitPublicClient(mmBQr, {
      fullName: '批量结算二',
      gender: 'female',
      phone: '13860000002',
      city: '杭州',
    });
    const alreadySettled = await submitPublicClient(mmAQr, {
      fullName: '此前已结三',
      gender: 'male',
      phone: '13860000003',
      city: '苏州',
    });
    const invalidSub = await submitPublicClient(mmBQr, {
      fullName: '无效跳过四',
      gender: 'female',
      phone: '13860000004',
      city: '宁波',
    });
    const singleSettle = await submitPublicClient(mmAQr, {
      fullName: '单条批结五',
      gender: 'male',
      phone: '13860000005',
      city: '无锡',
    });

    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${deal1}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        status: 'deal',
        dealAmount: 10000,
        commissionRate: 15,
        commissionAmount: 1500.25,
        adminNote: '原始管理员备注',
      },
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${deal2}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        status: 'deal',
        dealAmount: 16665,
        commissionRate: 15,
        commissionAmount: 2499.75,
      },
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${alreadySettled}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        status: 'settled',
        commissionAmount: 999,
        settlementBatch: '早先已完成批次',
      },
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${invalidSub}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        status: 'invalid',
        commissionAmount: 666,
      },
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${singleSettle}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        status: 'deal',
        commissionAmount: 320.5,
      },
    });

    // Matchmaker role MUST be forbidden (403)
    const mmForbidden = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-settle',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        submissionIds: [deal1],
        settlementBatch: '越权测试批次',
      },
    });
    expect(mmForbidden.statusCode).toBe(403);

    // Input validation checks
    const badEmpty = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-settle',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { submissionIds: [], settlementBatch: '批次1' },
    });
    expect(badEmpty.statusCode).toBe(400);

    const badBatch = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-settle',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { submissionIds: [deal1], settlementBatch: '   ' },
    });
    expect(badBatch.statusCode).toBe(400);

    const badNote = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-settle',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        submissionIds: [deal1],
        settlementBatch: '2026-12月结',
        adminNote: 'x'.repeat(501),
      },
    });
    expect(badNote.statusCode).toBe(400);

    // Execute batch settle with valid + duplicate + alreadySettled + invalid + nonexistent
    const settleRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-settle',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        submissionIds: [deal1, deal2, deal1, alreadySettled, invalidSub, 999999],
        settlementBatch: '2026-12月结第2批',
        adminNote: '对公银行批量打款已复核',
      },
    });
    expect(settleRes.statusCode).toBe(200);
    const body = settleRes.json();
    expect(body).toEqual({
      ok: true,
      updatedCount: 2,
      skippedCount: 3,
      totalSettledCommission: 4000,
      settledIds: [deal1, deal2],
    });

    // Verify deal1 & deal2 persisted cleanly
    const d1 = (
      await created.app.inject({
        method: 'GET',
        url: `/api/admin/submissions/${deal1}`,
        headers: { authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(d1.status).toBe('settled');
    expect(d1.settlementBatch).toBe('2026-12月结第2批');
    expect(d1.settledAt).toBeTruthy();
    expect(d1.adminNote).toBe('原始管理员备注\n对公银行批量打款已复核');

    const d2 = (
      await created.app.inject({
        method: 'GET',
        url: `/api/admin/submissions/${deal2}`,
        headers: { authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(d2.status).toBe('settled');
    expect(d2.settlementBatch).toBe('2026-12月结第2批');
    expect(d2.settledAt).toBeTruthy();
    expect(d2.adminNote).toBe('对公银行批量打款已复核');

    // Verify skipped rows untouched
    const skippedSettled = (
      await created.app.inject({
        method: 'GET',
        url: `/api/admin/submissions/${alreadySettled}`,
        headers: { authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(skippedSettled.settlementBatch).toBe('早先已完成批次');

    const skippedInvalid = (
      await created.app.inject({
        method: 'GET',
        url: `/api/admin/submissions/${invalidSub}`,
        headers: { authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(skippedInvalid.status).toBe('invalid');

    // Verify update_commission summary audit log exists
    const logsRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/audit-logs?action=update_commission&keyword=' + encodeURIComponent('2026-12月结第2批'),
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(logsRes.statusCode).toBe(200);
    expect(logsRes.json().total).toBe(1);
    expect(logsRes.json().items[0].submissionId).toBeNull();
    expect(logsRes.json().items[0].reason).toBe(
      '管理员批量结算提成 2 单（批次：2026-12月结第2批，合计 ¥4000.00）'
    );

    // Single-record batch settle associates submission_id directly
    const singleRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-settle',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        submissionIds: [singleSettle],
        settlementBatch: '2026-12单结批',
      },
    });
    expect(singleRes.statusCode).toBe(200);
    expect(singleRes.json().updatedCount).toBe(1);
    expect(singleRes.json().totalSettledCommission).toBe(320.5);

    const singleLogRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/audit-logs?action=update_commission&keyword=' + encodeURIComponent('2026-12单结批'),
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(singleLogRes.json().total).toBe(1);
    expect(singleLogRes.json().items[0].submissionId).toBe(singleSettle);
  });

  it('persists dailyDigest settings, sends manual daily digest, surfaces provider errors, and enforces once-per-Shanghai-day scheduling', async () => {
    // 1. Default settings check
    const initialSettings = (
      await created.app.inject({
        method: 'GET',
        url: '/api/admin/settings',
        headers: { authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(initialSettings.dailyDigestEnabled).toBe(false);
    expect(initialSettings.dailyDigestHour).toBe(9);

    // Invalid dailyDigestHour rejected
    const badHour = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { dailyDigestHour: 24 },
    });
    expect(badHour.statusCode).toBe(400);

    const negHour = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { dailyDigestHour: -1 },
    });
    expect(negHour.statusCode).toBe(400);

    // Seed 2 submissions dated Asia/Shanghai yesterday (1 normal, 1 collision) BEFORE enabling webhook
    const ySub1 = await submitPublicClient(mmAQr, {
      fullName: '昨日新增甲',
      gender: 'female',
      phone: '13870000001',
      city: '上海',
    });
    const ySub2 = await submitPublicClient(mmBQr, {
      fullName: '昨日撞单乙',
      gender: 'female',
      phone: '13870000001', // collides with ySub1!
      city: '上海',
    });
    const yesterdayNoonUtc = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    created.ctx.db
      .prepare(`UPDATE submissions SET created_at = ? WHERE id IN (?, ?)`)
      .run(yesterdayNoonUtc, ySub1, ySub2);

    // Save valid digest settings
    const hookUrl = `http://127.0.0.1:${webhookPort}/hook`;
    const saved = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        webhookEnabled: true,
        webhookType: 'custom',
        webhookUrl: hookUrl,
        dailyDigestEnabled: true,
        dailyDigestHour: 9,
      },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().dailyDigestEnabled).toBe(true);
    expect(saved.json().dailyDigestHour).toBe(9);

    // 2. Manual POST /api/admin/settings/send-daily-digest (custom JSON)
    receivedWebhooks.length = 0;
    const manualCustom = await created.app.inject({
      method: 'POST',
      url: '/api/admin/settings/send-daily-digest',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {},
    });
    expect(manualCustom.statusCode).toBe(200);
    const manualBody = manualCustom.json();
    expect(manualBody.ok).toBe(true);
    expect(manualBody.statusCode).toBe(200);
    expect(manualBody.summary.dateLabel).toBe(getShanghaiTodayDateString());
    expect(manualBody.summary.yesterdayNewCount).toBe(2);
    expect(manualBody.summary.yesterdayCollisionCount).toBe(1);
    expect(manualBody.summary.dueFollowUpCount).toBe(3);
    expect(manualBody.summary.pendingCommissionAmount).toBe(1200);
    expect(typeof manualBody.summary.storageUsagePercent).toBe('number');
    expect(['ok', 'warn', 'critical', 'blocked']).toContain(manualBody.summary.storageLevel);

    expect(receivedWebhooks).toHaveLength(1);
    expect(receivedWebhooks[0].body.event).toBe('daily.digest');
    expect(receivedWebhooks[0].body.topDueMatchmakers).toEqual([
      { displayName: '张老师', count: 2 },
      { displayName: '李老师', count: 1 },
    ]);

    // Manual send MUST NOT touch daily_digest_last_sent_date
    const sentDateAfterManual = created.ctx.db
      .prepare(`SELECT value FROM system_settings WHERE key = 'daily_digest_last_sent_date'`)
      .get() as { value: string };
    expect(sentDateAfterManual.value).toBe('');

    // 3. Manual send with DingTalk markdown & WeCom & Feishu payload formats
    for (const wType of ['dingtalk', 'wecom', 'feishu'] as const) {
      receivedWebhooks.length = 0;
      const res = await created.app.inject({
        method: 'POST',
        url: '/api/admin/settings/send-daily-digest',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { webhookType: wType, webhookUrl: hookUrl },
      });
      expect(res.statusCode).toBe(200);
      expect(receivedWebhooks).toHaveLength(1);
      if (wType === 'dingtalk') {
        expect(receivedWebhooks[0].body.msgtype).toBe('markdown');
        const md = receivedWebhooks[0].body.markdown as { title: string; text: string };
        expect(md.title).toContain('运营早报');
        expect(md.text).toContain('张老师（2人）');
        expect(md.text).toContain('¥1200.00');
      }
    }

    // 4. DingTalk errcode != 0 MUST surface as 502 WEBHOOK_PROVIDER_ERROR
    const rejectRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/settings/send-daily-digest',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        webhookType: 'dingtalk',
        webhookUrl: `http://127.0.0.1:${webhookPort}/dingtalk-reject`,
      },
    });
    expect(rejectRes.statusCode).toBe(502);
    expect(rejectRes.json().code).toBe('WEBHOOK_PROVIDER_ERROR');
    expect(rejectRes.json().error).toContain('310000');

    // 5. SSRF metadata IP rejected with 400
    const ssrfRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/settings/send-daily-digest',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        webhookType: 'custom',
        webhookUrl: 'http://169.254.169.254/latest/meta-data/',
      },
    });
    expect(ssrfRes.statusCode).toBe(400);
    expect(ssrfRes.json().code).toBe('WEBHOOK_SSRF_BLOCKED');

    // 6. Scheduled daily digest: before hour -> no fire; at hour -> fires once; second check same Shanghai day -> no double-fire!
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        webhookEnabled: true,
        webhookType: 'dingtalk',
        webhookUrl: hookUrl,
        dailyDigestEnabled: true,
        dailyDigestHour: 9,
      },
    });

    receivedWebhooks.length = 0;
    // Shanghai 2026-12-06 08:59:00 = UTC 2026-12-06T00:59:00.000Z
    const beforeRes = await maybeRunScheduledDailyDigest(
      created.ctx.db,
      created.ctx.config,
      undefined,
      Date.parse('2026-12-06T00:59:00.000Z')
    );
    expect(beforeRes.triggered).toBe(false);
    expect(beforeRes.reason).toBe('before_hour');
    expect(receivedWebhooks).toHaveLength(0);

    // Shanghai 2026-12-06 09:00:00 = UTC 2026-12-06T01:00:00.000Z -> FIRES ONCE!
    const atHourRes = await maybeRunScheduledDailyDigest(
      created.ctx.db,
      created.ctx.config,
      undefined,
      Date.parse('2026-12-06T01:00:00.000Z')
    );
    expect(atHourRes.triggered).toBe(true);
    expect(atHourRes.statusCode).toBe(200);
    expect(atHourRes.summary?.dateLabel).toBe('2026-12-06');
    expect(receivedWebhooks).toHaveLength(1);

    // Second check same Shanghai day (10:30 Shanghai) -> MUST NOT double-fire!
    const secondSameDay = await maybeRunScheduledDailyDigest(
      created.ctx.db,
      created.ctx.config,
      undefined,
      Date.parse('2026-12-06T02:30:00.000Z')
    );
    expect(secondSameDay.triggered).toBe(false);
    expect(secondSameDay.reason).toBe('already_sent');
    expect(receivedWebhooks).toHaveLength(1);

    // Updating settings via PUT /api/admin/settings MUST NOT wipe daily_digest_last_sent_date!
    const updateOtherSetting = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { dailyDigestHour: 8 },
    });
    expect(updateOtherSetting.statusCode).toBe(200);

    const thirdSameDay = await maybeRunScheduledDailyDigest(
      created.ctx.db,
      created.ctx.config,
      undefined,
      Date.parse('2026-12-06T03:00:00.000Z')
    );
    expect(thirdSameDay.triggered).toBe(false);
    expect(thirdSameDay.reason).toBe('already_sent');
    expect(receivedWebhooks).toHaveLength(1);

    // Next Shanghai day (2026-12-07 08:00 Shanghai = UTC 2026-12-07T00:00:00.000Z) -> fires cleanly again!
    const nextDayRes = await maybeRunScheduledDailyDigest(
      created.ctx.db,
      created.ctx.config,
      undefined,
      Date.parse('2026-12-07T00:00:00.000Z')
    );
    expect(nextDayRes.triggered).toBe(true);
    expect(nextDayRes.summary?.dateLabel).toBe('2026-12-07');
    expect(receivedWebhooks).toHaveLength(2);

    // Transient provider failure on 2026-12-08 08:00 -> throttled same hour, retries next hour (09:00) once fixed!
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { webhookUrl: `http://127.0.0.1:${webhookPort}/dingtalk-reject` },
    });

    const failAttempt = await maybeRunScheduledDailyDigest(
      created.ctx.db,
      created.ctx.config,
      undefined,
      Date.parse('2026-12-08T00:00:00.000Z') // 08:00 Shanghai
    );
    expect(failAttempt.triggered).toBe(false);
    expect(failAttempt.reason).toBe('send_failed');

    const throttledAttempt = await maybeRunScheduledDailyDigest(
      created.ctx.db,
      created.ctx.config,
      undefined,
      Date.parse('2026-12-08T00:05:00.000Z') // 08:05 Shanghai (same hour)
    );
    expect(throttledAttempt.triggered).toBe(false);
    expect(throttledAttempt.reason).toBe('retry_throttled');

    // Fix URL and retry next hour (09:00 Shanghai = 01:00 UTC)
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { webhookUrl: hookUrl },
    });

    const recoveredAttempt = await maybeRunScheduledDailyDigest(
      created.ctx.db,
      created.ctx.config,
      undefined,
      Date.parse('2026-12-08T01:00:00.000Z')
    );
    expect(recoveredAttempt.triggered).toBe(true);
    expect(recoveredAttempt.summary?.dateLabel).toBe('2026-12-08');
  });
});
