import type {
  DailyDigestSummary,
  StorageAlertLevel,
  WebhookType,
} from '../types.js';

export const VALID_WEBHOOK_TYPES = new Set<WebhookType>([
  'wecom',
  'dingtalk',
  'feishu',
  'custom',
]);

export interface SubmissionWebhookPayload {
  orgName: string;
  submissionId: number;
  guestCode?: string;
  fullName: string;
  gender: 'male' | 'female';
  age: number | null;
  city: string;
  phoneMasked: string;
  ownerMatchmakerName: string;
  ownerMatchmakerBadge?: string;
  isCollision: boolean;
  collisionNote: string;
  createdAt: string;
  adminUrl: string;
}

export interface MatchEventWebhookPayload {
  event: 'guest.mutual_like' | 'match_request.created';
  orgName: string;
  fromGuestCode: string;
  fromFullName: string;
  fromGender: 'male' | 'female';
  fromAge: number | null;
  fromPhoneMasked: string;
  toGuestCode: string;
  toFullName: string;
  toGender: 'male' | 'female';
  toAge: number | null;
  handlerMatchmakerName: string;
  handlerMatchmakerBadge?: string;
  isMutual: boolean;
  note?: string;
  createdAt: string;
  adminUrl: string;
}

export interface DueMatchmakerCount {
  displayName: string;
  count: number;
}

export interface DailyDigestSnapshot {
  summary: DailyDigestSummary;
  topDueMatchmakers: DueMatchmakerCount[];
}

export const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

const STORAGE_LEVEL_LABELS: Record<StorageAlertLevel, string> = {
  ok: '正常',
  warn: '偏高预警',
  critical: '严重告警',
  blocked: '空间熔断',
};

export function formatShanghaiTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const sh = new Date(d.getTime() + SHANGHAI_OFFSET_MS);
  const y = sh.getUTCFullYear();
  const mo = String(sh.getUTCMonth() + 1).padStart(2, '0');
  const day = String(sh.getUTCDate()).padStart(2, '0');
  const h = String(sh.getUTCHours()).padStart(2, '0');
  const mi = String(sh.getUTCMinutes()).padStart(2, '0');
  const s = String(sh.getUTCSeconds()).padStart(2, '0');
  return `${y}-${mo}-${day} ${h}:${mi}:${s}`;
}

