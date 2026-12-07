import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import {
  checkProductionLaunchSeal,
  createLaunchAdminAndSeal,
  getSealFilePath,
  PRE_LAUNCH_WIPE_TABLES,
  validateNewAdminUsername,
  wipeAllPreLaunchData,
} from '../services/goLiveReset.js';

const tempDirs: string[] = [];

function makeTempEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-golive-test-'));
  tempDirs.push(dir);
  const dataDir = path.join(dir, 'data');
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  return createConfig({
    nodeEnv: 'test',
    dataDir,
    dbPath: path.join(dataDir, 'hongniang.db'),
    uploadsDir,
    publicBaseUrl: 'https://xiao.uno',
    initAdminUsername: 'old_admin',
    initAdminPassword: 'OldAdmin@Password1',
    initAdminName: '测试旧总管',
    bcryptRounds: 4,
    disableRateLimit: true,
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      // Restore write permission on read-only seal file before cleanup
      const seal = path.join(dir, 'data', '.production_live.seal');
      if (fs.existsSync(seal)) fs.chmodSync(seal, 0o666);
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
});

async function loginStaff(created: CreatedApp, username: string, password: string) {
  const capRes = await created.app.inject({ method: 'GET', url: '/api/auth/captcha' });
  const { captchaId } = capRes.json() as { captchaId: string };
  const captchaCode = created.ctx.captcha.getCodeForTest(captchaId)!;
  return created.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password, captchaId, captchaCode },
  });
}

