import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createConfig } from '../config.js';
import {
  checkProductionLaunchSeal,
  createLaunchAdminAndSeal,
  validateNewAdminDisplayName,
  validateNewAdminUsername,
  wipeAllPreLaunchData,
} from '../services/goLiveReset.js';

const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

function printLockedAndExit(launchedAt: string, source: string, adminUsername: string): never {
  console.error('');
  console.error(`${RED}${BOLD}========================================================================${RESET}`);
  console.error(`${RED}${BOLD}  [禁止执行] 系统已处于「正式上线」锁定状态，全线清理脚本已永久失效！${RESET}`);
  console.error(`${RED}${BOLD}========================================================================${RESET}`);
  console.error(`  上线封签时间：${launchedAt || '未知'}`);
  if (adminUsername) {
    console.error(`  上线初始总管：${adminUsername}`);
  }
  console.error(`  生效锁定来源：${source}`);
  console.error('  安全策略说明：本脚本仅允许在上线前执行一次，上线状态不可通过任何界面、');
  console.error('                接口或配置文件关闭，禁止对已上线生产库执行全线清理。');
  console.error('');
  process.exit(1);
}

async function promptForNewAdmin(
  rl: readline.Interface
): Promise<{ username: string; displayName: string }> {
  console.log(`${CYAN}${BOLD}------------------------------------------------------------------------${RESET}`);
  console.log(`${CYAN}${BOLD}  下一步：创建正式上线的唯一总管理员账号${RESET}`);
  console.log(`${CYAN}${BOLD}------------------------------------------------------------------------${RESET}`);

  let username = '';
  while (!username) {
    const raw = await rl.question(
      `${BOLD}请输入新的总管理员登录账号${RESET}（3~32位，字母/数字开头，如 boss_admin）：`
    );
    const check = validateNewAdminUsername(raw);
    if (!check.valid) {
      console.log(`${RED}  × ${check.error}，请重新输入。${RESET}`);
      continue;
    }
    const confirm = (
      await rl.question(`请再次确认管理员登录账号「${BOLD}${check.value}${RESET}」？(输入 y 确认 / 回车重填)：`)
    )
      .trim()
      .toLowerCase();
    if (confirm === 'y' || confirm === 'yes') {
      username = check.value;
    } else {
      console.log(`${YELLOW}  已取消该输入，请重新填写登录账号。${RESET}`);
    }
  }

  const rawDisplay = await rl.question(
    `${BOLD}请输入管理员显示名称${RESET}（直接回车默认「总管理员」）：`
  );
  const displayName = validateNewAdminDisplayName(rawDisplay);

  return { username, displayName };
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has('--check-only');
  const confirmedByWrapper = args.has('--confirmed-by-wrapper');

  // Deliberately NO --force, NO --unlock, NO env bypass!
  const config = createConfig();
  const sealStatus = checkProductionLaunchSeal(config.dbPath, config.dataDir);

  if (sealStatus.launched) {
    printLockedAndExit(sealStatus.launchedAt, sealStatus.source, sealStatus.adminUsername);
  }

  if (checkOnly) {
    console.log('[pre-launch] 状态校验通过：系统尚未上线，可执行上线前一次性全线清理。');
    process.exit(0);
  }

  if (!input.isTTY || !output.isTTY) {
    console.error(`${RED}[拒绝执行] 本脚本必须在交互式命令行终端中由本人手动执行。${RESET}`);
    process.exit(1);
  }

  const rl = readline.createInterface({ input, output });
  let wipeCompleted = false;

  const onSigInt = () => {
    if (wipeCompleted) {
      console.log(
        `\n${YELLOW}[注意] 测试数据已清空，尚未创建新总管理员。请完成新管理员账号设置后再退出！${RESET}`
      );
      return;
    }
    console.log(`\n${YELLOW}已中止操作，未对任何数据做修改。${RESET}`);
    rl.close();
    process.exit(130);
  };
  process.on('SIGINT', onSigInt);

  try {
    if (!confirmedByWrapper) {
      console.log('');
      console.log(`${YELLOW}${BOLD}========================================================================${RESET}`);
      console.log(`${YELLOW}${BOLD}  「非诚勿扰婚恋」上线前一次性全线清理 & 正式上线激活向导${RESET}`);
      console.log(`${YELLOW}${BOLD}========================================================================${RESET}`);
      console.log('  本操作将彻底清除以下全部测试期数据，并在完成后永久锁定本脚本：');
      console.log('    1) 全部客户档案、上传生活照、跟进记录、防撞单指纹与归属流水');
      console.log('    2) 全部牵线意向、心动、访客、喜报、VIP流水、留言墙、拉黑与举报记录');
      console.log('    3) 全部红娘账号及全部旧总管理员账号');
      console.log('    4) 全部群机器人 Webhook 地址/开关、每日早报配置与测试期敏感词库');
      console.log('');
      const answer = (
        await rl.question(`如确认立即清空全部测试数据并开启正式上线，请输入 ${BOLD}GO-LIVE${RESET}：`)
      ).trim();
      if (answer !== 'GO-LIVE') {
        console.log(`${YELLOW}输入不匹配，已安全取消，未修改任何数据。${RESET}`);
        process.exit(0);
      }
    }

    console.log('');
    console.log(`${CYAN}[1/3] 正在全线清理全部测试数据、红娘、旧管理员、上传照片与机器人配置...${RESET}`);
    const wipeSummary = wipeAllPreLaunchData(config);
    wipeCompleted = true;

    console.log(
      `${GREEN}  ✓ 已清空 ${wipeSummary.wipedTables.length} 张业务与账号表（共清除 ${wipeSummary.totalDeletedRows} 条记录）${RESET}`
    );
    console.log(
      `${GREEN}  ✓ 已清除上传照片目录条目：${wipeSummary.deletedUploadEntries} 项${RESET}`
    );
    console.log(
      `${GREEN}  ✓ 已清空群机器人 Webhook、定时早报及敏感词配置：${wipeSummary.resetRobotKeysCount} 项${RESET}`
    );
    console.log('');

    console.log(`${CYAN}[2/3] 请设置正式上线后的全新总管理员账号：${RESET}`);
    const { username, displayName } = await promptForNewAdmin(rl);

    console.log('');
    console.log(`${CYAN}[3/3] 正在创建新总管理员、生成随机强密码并写入永久上线封签...${RESET}`);
    const finalized = await createLaunchAdminAndSeal({
      config,
      adminUsername: username,
      adminDisplayName: displayName,
    });

    console.log('');
    console.log(`${GREEN}${BOLD}========================================================================${RESET}`);
    console.log(`${GREEN}${BOLD}  恭喜！全线清理完毕，系统已正式开启上线并永久锁定清理脚本${RESET}`);
    console.log(`${GREEN}${BOLD}========================================================================${RESET}`);
    console.log(`  正式上线时间  ：${finalized.launchedAt}`);
    console.log(`  后台登录地址  ：${BOLD}${finalized.loginUrl}${RESET}`);
    console.log(`  新总管登录账号：${BOLD}${GREEN}${finalized.adminUsername}${RESET}（显示名：${finalized.adminDisplayName}）`);
    console.log(`  一次性随机密码：${BOLD}${YELLOW}${finalized.generatedPassword}${RESET}`);
    console.log(`  全新公海登记表：${finalized.publicFormUrl}（专属码：${finalized.adminQrCode}）`);
    console.log(`  永久上线封签  ：${finalized.sealPath}`);
    console.log(`${YELLOW}  * 安全提醒：该随机密码仅在本次终端显示一次，不会写入日志；${RESET}`);
    console.log(`${YELLOW}              首次登录后台将强制弹出「修改密码」窗口，请立即改为您的专属密码。${RESET}`);
    console.log(`${GREEN}${BOLD}========================================================================${RESET}`);
    console.log('');
  } finally {
    process.off('SIGINT', onSigInt);
    rl.close();
  }
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`${RED}[错误] ${msg}${RESET}`);
  process.exit(1);
});
