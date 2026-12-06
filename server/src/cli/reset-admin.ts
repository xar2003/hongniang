import { createConfig } from '../config.js';
import { initDatabase } from '../db/index.js';
import type { UserRow } from '../types.js';
import { hashPassword } from '../utils/crypto.js';

async function main(): Promise<void> {
  const [, , rawUsername, rawPassword] = process.argv;
  const username = (rawUsername || '').trim();
  const newPassword = rawPassword || '';

  if (!username || !newPassword) {
    console.error('用法: npx tsx src/cli/reset-admin.ts <username> <newPassword>');
    console.error('  或: node dist/cli/reset-admin.js <username> <newPassword>');
    process.exit(1);
  }

  if (newPassword.length < 6 || newPassword.length > 64) {
    console.error('错误: 新密码长度必须在 6~64 位之间。');
    process.exit(1);
  }

  const config = createConfig();
  const db = await initDatabase(config);

  try {
    const user = db
      .prepare(`SELECT * FROM users WHERE username = ?`)
      .get(username) as UserRow | undefined;

    if (!user) {
      console.error(`错误: 未找到账号「${username}」。`);
      process.exit(1);
    }

    const passwordHash = await hashPassword(newPassword, config.bcryptRounds);
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE users
       SET password_hash = ?, is_active = 1, must_change_password = 0, updated_at = ?
       WHERE id = ?`
    ).run(passwordHash, now, Number(user.id));

    console.log(
      `已成功重置账号「${user.username}」（角色: ${user.role}，姓名: ${user.display_name}）的密码并确保账号处于启用状态。`
    );
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error('重置密码失败:', err);
  process.exit(1);
});