export function buildSubmissionWebhookBody(
  webhookType: WebhookType,
  payload: SubmissionWebhookPayload
): Record<string, unknown> {
  const genderLabel = payload.gender === 'male' ? '男' : '女';
  const ageText = payload.age !== null ? `${payload.age}岁` : '未填';
  const cityText = payload.city || '未填';
  const timeText = formatShanghaiTime(payload.createdAt);
  const title = payload.isCollision ? '【撞单重复提交提醒】' : '【新客户登记提醒】';
  const ownerDisplay = payload.ownerMatchmakerBadge || payload.ownerMatchmakerName;

  if (webhookType === 'wecom') {
    const lines = [
      `### ${title} ${payload.orgName}`,
      `> 客户姓名：**${payload.fullName}**（${genderLabel} / ${ageText}）`,
    ];
    if (payload.guestCode) {
      lines.push(`> 嘉宾编号：\`${payload.guestCode}\``);
    }
    lines.push(
      `> 脱敏手机：\`${payload.phoneMasked}\``,
      `> 现居城市：${cityText}`,
      `> 提成归属红娘：**${ownerDisplay}**`,
      `> 提交时间：${timeText}`
    );
    if (payload.isCollision && payload.collisionNote) {
      lines.push(`> 撞单说明：<font color="warning">${payload.collisionNote}</font>`);
    }
    lines.push(`> [前往管理后台查看详情](${payload.adminUrl})`);
    return {
      msgtype: 'markdown',
      markdown: {
        content: lines.join('\n'),
      },
    };
  }

  if (webhookType === 'dingtalk') {
    const lines = [
      `### ${title} ${payload.orgName}`,
      `- 客户姓名：**${payload.fullName}**（${genderLabel} / ${ageText}）`,
    ];
    if (payload.guestCode) {
      lines.push(`- 嘉宾编号：${payload.guestCode}`);
    }
    lines.push(
      `- 脱敏手机：${payload.phoneMasked}`,
      `- 现居城市：${cityText}`,
      `- 提成归属红娘：**${ownerDisplay}**`,
      `- 提交时间：${timeText}`
    );
    if (payload.isCollision && payload.collisionNote) {
      lines.push(`- 撞单说明：${payload.collisionNote}`);
    }
    lines.push(`- [前往管理后台查看详情](${payload.adminUrl})`);
    return {
      msgtype: 'markdown',
      markdown: {
        title: payload.isCollision ? '撞单客户登记提醒' : '新客户登记提醒',
        text: lines.join('\n\n'),
      },
    };
  }

  if (webhookType === 'feishu') {
    const lines = [
      `${title} ${payload.orgName}`,
      `客户：${payload.fullName}（${genderLabel} / ${ageText}）`,
    ];
    if (payload.guestCode) {
      lines.push(`嘉宾编号：${payload.guestCode}`);
    }
    lines.push(
      `手机：${payload.phoneMasked}`,
      `城市：${cityText}`,
      `归属红娘：${ownerDisplay}`,
      `时间：${timeText}`
    );
    if (payload.isCollision && payload.collisionNote) {
      lines.push(`撞单说明：${payload.collisionNote}`);
    }
    lines.push(`后台链接：${payload.adminUrl}`);
    return {
      msgtype: 'text',
      msg_type: 'text',
      content: {
        text: lines.join('\n'),
      },
    };
  }

  return {
    event: 'submission.created',
    orgName: payload.orgName,
    submissionId: payload.submissionId,
    ...(payload.guestCode ? { guestCode: payload.guestCode } : {}),
    fullName: payload.fullName,
    gender: payload.gender,
    age: payload.age,
    city: payload.city,
    phoneMasked: payload.phoneMasked,
    ownerMatchmakerName: payload.ownerMatchmakerName,
    ...(payload.ownerMatchmakerBadge ? { ownerMatchmakerBadge: payload.ownerMatchmakerBadge } : {}),
    isCollision: payload.isCollision,
    collisionNote: payload.collisionNote,
    createdAt: payload.createdAt,
    adminUrl: payload.adminUrl,
  };
}

export function buildTestWebhookBody(
  webhookType: WebhookType,
  orgName: string,
  adminUrl: string
): Record<string, unknown> {
  const nowIso = new Date().toISOString();
  const timeText = formatShanghaiTime(nowIso);

  if (webhookType === 'wecom') {
    return {
      msgtype: 'markdown',
      markdown: {
        content: [
          `### 【Webhook 连通性测试】${orgName}`,
          `> 恭喜！红娘管理系统 Webhook 通知已成功连通。`,
          `> 测试时间：${timeText}`,
          `> [打开管理后台](${adminUrl})`,
        ].join('\n'),
      },
    };
  }

  if (webhookType === 'dingtalk') {
    return {
      msgtype: 'markdown',
      markdown: {
        title: 'Webhook 连通性测试',
        text: [
          `### 【Webhook 连通性测试】${orgName}`,
          `红娘管理系统 Webhook 通知已成功连通。`,
          `测试时间：${timeText}`,
        ].join('\n\n'),
      },
    };
  }

  if (webhookType === 'feishu') {
    return {
      msgtype: 'text',
      msg_type: 'text',
      content: {
        text: `【Webhook 连通性测试】${orgName}\n红娘管理系统 Webhook 通知已成功连通。\n测试时间：${timeText}`,
      },
    };
  }

  return {
    event: 'webhook.test',
    orgName,
    message: '红娘管理系统 Webhook 连通性测试成功',
    createdAt: nowIso,
    adminUrl,
  };
}