describe('Pre-Launch One-Time Go-Live Reset & Irreversible Dual Seal', () => {
  it('validates new admin username rules strictly', () => {
    expect(validateNewAdminUsername('').valid).toBe(false);
    expect(validateNewAdminUsername('ab').valid).toBe(false);
    expect(validateNewAdminUsername('admin name').valid).toBe(false);
    expect(validateNewAdminUsername('_badstart').valid).toBe(false);
    expect(validateNewAdminUsername('boss_2026').valid).toBe(true);
    expect(validateNewAdminUsername('admin.main-1').valid).toBe(true);
  });

  it('wipes all 18 business tables, matchmakers, old admin, uploads & robot configs, creates sole new admin (mustChangePassword=1), and permanently locks re-execution via dual seals', async () => {
    const config = makeTempEnv();
    const created = await createApp(config);
    const { app } = created;

    // 1. Seed rich test data: login as old admin, create matchmaker, configure robot webhook, create guest + upload file + board post
    const loginRes = await loginStaff(created, 'old_admin', 'OldAdmin@Password1');
    expect(loginRes.statusCode).toBe(200);
    const oldToken = (loginRes.json() as { token: string }).token;

    const mmRes = await app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${oldToken}` },
      payload: {
        username: 'mm_test_1',
        displayName: '测试红娘小王',
        phone: '13900001111',
        region: '北京·朝阳',
        note: '测试数据',
      },
    });
    expect(mmRes.statusCode).toBe(201);
    const mmId = (mmRes.json() as { user: { id: number } }).user.id;

    // Configure webhook & daily digest & banned words
    const settingsRes = await app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${oldToken}` },
      payload: {
        webhookEnabled: true,
        webhookType: 'dingtalk',
        webhookUrl: 'http://127.0.0.1:9999/mock-robot',
        dailyDigestEnabled: true,
        dailyDigestHour: 8,
        boardBannedWords: '测试违禁词1,测试违禁词2',
        vipQuarterQuota: 5,
      },
    });
    expect(settingsRes.statusCode).toBe(200);

    // Quick-create a test customer
    const guestRes = await app.inject({
      method: 'POST',
      url: '/api/admin/submissions/quick-create',
      headers: { authorization: `Bearer ${oldToken}` },
      payload: {
        fullName: '测试嘉宾甲',
        gender: 'female',
        phone: '13812345678',
        ownerMatchmakerId: mmId,
      },
    });
    expect(guestRes.statusCode).toBe(201);

    // Write fake uploaded photo files into uploadsDir
    const subUploadDir = path.join(config.uploadsDir, '2026-12');
    fs.mkdirSync(subUploadDir, { recursive: true });
    fs.writeFileSync(path.join(subUploadDir, 'test-photo.webp'), 'fake-webp-bytes');
    fs.writeFileSync(path.join(config.uploadsDir, 'stray.webp'), 'stray');

    // Close app/db before running CLI reset (mirrors systemd stop in production)
    await app.close();

    // Verify pre-launch status is NOT locked yet
    const preStatus = checkProductionLaunchSeal(config.dbPath, config.dataDir);
    expect(preStatus.launched).toBe(false);
    expect(preStatus.source).toBe('none');

    // 2. Execute Phase 1 (wipe) & Phase 2 (create new admin + dual seal)
    const wipeSummary = wipeAllPreLaunchData(config);
    expect(wipeSummary.wipedTables.length).toBe(PRE_LAUNCH_WIPE_TABLES.length);
    expect(wipeSummary.totalDeletedRows).toBeGreaterThanOrEqual(4); // 2 users + 1 submission + fingerprints/logs
    expect(wipeSummary.deletedUploadEntries).toBe(2);
    expect(fs.readdirSync(config.uploadsDir)).toEqual([]);

    const launchRes = await createLaunchAdminAndSeal({
      config,
      adminUsername: 'founder_boss',
      adminDisplayName: '平台总管',
    });
    expect(launchRes.adminUsername).toBe('founder_boss');
    expect(launchRes.adminDisplayName).toBe('平台总管');
    expect(launchRes.generatedPassword.length).toBe(14);
    expect(launchRes.adminQrCode.length).toBe(8);
    expect(fs.existsSync(getSealFilePath(config.dataDir))).toBe(true);

    // 3. Verify dual seal status is permanently locked
    const postStatus = checkProductionLaunchSeal(config.dbPath, config.dataDir);
    expect(postStatus.launched).toBe(true);
    expect(postStatus.source).toBe('both');
    expect(postStatus.adminUsername).toBe('founder_boss');

    // 4. Verify re-running wipe OR finalize is STRICTLY REFUSED
    expect(() => wipeAllPreLaunchData(config)).toThrow(/永久锁定/);
    await expect(
      createLaunchAdminAndSeal({ config, adminUsername: 'attacker_admin' })
    ).rejects.toThrow(/永久锁定/);

    // 5. Even if filesystem seal were deleted, SQLite DB seal STILL blocks re-execution
    const sealPath = getSealFilePath(config.dataDir);
    fs.chmodSync(sealPath, 0o666);
    fs.unlinkSync(sealPath);
    const dbOnlyStatus = checkProductionLaunchSeal(config.dbPath, config.dataDir);
    expect(dbOnlyStatus.launched).toBe(true);
    expect(dbOnlyStatus.source).toBe('database');
    expect(() => wipeAllPreLaunchData(config)).toThrow(/永久锁定/);

    // 6. Boot app after go-live and verify:
    //    - Old admin & matchmaker cannot log in
    //    - Brand-new admin logs in with generated random password and MUST change password
    //    - Zero customers, zero matchmakers, webhook/robot/digest/bannedWords all cleared
    //    - Tuned business setting (vipQuarterQuota = 5) preserved
    const liveCreated = await createApp(config);
    const { app: liveApp } = liveCreated;
    try {
      const oldLoginAttempt = await loginStaff(liveCreated, 'old_admin', 'OldAdmin@Password1');
      expect(oldLoginAttempt.statusCode).toBe(401);

      const newLoginRes = await loginStaff(
        liveCreated,
        'founder_boss',
        launchRes.generatedPassword
      );
      expect(newLoginRes.statusCode).toBe(200);
      const newLoginBody = newLoginRes.json() as {
        token: string;
        user: { username: string; displayName: string; role: string; mustChangePassword: boolean };
      };
      expect(newLoginBody.user.username).toBe('founder_boss');
      expect(newLoginBody.user.displayName).toBe('平台总管');
      expect(newLoginBody.user.role).toBe('admin');
      expect(newLoginBody.user.mustChangePassword).toBe(true);

      // Verify clean empty customers & matchmakers
      const subsRes = await liveApp.inject({
        method: 'GET',
        url: '/api/admin/submissions',
        headers: { authorization: `Bearer ${newLoginBody.token}` },
      });
      expect(subsRes.statusCode).toBe(200);
      expect((subsRes.json() as { total: number }).total).toBe(0);

      const mmsRes = await liveApp.inject({
        method: 'GET',
        url: '/api/admin/matchmakers',
        headers: { authorization: `Bearer ${newLoginBody.token}` },
      });
      expect(mmsRes.statusCode).toBe(200);
      const mmsItems = (mmsRes.json() as { items: Array<{ username: string; role: string }> }).items;
      expect(mmsItems.length).toBe(1);
      expect(mmsItems[0].username).toBe('founder_boss');
      expect(mmsItems[0].role).toBe('admin');

      // Verify robot/webhook/digest/bannedWords all wiped clean
      const liveSettingsRes = await liveApp.inject({
        method: 'GET',
        url: '/api/admin/settings',
        headers: { authorization: `Bearer ${newLoginBody.token}` },
      });
      expect(liveSettingsRes.statusCode).toBe(200);
      const s = liveSettingsRes.json() as {
        webhookEnabled: boolean;
        webhookUrl: string;
        dailyDigestEnabled: boolean;
        boardBannedWords: string;
        vipQuarterQuota: number;
      };
      expect(s.webhookEnabled).toBe(false);
      expect(s.webhookUrl).toBe('');
      expect(s.dailyDigestEnabled).toBe(false);
      expect(s.boardBannedWords).toBe('');
      expect(s.vipQuarterQuota).toBe(5);

      // Verify admin can immediately change password on first login
      const changePwdRes = await liveApp.inject({
        method: 'POST',
        url: '/api/auth/change-password',
        headers: { authorization: `Bearer ${newLoginBody.token}` },
        payload: {
          oldPassword: launchRes.generatedPassword,
          newPassword: 'MyOwnSecret@2026',
        },
      });
      expect(changePwdRes.statusCode).toBe(200);

      const reloginRes = await loginStaff(liveCreated, 'founder_boss', 'MyOwnSecret@2026');
      expect(reloginRes.statusCode).toBe(200);
      expect(
        (reloginRes.json() as { user: { mustChangePassword: boolean } }).user.mustChangePassword
      ).toBe(false);
    } finally {
      await liveApp.close();
    }
  });
});
