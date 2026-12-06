import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { computeIdCardCheckDigit } from '../utils/idcard.js';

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
  const boundary = `----VitestBoundary${Date.now()}${Math.random().toString(16).slice(2)}`;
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

describe('Hongniang API End-to-End Integration', () => {
  let tmpDir: string;
  let created: CreatedApp;
  let adminToken = '';
  let adminPassword = 'InitAdmin@2026';

  let mmAId = 0;
  let mmAQr = '';
  let mmAToken = '';
  let mmAPassword = '';

  let mmBId = 0;
  let mmBQr = '';
  let mmBToken = '';
  let mmBPassword = '';

  let sub1Id = 0;
  let sub1PhotoId = '';
  const client1Phone = '13800138001';
  const client1IdCard = makeValidIdCard('110101', '19930415', '121'); // male, Beijing

  async function getCaptchaSolution(endpoint: '/api/auth/captcha' | '/api/public/captcha') {
    const res = await created.app.inject({ method: 'GET', url: endpoint });
    expect(res.statusCode).toBe(200);
    const data = res.json() as { captchaId: string; svg: string };
    expect(data.svg).toContain('<svg');
    const code = created.ctx.captcha.getCodeForTest(data.captchaId);
    expect(code).toBeTruthy();
    return { captchaId: data.captchaId, captchaCode: code! };
  }

  async function loginAs(username: string, password: string) {
    const cap = await getCaptchaSolution('/api/auth/captcha');
    return created.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        username,
        password,
        captchaId: cap.captchaId,
        captchaCode: cap.captchaCode,
      },
    });
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-test-'));
    created = await createApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      initAdminUsername: 'boss',
      initAdminPassword: adminPassword,
      initAdminName: '总管理员',
      storageQuotaGb: 40,
      bcryptRounds: 4,
      disableRateLimit: true,
    });
  });

  afterAll(async () => {
    await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('exposes /api/health', async () => {
    const res = await created.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);
  });

  it('handles captcha validation, admin login, /me, and password change', async () => {
    // Bad captcha fails
    const badCap = await getCaptchaSolution('/api/auth/captcha');
    const badRes = await created.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        username: 'boss',
        password: adminPassword,
        captchaId: badCap.captchaId,
        captchaCode: 'ZZZZ',
      },
    });
    expect(badRes.statusCode).toBe(400);
    expect(badRes.json().code).toBe('CAPTCHA_INVALID');

    // Reusing consumed captcha fails
    const replayRes = await created.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        username: 'boss',
        password: adminPassword,
        captchaId: badCap.captchaId,
        captchaCode: badCap.captchaCode,
      },
    });
    expect(replayRes.statusCode).toBe(400);

    // Wrong password -> 401
    const wrongPwdRes = await loginAs('boss', 'WrongPassword!');
    expect(wrongPwdRes.statusCode).toBe(401);

    // Valid login
    const okRes = await loginAs('boss', adminPassword);
    expect(okRes.statusCode).toBe(200);
    const loginBody = okRes.json();
    expect(loginBody.token).toBeTruthy();
    expect(loginBody.user.role).toBe('admin');
    expect(loginBody.user.username).toBe('boss');
    adminToken = loginBody.token;

    // /api/auth/me
    const meRes = await created.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.displayName).toBe('总管理员');
    expect(meRes.json().orgName).toBe('良缘婚恋工作室');

    // Change admin password
    const newAdminPwd = 'NewBoss@2026!';
    const chRes = await created.app.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { oldPassword: adminPassword, newPassword: newAdminPwd },
    });
    expect(chRes.statusCode).toBe(200);
    adminPassword = newAdminPwd;

    // Verify new password works
    const relogin = await loginAs('boss', adminPassword);
    expect(relogin.statusCode).toBe(200);
    adminToken = relogin.json().token;
  });

  it('allows admin to create matchmakers, reset password, and prevents disabling self', async () => {
    const resA = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { username: 'zhang_mm', displayName: '张老师', phone: '13900001111' },
    });
    expect(resA.statusCode).toBe(201);
    const dataA = resA.json();
    mmAId = dataA.user.id;
    mmAQr = dataA.user.qrCode;
    mmAPassword = dataA.initialPassword;
    expect(mmAPassword.length).toBeGreaterThanOrEqual(10);

    // Duplicate username -> 409
    const dupRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { username: 'zhang_mm', displayName: '重复张老师' },
    });
    expect(dupRes.statusCode).toBe(409);

    const resB = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'li_mm',
        displayName: '李老师',
        phone: '13900002222',
        password: 'LiPassword@1',
      },
    });
    expect(resB.statusCode).toBe(201);
    mmBId = resB.json().user.id;
    mmBQr = resB.json().user.qrCode;
    mmBPassword = resB.json().initialPassword;

    // Reset Matchmaker A password -> mustChangePassword = true
    const resetRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/matchmakers/${mmAId}/reset-password`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {},
    });
    expect(resetRes.statusCode).toBe(200);
    mmAPassword = resetRes.json().tempPassword;

    const loginA = await loginAs('zhang_mm', mmAPassword);
    expect(loginA.statusCode).toBe(200);
    expect(loginA.json().user.mustChangePassword).toBe(true);
    mmAToken = loginA.json().token;

    const loginB = await loginAs('li_mm', mmBPassword);
    expect(loginB.statusCode).toBe(200);
    mmBToken = loginB.json().token;

    // Prevent disabling own admin account
    const meRes = await created.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const adminId = meRes.json().user.id;
    const disableSelf = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/matchmakers/${adminId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { isActive: false },
    });
    expect(disableSelf.statusCode).toBe(400);
    expect(disableSelf.json().code).toBe('CANNOT_DISABLE_SELF');
  });

  it('allows matchmaker A to customize formConfig and enforces max 15 extraFields', async () => {
    // Reject 16 extra fields
    const tooMany = Array.from({ length: 16 }, (_, i) => ({
      id: `ef_${i + 1}`,
      label: `问题${i + 1}`,
      type: 'text',
      required: false,
    }));
    const badRes = await created.app.inject({
      method: 'PUT',
      url: '/api/matchmaker/form-config',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        formConfig: {
          title: '张老师专属登记表',
          subtitle: '高端一对一相亲',
          intro: '欢迎填写',
          contactWechat: 'zhang_wx_888',
          themeColor: '#e11d48',
          privacyNotice: '严格保密',
          extraFields: tooMany,
        },
      },
    });
    expect(badRes.statusCode).toBe(400);

    // Valid config update
    const okRes = await created.app.inject({
      method: 'PUT',
      url: '/api/matchmaker/form-config',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        formConfig: {
          title: '张老师专属登记表',
          subtitle: '高端一对一相亲',
          intro: '欢迎认真填写',
          contactWechat: 'zhang_wx_888',
          themeColor: '#db2777',
          privacyNotice: '资料仅张老师可见',
          extraFields: [
            {
              id: 'ef_house',
              label: '购房情况',
              type: 'select',
              required: true,
              options: ['已购房无贷', '已购房有贷', '暂未购房'],
            },
          ],
        },
      },
    });
    expect(okRes.statusCode).toBe(200);

    // Public form reflects updated config
    const pubRes = await created.app.inject({
      method: 'GET',
      url: `/api/public/form/${mmAQr}`,
    });
    expect(pubRes.statusCode).toBe(200);
    const pubData = pubRes.json();
    expect(pubData.available).toBe(true);
    expect(pubData.formConfig.title).toBe('张老师专属登记表');
    expect(pubData.formConfig.contactWechat).toBe('zhang_wx_888');
    expect(pubData.formConfig.extraFields).toHaveLength(1);
    expect(pubData.uploadBlocked).toBe(false);
  });

  it('handles photo upload (WebP compression), invalid image rejection, ID validation, and public submit', async () => {
    // Reject non-image buffer
    const fakeMp = buildMultipart('file', 'evil.png', 'image/png', Buffer.from('not an image'));
    const badImgRes = await created.app.inject({
      method: 'POST',
      url: '/api/public/upload-photo',
      headers: { 'content-type': `multipart/form-data; boundary=${fakeMp.boundary}` },
      payload: fakeMp.payload,
    });
    expect(badImgRes.statusCode).toBe(400);

    // Upload valid real PNG generated via sharp
    const pngBuf = await sharp({
      create: { width: 800, height: 600, channels: 3, background: { r: 225, g: 29, b: 72 } },
    })
      .png()
      .toBuffer();
    const mp = buildMultipart('file', 'photo.png', 'image/png', pngBuf);
    const uploadRes = await created.app.inject({
      method: 'POST',
      url: '/api/public/upload-photo',
      headers: { 'content-type': `multipart/form-data; boundary=${mp.boundary}` },
      payload: mp.payload,
    });
    expect(uploadRes.statusCode).toBe(200);
    const uploaded = uploadRes.json() as {
      photoId: string;
      uploadToken: string;
      previewDataUrl: string;
      sizeBytes: number;
    };
    expect(uploaded.photoId).toBeTruthy();
    expect(uploaded.uploadToken).toBeTruthy();
    expect(uploaded.previewDataUrl.startsWith('data:image/webp;base64,')).toBe(true);
    expect(uploaded.sizeBytes).toBeGreaterThan(0);
    sub1PhotoId = uploaded.photoId;

    // Invalid ID card must fail (flip check digit programmatically)
    const wrongCheck = client1IdCard[17] === '0' ? '1' : '0';
    const invalidIdCard = `${client1IdCard.slice(0, 17)}${wrongCheck}`;
    const badCap = await getCaptchaSolution('/api/public/captcha');
    const badSubmit = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mmAQr}`,
      payload: {
        captchaId: badCap.captchaId,
        captchaCode: badCap.captchaCode,
        privacyAccepted: true,
        fullName: '王小明',
        gender: 'male',
        phone: client1Phone,
        idCard: invalidIdCard,
        extraAnswers: [{ id: 'ef_house', label: '购房情况', type: 'select', value: '已购房无贷' }],
      },
    });
    expect(badSubmit.statusCode).toBe(400);
    expect(badSubmit.json().code).toBe('INVALID_ID_CARD');

    // Valid submit with ID card (omitting birthYear/birthDate -> auto-filled!) + photo
    const okCap = await getCaptchaSolution('/api/public/captcha');
    const okSubmit = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mmAQr}`,
      payload: {
        captchaId: okCap.captchaId,
        captchaCode: okCap.captchaCode,
        privacyAccepted: true,
        fullName: '王小明',
        gender: 'male',
        phone: client1Phone,
        wechat: 'wx_wangxm',
        idCard: client1IdCard,
        heightCm: 178,
        weightKg: 70,
        education: '本科',
        occupation: '软件工程师',
        annualIncome: '20-50万',
        maritalStatus: '未婚',
        city: '北京',
        partnerExpectation: '善良真诚',
        extraAnswers: [{ id: 'ef_house', label: '购房情况', type: 'select', value: '已购房无贷' }],
        photos: [{ photoId: uploaded.photoId, uploadToken: uploaded.uploadToken }],
      },
    });
    expect(okSubmit.statusCode).toBe(201);
    const submitData = okSubmit.json();
    expect(submitData.ok).toBe(true);
    expect(submitData.matchmakerName).toBe('张老师');
    expect(submitData.contactWechat).toBe('zhang_wx_888');
    sub1Id = submitData.submissionId;
  });

  it('enforces strict RBAC isolation between matchmakers and admin', async () => {
    // Matchmaker CANNOT access admin routes -> 403
    const adminDashByMm = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(adminDashByMm.statusCode).toBe(403);

    // Matchmaker B CANNOT see Matchmaker A's submission in list
    const listB = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/submissions',
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(listB.statusCode).toBe(200);
    expect(listB.json().total).toBe(0);

    // Matchmaker B CANNOT view detail, reveal PII, patch, or view photo of Matchmaker A's client -> 403
    const detailB = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${sub1Id}`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(detailB.statusCode).toBe(403);

    const revealB = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/reveal`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(revealB.statusCode).toBe(403);

    const photoB = await created.app.inject({
      method: 'GET',
      url: `/api/media/${sub1PhotoId}?type=thumb`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(photoB.statusCode).toBe(403);

    // Unauthenticated media access -> 401
    const photoAnon = await created.app.inject({
      method: 'GET',
      url: `/api/media/${sub1PhotoId}?type=thumb`,
    });
    expect(photoAnon.statusCode).toBe(401);

    // Matchmaker A CAN view detail (masked), reveal plaintext, view WebP photo, update status (except settled)
    const detailA = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${sub1Id}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(detailA.statusCode).toBe(200);
    const subDetail = detailA.json();
    expect(subDetail.phoneMasked).toBe('138****8001');
    expect(subDetail.idCardMasked).toMatch(/^110101\*\*\*\*\*\*\*\*/);
    expect(subDetail.idCardVerifiedFormat).toBe(true);
    expect(subDetail.idCardRegion).toBe('北京市');
    expect(subDetail.birthDate).toBe('1993-04-15');
    expect(subDetail.birthYear).toBe(1993);
    expect(subDetail.photos).toHaveLength(1);

    const revealA = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${sub1Id}/reveal`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(revealA.statusCode).toBe(200);
    expect(revealA.json().phone).toBe(client1Phone);
    expect(revealA.json().idCard).toBe(client1IdCard);

    const photoA = await created.app.inject({
      method: 'GET',
      url: `/api/media/${sub1PhotoId}?type=orig`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(photoA.statusCode).toBe(200);
    expect(photoA.headers['content-type']).toBe('image/webp');
    expect(photoA.rawPayload.subarray(0, 4).toString('ascii')).toBe('RIFF');

    // Matchmaker A cannot self-set status to 'settled' -> 403
    const settleByMm = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/submissions/${sub1Id}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { status: 'settled' },
    });
    expect(settleByMm.statusCode).toBe(403);

    // Matchmaker A can update to 'deal' with note
    const dealByMm = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/submissions/${sub1Id}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { status: 'deal', matchmakerNote: '已安排线下见面并签约' },
    });
    expect(dealByMm.statusCode).toBe(200);
    expect(dealByMm.json().item.status).toBe('deal');

    // Admin CAN mark settled
    const settleByAdmin = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${sub1Id}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'settled', adminNote: '本月已结提成' },
    });
    expect(settleByAdmin.statusCode).toBe(200);
    expect(settleByAdmin.json().item.status).toBe('settled');
  });

  it('enforces 90-day protection period collision locking and expired rebinding', async () => {
    // Client 1 scans Matchmaker B's QR within 90 days -> MUST stay owned by Matchmaker A!
    const cap1 = await getCaptchaSolution('/api/public/captcha');
    const colRes = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mmBQr}`,
      payload: {
        captchaId: cap1.captchaId,
        captchaCode: cap1.captchaCode,
        privacyAccepted: true,
        fullName: '王小明',
        gender: 'male',
        phone: client1Phone,
        city: '北京',
      },
    });
    expect(colRes.statusCode).toBe(201);
    const colSubId = colRes.json().submissionId;

    const adminDetail = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions/${colSubId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminDetail.statusCode).toBe(200);
    const colItem = adminDetail.json();
    expect(colItem.isCollision).toBe(true);
    expect(colItem.ownerMatchmakerId).toBe(mmAId);
    expect(colItem.sourceMatchmakerId).toBe(mmBId);
    expect(colItem.collisionNote).toContain('张老师');
    expect(colItem.ownershipLogs.some((l: { action: string }) => l.action === 'collision_locked')).toBe(true);

    // Same client using a DIFFERENT phone but SAME ID card scans Matchmaker B -> STILL locked to A!
    const capIdCol = await getCaptchaSolution('/api/public/captcha');
    const idColRes = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mmBQr}`,
      payload: {
        captchaId: capIdCol.captchaId,
        captchaCode: capIdCol.captchaCode,
        privacyAccepted: true,
        fullName: '王小明',
        gender: 'male',
        phone: '13800138999',
        idCard: client1IdCard,
        city: '北京',
      },
    });
    expect(idColRes.statusCode).toBe(201);
    const idColDetail = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions/${idColRes.json().submissionId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(idColDetail.json().isCollision).toBe(true);
    expect(idColDetail.json().ownerMatchmakerId).toBe(mmAId);

    // Verify admin dashboard, matchmaker overview, and exact phone/ID keyword search
    const dashRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json().summary.totalSubmissions).toBeGreaterThanOrEqual(3);
    expect(dashRes.json().matchmakerStats.length).toBeGreaterThanOrEqual(2);

    const mmOverview = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(mmOverview.statusCode).toBe(200);
    expect(mmOverview.json().totalCount).toBeGreaterThanOrEqual(3);
    expect(mmOverview.json().collisionCount).toBeGreaterThanOrEqual(2);

    const searchByPhone = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions?keyword=${client1Phone}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(searchByPhone.statusCode).toBe(200);
    expect(searchByPhone.json().total).toBeGreaterThanOrEqual(2);

    // Expire fingerprint lock to past date -> scanning Matchmaker B now rebinds to B!
    const pastIso = '2020-01-01T00:00:00.000Z';
    created.ctx.db
      .prepare(`UPDATE attribution_fingerprints SET locked_until = ?`)
      .run(pastIso);

    const cap2 = await getCaptchaSolution('/api/public/captcha');
    const rebindRes = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mmBQr}`,
      payload: {
        captchaId: cap2.captchaId,
        captchaCode: cap2.captchaCode,
        privacyAccepted: true,
        fullName: '王小明',
        gender: 'male',
        phone: client1Phone,
        city: '北京',
      },
    });
    expect(rebindRes.statusCode).toBe(201);
    const rebindSubId = rebindRes.json().submissionId;

    const rebindDetail = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions/${rebindSubId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(rebindDetail.json().isCollision).toBe(false);
    expect(rebindDetail.json().ownerMatchmakerId).toBe(mmBId);
    expect(
      rebindDetail.json().ownershipLogs.some((l: { action: string }) => l.action === 'expired_rebind')
    ).toBe(true);

    // Admin manual reassign back to Matchmaker A
    const reassignRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${rebindSubId}/reassign`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        toMatchmakerId: mmAId,
        reason: '经老板核实，原客户由张老师持续跟进',
        refreshProtection: true,
      },
    });
    expect(reassignRes.statusCode).toBe(200);
    expect(reassignRes.json().item.ownerMatchmakerId).toBe(mmAId);
    expect(
      reassignRes
        .json()
        .item.ownershipLogs.some((l: { action: string }) => l.action === 'admin_reassign')
    ).toBe(true);
  });

  it('handles disabled QR policies (fallback_admin and reject)', async () => {
    // Disable Matchmaker B
    const disableB = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/matchmakers/${mmBId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { isActive: false },
    });
    expect(disableB.statusCode).toBe(200);

    // Default policy is fallback_admin -> form available & submit falls back to admin
    const formRes1 = await created.app.inject({ method: 'GET', url: `/api/public/form/${mmBQr}` });
    expect(formRes1.statusCode).toBe(200);
    expect(formRes1.json().available).toBe(true);

    const capFb = await getCaptchaSolution('/api/public/captcha');
    const fbSub = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mmBQr}`,
      payload: {
        captchaId: capFb.captchaId,
        captchaCode: capFb.captchaCode,
        privacyAccepted: true,
        fullName: '公海客户',
        gender: 'female',
        phone: '13911112222',
      },
    });
    expect(fbSub.statusCode).toBe(201);
    const fbDetail = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions/${fbSub.json().submissionId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(fbDetail.json().collisionNote).toContain('自动转入公海');

    // Switch policy to 'reject'
    const setReject = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { disabledQrPolicy: 'reject' },
    });
    expect(setReject.statusCode).toBe(200);
    expect(setReject.json().disabledQrPolicy).toBe('reject');

    const formRes2 = await created.app.inject({ method: 'GET', url: `/api/public/form/${mmBQr}` });
    expect(formRes2.statusCode).toBe(200);
    expect(formRes2.json().available).toBe(false);

    const capRej = await getCaptchaSolution('/api/public/captcha');
    const rejSub = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mmBQr}`,
      payload: {
        captchaId: capRej.captchaId,
        captchaCode: capRej.captchaCode,
        privacyAccepted: true,
        fullName: '被拒客户',
        gender: 'female',
        phone: '13922223333',
      },
    });
    expect(rejSub.statusCode).toBe(403);
    expect(rejSub.json().code).toBe('QR_DISABLED');

    // Re-enable Matchmaker B for subsequent tests
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/matchmakers/${mmBId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { isActive: true },
    });
  });

  it('exports valid ZIP archive with customers.xlsx and photos', async () => {
    const expRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/export?includePhotos=true',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(expRes.statusCode).toBe(200);
    expect(expRes.headers['content-type']).toBe('application/zip');
    expect(expRes.headers['content-disposition']).toContain('hongniang-export-');

    const buf = expRes.rawPayload;
    // PK\x03\x04 ZIP magic header
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    expect(buf[2]).toBe(0x03);
    expect(buf[3]).toBe(0x04);
    // Contains customers.xlsx filename inside central directory
    expect(buf.includes(Buffer.from('customers.xlsx'))).toBe(true);
    expect(buf.includes(Buffer.from('1.webp'))).toBe(true);
  });

  it('cleans up old records/photos with admin password verification while PRESERVING fingerprints', async () => {
    // Backdate sub1 to 2025-01-10 so cleanup before 2025-06-01 removes it & its photo
    created.ctx.db
      .prepare(`UPDATE submissions SET created_at = '2025-01-10T10:00:00.000Z' WHERE id = ?`)
      .run(sub1Id);

    // Wrong admin password -> 403
    const badClean = await created.app.inject({
      method: 'POST',
      url: '/api/admin/storage/cleanup',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        beforeDate: '2025-06-01',
        adminPassword: 'NotTheRealPassword',
        deleteRecords: true,
      },
    });
    expect(badClean.statusCode).toBe(403);
    expect(badClean.json().code).toBe('INVALID_ADMIN_PASSWORD');

    // Correct admin password -> deletes sub1 & its photo, preserves attribution_fingerprints!
    const okClean = await created.app.inject({
      method: 'POST',
      url: '/api/admin/storage/cleanup',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        beforeDate: '2025-06-01',
        adminPassword,
        deleteRecords: true,
      },
    });
    expect(okClean.statusCode).toBe(200);
    const cleanData = okClean.json();
    expect(cleanData.ok).toBe(true);
    expect(cleanData.deletedSubmissions).toBe(1);
    expect(cleanData.deletedPhotos).toBe(1);
    expect(cleanData.storage.totalFingerprints).toBeGreaterThanOrEqual(2);

    // Verify sub1 photo is gone from /api/media
    const gonePhoto = await created.app.inject({
      method: 'GET',
      url: `/api/media/${sub1PhotoId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(gonePhoto.statusCode).toBe(404);

    // Verify attribution_fingerprint STILL protects client1 for Matchmaker A!
    const capAfterClean = await getCaptchaSolution('/api/public/captcha');
    const postCleanSub = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${mmBQr}`,
      payload: {
        captchaId: capAfterClean.captchaId,
        captchaCode: capAfterClean.captchaCode,
        privacyAccepted: true,
        fullName: '王小明',
        gender: 'male',
        phone: client1Phone,
      },
    });
    expect(postCleanSub.statusCode).toBe(201);
    const checkDetail = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions/${postCleanSub.json().submissionId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(checkDetail.json().isCollision).toBe(true);
    expect(checkDetail.json().ownerMatchmakerId).toBe(mmAId);
  });

  it('blocks new photo uploads with 507 STORAGE_FULL_BLOCKED when disk usage >= 95%', async () => {
    const blockedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-blocked-'));
    const blockedApp = await createApp({
      nodeEnv: 'test',
      dataDir: blockedDir,
      storageQuotaGb: 40,
      simulatedStorageUsagePercent: 96.5,
      bcryptRounds: 4,
      disableRateLimit: true,
    });

    try {
      const adminRow = blockedApp.ctx.db
        .prepare(`SELECT qr_code FROM users WHERE role = 'admin' LIMIT 1`)
        .get() as { qr_code: string };

      const formRes = await blockedApp.app.inject({
        method: 'GET',
        url: `/api/public/form/${adminRow.qr_code}`,
      });
      expect(formRes.statusCode).toBe(200);
      expect(formRes.json().uploadBlocked).toBe(true);

      const pngBuf = await sharp({
        create: { width: 100, height: 100, channels: 3, background: { r: 0, g: 128, b: 255 } },
      })
        .png()
        .toBuffer();
      const mp = buildMultipart('file', 'small.png', 'image/png', pngBuf);

      const uploadRes = await blockedApp.app.inject({
        method: 'POST',
        url: '/api/public/upload-photo',
        headers: { 'content-type': `multipart/form-data; boundary=${mp.boundary}` },
        payload: mp.payload,
      });
      expect(uploadRes.statusCode).toBe(507);
      expect(uploadRes.json().code).toBe('STORAGE_FULL_BLOCKED');
    } finally {
      await blockedApp.app.close();
      fs.rmSync(blockedDir, { recursive: true, force: true });
    }
  });
});