export function buildMatchEventWebhookBody(
  webhookType: WebhookType,
  payload: MatchEventWebhookPayload
): Record<string, unknown> {
  const fromGenderLabel = payload.fromGender === 'male' ? '男' : '女';
  const toGenderLabel = payload.toGender === 'male' ? '男' : '女';
  const fromAgeText = payload.fromAge !== null ? `${payload.fromAge}岁` : '年龄未填';
  const toAgeText = payload.toAge !== null ? `${payload.toAge}岁` : '年龄未填';
  const timeText = formatShanghaiTime(payload.createdAt);

  const title =
    payload.event === 'guest.mutual_like'
      ? '🔥【双向奔赴高意向提醒】'
      : payload.isMutual
        ? '🔥【双向奔赴牵线申请】'
        : '【牵线申请提醒】';

  const noteClean = (payload.note ?? '').trim();
  const handlerDisplay = payload.handlerMatchmakerBadge || payload.handlerMatchmakerName;

  if (webhookType === 'wecom') {
    const lines = [
      `### ${title} ${payload.orgName}`,
      `> 发起嘉宾：**${payload.fromFullName}**（\`${payload.fromGuestCode}\` / ${fromGenderLabel} / ${fromAgeText} / ${payload.fromPhoneMasked}）`,
      `> 心仪对象：**${payload.toFullName}**（\`${payload.toGuestCode}\` / ${toGenderLabel} / ${toAgeText}）`,
      `> 双向奔赴：${payload.isMutual ? '<font color="warning">是（双方已互点心动）</font>' : '否'}`,
      `> 负责红娘：**${handlerDisplay}**`,
    ];
    if (noteClean) {
      lines.push(`> 嘉宾悄悄话：${noteClean}`);
    }
    lines.push(`> 触发时间：${timeText}`, `> [前往后台立即跟进](${payload.adminUrl})`);
    return {
      msgtype: 'markdown',
      markdown: {
        content: lines.join('\n'),
      },
    };
  }

  if (webhookType === 'dingtalk') {
    const lines = [
      `### ${title} ${payload.orgName}`,
      `- 发起嘉宾：**${payload.fromFullName}**（${payload.fromGuestCode} / ${fromGenderLabel} / ${fromAgeText} / ${payload.fromPhoneMasked}）`,
      `- 心仪对象：**${payload.toFullName}**（${payload.toGuestCode} / ${toGenderLabel} / ${toAgeText}）`,
      `- 双向奔赴：${payload.isMutual ? '**是（双方已互点心动）**' : '否'}`,
      `- 负责红娘：**${handlerDisplay}**`,
    ];
    if (noteClean) {
      lines.push(`- 嘉宾悄悄话：${noteClean}`);
    }
    lines.push(`- 触发时间：${timeText}`, `- [前往后台立即跟进](${payload.adminUrl})`);
    return {
      msgtype: 'markdown',
      markdown: {
        title,
        text: lines.join('\n\n'),
      },
    };
  }

  if (webhookType === 'feishu') {
    const lines = [
      `${title} ${payload.orgName}`,
      `发起嘉宾：${payload.fromFullName}（${payload.fromGuestCode} / ${fromGenderLabel} / ${fromAgeText} / ${payload.fromPhoneMasked}）`,
      `心仪对象：${payload.toFullName}（${payload.toGuestCode} / ${toGenderLabel} / ${toAgeText}）`,
      `双向奔赴：${payload.isMutual ? '是（互点心动）' : '否'}`,
      `负责红娘：${handlerDisplay}`,
    ];
    if (noteClean) {
      lines.push(`嘉宾悄悄话：${noteClean}`);
    }
    lines.push(`时间：${timeText}`, `后台链接：${payload.adminUrl}`);
    return {
      msgtype: 'text',
      msg_type: 'text',
      content: {
        text: lines.join('\n'),
      },
    };
  }

  return {
    event: payload.event,
    title,
    orgName: payload.orgName,
    fromGuestCode: payload.fromGuestCode,
    fromFullName: payload.fromFullName,
    fromGender: payload.fromGender,
    fromAge: payload.fromAge,
    fromPhoneMasked: payload.fromPhoneMasked,
    toGuestCode: payload.toGuestCode,
    toFullName: payload.toFullName,
    toGender: payload.toGender,
    toAge: payload.toAge,
    handlerMatchmakerName: payload.handlerMatchmakerName,
    ...(payload.handlerMatchmakerBadge
      ? { handlerMatchmakerBadge: payload.handlerMatchmakerBadge }
      : {}),
    isMutual: payload.isMutual,
    note: noteClean,
    createdAt: payload.createdAt,
    adminUrl: payload.adminUrl,
  };
}

