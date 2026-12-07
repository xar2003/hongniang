import type { ReportReasonKey, WechatCopyPurpose, WebhookType } from '../types.js';
import { formatShanghaiTime } from './webhookFormatters.js';

export interface OpsWebhookField {
  label: string;
  value: string;
  emphasis?: 'bold' | 'code' | 'warning' | 'info';
}

export interface OpsWebhookCard {
  event: string;
  title: string;
  orgName: string;
  fields: OpsWebhookField[];
  callout?: string;
  actionLabel?: string;
  actionUrl?: string;
  createdAt: string;
  meta?: Record<string, unknown>;
}

export const WECHAT_COPY_PURPOSE_LABELS: Record<WechatCopyPurpose, string> = {
  vip_upgrade: '开通 / 了解 VIP 会员',
  vip_renew: 'VIP 续费 / 增购次数',
  unlock_liked_me: '解锁「谁喜欢我 / 谁看过我」',
  match_apply: '广场牵线 / 匿名帖私密牵线',
  board_verify: '办理实名与身份证核验',
  forgot_password: '找回登录密码',
  share_card_inquiry: '外部分享嘉宾名片引流咨询',
  general_contact: '个人主页日常联系红娘',
};

export const VALID_WECHAT_COPY_PURPOSES = new Set<WechatCopyPurpose>(
  Object.keys(WECHAT_COPY_PURPOSE_LABELS) as WechatCopyPurpose[]
);

export const REPORT_REASON_ZH_LABELS: Record<ReportReasonKey, string> = {
  fake_info: '虚假资料 / 照骗',
  married_fraud: '疑似已婚 / 隐瞒婚史',
  harassment: '言语不当 / 骚扰引流',
  ads_spam: '广告营销 / 杀猪盘嫌疑',
  inappropriate: '内容低俗 / 违规信息',
  other: '其他问题',
};

function formatWecomValue(field: OpsWebhookField): string {
  if (field.emphasis === 'bold') return `**${field.value}**`;
  if (field.emphasis === 'code') return `\`${field.value}\``;
  if (field.emphasis === 'warning') return `<font color="warning">${field.value}</font>`;
  if (field.emphasis === 'info') return `<font color="info">${field.value}</font>`;
  return field.value;
}

function formatDingtalkValue(field: OpsWebhookField): string {
  if (field.emphasis === 'bold' || field.emphasis === 'warning') return `**${field.value}**`;
  if (field.emphasis === 'code') return `\`${field.value}\``;
  return field.value;
}

export function buildOpsWebhookBody(
  webhookType: WebhookType,
  card: OpsWebhookCard
): Record<string, unknown> {
  const timeText = formatShanghaiTime(card.createdAt);

  if (webhookType === 'wecom') {
    const lines = [`### ${card.title} ${card.orgName}`];
    for (const f of card.fields) {
      lines.push(`> ${f.label}：${formatWecomValue(f)}`);
    }
    lines.push(`> 触发时间：${timeText}`);
    if (card.callout) {
      lines.push(`> <font color="warning">${card.callout}</font>`);
    }
    if (card.actionUrl) {
      lines.push(`> [${card.actionLabel || '前往管理后台处理'}](${card.actionUrl})`);
    }
    return {
      msgtype: 'markdown',
      markdown: { content: lines.join('\n') },
    };
  }

  if (webhookType === 'dingtalk') {
    const lines = [`### ${card.title} ${card.orgName}`];
    for (const f of card.fields) {
      lines.push(`- ${f.label}：${formatDingtalkValue(f)}`);
    }
    lines.push(`- 触发时间：${timeText}`);
    if (card.callout) {
      lines.push(`- **提示**：${card.callout}`);
    }
    if (card.actionUrl) {
      lines.push(`- [${card.actionLabel || '前往管理后台处理'}](${card.actionUrl})`);
    }
    return {
      msgtype: 'markdown',
      markdown: {
        title: `${card.title} ${card.orgName}`,
        text: lines.join('\n'),
      },
    };
  }

  if (webhookType === 'feishu') {
    const lines = [`${card.title} ${card.orgName}`];
    for (const f of card.fields) {
      lines.push(`${f.label}：${f.value}`);
    }
    lines.push(`触发时间：${timeText}`);
    if (card.callout) {
      lines.push(`提示：${card.callout}`);
    }
    if (card.actionUrl) {
      lines.push(`${card.actionLabel || '后台入口'}：${card.actionUrl}`);
    }
    return {
      msg_type: 'text',
      content: { text: lines.join('\n') },
    };
  }

  // custom JSON webhook
  return {
    event: card.event,
    title: card.title,
    orgName: card.orgName,
    timestamp: card.createdAt,
    data: {
      ...(card.meta ?? {}),
      fields: card.fields.map((f) => ({ label: f.label, value: f.value })),
      ...(card.callout ? { callout: card.callout } : {}),
      ...(card.actionUrl ? { actionUrl: card.actionUrl } : {}),
    },
  };
}