export function buildDailyDigestWebhookBody(
  webhookType: WebhookType,
  orgName: string,
  adminUrl: string,
  summary: DailyDigestSummary,
  topDueMatchmakers: DueMatchmakerCount[]
): Record<string, unknown> {
  const storageLabel = STORAGE_LEVEL_LABELS[summary.storageLevel] ?? summary.storageLevel;
  const pendingText = `¥${summary.pendingCommissionAmount.toFixed(2)}`;
  const topDueText = topDueMatchmakers
    .map((m) => `${m.displayName}（${m.count}人）`)
    .join('、');

  if (webhookType === 'dingtalk') {
    const lines = [
      `### 【每日运营早报】${orgName}（${summary.dateLabel}）`,
      `- 昨日新增客户：**${summary.yesterdayNewCount}** 人（其中撞单 **${summary.yesterdayCollisionCount}** 人）`,
      `- 今日/逾期需跟进：**${summary.dueFollowUpCount}** 人`,
    ];
    if ((summary.expiringSoonCount ?? 0) > 0) {
      lines.push(`- 近 7 天保护期即将到期：**${summary.expiringSoonCount}** 人（请及时跟进或续锁）`);
    }
    if ((summary.memberExpiringSoonCount ?? 0) > 0) {
      lines.push(`- 👑 VIP 7天内到期续费：**${summary.memberExpiringSoonCount}** 位（请及时提醒续费）`);
    }
    if (topDueText) {
      lines.push(`- 重点待跟进红娘：${topDueText}`);
    }
    lines.push(
      `- 待结应发提成：**${pendingText}**`,
      `- 磁盘空间占用：**${summary.storageUsagePercent}%**（${storageLabel}）`,
      `- [前往管理后台查看详情](${adminUrl})`
    );
    return {
      msgtype: 'markdown',
      markdown: {
        title: `【运营早报】${orgName} ${summary.dateLabel}`,
        text: lines.join('\n\n'),
      },
    };
  }

  if (webhookType === 'wecom') {
    const lines = [
      `### 【每日运营早报】${orgName}（${summary.dateLabel}）`,
      `> 昨日新增客户：**${summary.yesterdayNewCount}** 人（撞单 **${summary.yesterdayCollisionCount}** 人）`,
      `> 今日/逾期需跟进：**${summary.dueFollowUpCount}** 人`,
    ];
    if ((summary.expiringSoonCount ?? 0) > 0) {
      lines.push(`> 近 7 天保护期即将到期：<font color="warning">**${summary.expiringSoonCount}** 人</font>`);
    }
    if ((summary.memberExpiringSoonCount ?? 0) > 0) {
      lines.push(`> 👑 VIP 7天内到期续费：<font color="warning">**${summary.memberExpiringSoonCount}** 位</font>`);
    }
    if (topDueText) {
      lines.push(`> 重点待跟进红娘：${topDueText}`);
    }
    lines.push(
      `> 待结应发提成：**${pendingText}**`,
      `> 磁盘空间占用：**${summary.storageUsagePercent}%**（${storageLabel}）`,
      `> [前往管理后台查看详情](${adminUrl})`
    );
    return {
      msgtype: 'markdown',
      markdown: {
        content: lines.join('\n'),
      },
    };
  }

  if (webhookType === 'feishu') {
    const lines = [
      `【每日运营早报】${orgName}（${summary.dateLabel}）`,
      `昨日新增客户：${summary.yesterdayNewCount} 人（其中撞单 ${summary.yesterdayCollisionCount} 人）`,
      `今日/逾期需跟进：${summary.dueFollowUpCount} 人`,
    ];
    if ((summary.expiringSoonCount ?? 0) > 0) {
      lines.push(`近 7 天保护期即将到期：${summary.expiringSoonCount} 人`);
    }
    if ((summary.memberExpiringSoonCount ?? 0) > 0) {
      lines.push(`👑 VIP 7天内到期续费：${summary.memberExpiringSoonCount} 位`);
    }
    if (topDueText) {
      lines.push(`重点待跟进红娘：${topDueText}`);
    }
    lines.push(
      `待结应发提成：${pendingText}`,
      `磁盘空间占用：${summary.storageUsagePercent}%（${storageLabel}）`,
      `管理后台：${adminUrl}`
    );
    return {
      msgtype: 'text',
      msg_type: 'text',
      content: {
        text: lines.join('\n'),
      },
    };
  }

  return {
    event: 'daily.digest',
    orgName,
    summary,
    topDueMatchmakers,
    adminUrl,
    generatedAt: new Date().toISOString(),
  };
}
