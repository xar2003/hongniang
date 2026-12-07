import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { getSystemSettings } from '../db/settings.js';
import { getShanghaiTodayDateString } from '../db/submissions.js';
import { MEMBER_TIER_LABELS } from '../services/membershipState.js';
import type {
  MemberTier,
  ReportReasonKey,
  SubmissionRow,
  SystemSettings,
  UserRow,
  WechatCopyPurpose,
} from '../types.js';
import { AppError } from './errors.js';
import { formatDisplayIpRegion, isPrivateOrLocalIp } from './ipRegion.js';
import { postWebhookJson } from './webhook.js';
import {
  buildOpsWebhookBody,
  REPORT_REASON_ZH_LABELS,
  VALID_WECHAT_COPY_PURPOSES,
  WECHAT_COPY_PURPOSE_LABELS,
  type OpsWebhookCard,
  type OpsWebhookField,
} from './webhookOpsFormatters.js';

export interface MatchmakerBadge {
  id: number;
  displayName: string;
  qrCode: string;
  region: string;
  label: string;
}

type OpsNotifyFlagKey = keyof Pick<
  SystemSettings,
  | 'webhookNotifyProfileRequest'
  | 'webhookNotifyWechatCopy'
  | 'webhookNotifyBoardQa'
  | 'webhookNotifyReport'
  | 'webhookNotifyRiskIntercept'
  | 'webhookNotifyClientPause'
  | 'webhookNotifyCelebration'
  | 'webhookNotifyMembership'
  | 'webhookNotifySecurityAudit'
>;

const WECHAT_COPY_COOLDOWN_MS = 10 * 60 * 1000;
const MAX_TRACKER_ENTRIES = 2000;
const RISK_INTERCEPT_MILESTONES = new Set([2, 5, 10]);

const wechatCopyCooldownMap = new Map<string, number>();
const riskInterceptCountMap = new Map<string, number>();

export function resetWechatCopyCooldownForTest(): void {
  wechatCopyCooldownMap.clear();
}

export function resetRiskInterceptCounterForTest(): void {
  riskInterceptCountMap.clear();
}

function pruneOldestIfFull<K, V>(map: Map<K, V>): void {
  if (map.size >= MAX_TRACKER_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

export function resolveMatchmakerBadge(
  db: DatabaseSync,
  matchmakerId: number | null | undefined
): MatchmakerBadge {
  const idNum = Number(matchmakerId ?? 0);
  if (Number.isInteger(idNum) && idNum > 0) {
    const row = db
      .prepare(`SELECT id, display_name, qr_code, region FROM users WHERE id = ? LIMIT 1`)
      .get(idNum) as
      | { id: number; display_name: string; qr_code: string; region?: string }
      | undefined;
    if (row) {
      const displayName = String(row.display_name || '专属红娘').trim();
      const qrCode = String(row.qr_code ?? '').trim();
      const region = String(row.region ?? '').trim();
      const regionPrefix = region ? `${region} · ` : '';
      const suffix = qrCode ? ` / ${qrCode}` : '';
      return {
        id: Number(row.id),
        displayName,
        qrCode,
        region,
        label: `${displayName}（${regionPrefix}红娘编号 #${Number(row.id)}${suffix}）`,
      };
    }
  }
  return { id: 0, displayName: '专属红娘', qrCode: '', region: '', label: '专属红娘' };
}

function dispatchOpsWebhook(
  db: DatabaseSync,
  config: AppConfig,
  flagKey: OpsNotifyFlagKey | null,
  card: Omit<OpsWebhookCard, 'orgName'>
): void {
  try {
    const settings = getSystemSettings(db, config);
    if (!settings.webhookEnabled || !settings.webhookUrl) return;
    if (flagKey !== null && settings[flagKey] === false) return;

    const body = buildOpsWebhookBody(settings.webhookType, {
      ...card,
      orgName: settings.orgName,
    });
    void postWebhookJson(settings.webhookUrl, body, config.nodeEnv === 'test').catch(() => {
      // non-fatal async ops webhook delivery
    });
  } catch {
    // never block primary business flow
  }
}

const PROFILE_FIELD_LABELS: Record<string, string> = {
  heightCm: '身高',
  weightKg: '体重',
  education: '学历',
  occupation: '职业',
  annualIncome: '年收入',
  maritalStatus: '婚史',
  city: '现居城市',
  housingStatus: '房产情况',
  carStatus: '购车情况',
  partnerExpectation: '择偶期望',
  guestNickname: '展示昵称',
  guestDisplayMode: '展示称呼模式',
  guestHonorific: '自定义尊称',
  guestTags: '个人标签',
  soulProfile: '灵魂档案/三观问答',
};

export function sendProfileRequestWebhook(
  db: DatabaseSync,
  config: AppConfig,
  payload: {
    clientRow: SubmissionRow;
    changedFieldKeys: string[];
    uploadedPhotoCount: number;
    clientNote: string;
    createdAt: string;
  }
): void {
  const badge = resolveMatchmakerBadge(db, payload.clientRow.owner_matchmaker_id);
  const fieldNames = payload.changedFieldKeys
    .map((k) => PROFILE_FIELD_LABELS[k] || k)
    .slice(0, 6)
    .join('、');
  const changeSummaryParts: string[] = [];
  if (fieldNames) changeSummaryParts.push(`修改字段：${fieldNames}`);
  if (payload.uploadedPhotoCount > 0) {
    changeSummaryParts.push(`新上传待审照 ${payload.uploadedPhotoCount} 张`);
  }

  const fields: OpsWebhookField[] = [
    {
      label: '提交嘉宾',
      value: `${payload.clientRow.full_name}（${payload.clientRow.guest_code || `#${payload.clientRow.id}`}）`,
      emphasis: 'bold',
    },
    { label: '变更内容', value: changeSummaryParts.join('；') || '档案信息更新' },
    { label: '归属红娘', value: badge.label, emphasis: 'info' },
  ];
  if (payload.clientNote) {
    fields.push({ label: '嘉宾备注', value: payload.clientNote.slice(0, 120) });
  }

  dispatchOpsWebhook(db, config, 'webhookNotifyProfileRequest', {
    event: 'profile_request.created',
    title: '【嘉宾资料变更待审】',
    fields,
    actionLabel: '前往审核资料变更',
    actionUrl: `${config.publicBaseUrl}/admin/profile-requests`,
    createdAt: payload.createdAt,
    meta: {
      submissionId: Number(payload.clientRow.id),
      guestCode: String(payload.clientRow.guest_code ?? ''),
      matchmakerId: badge.id,
      matchmakerQrCode: badge.qrCode,
      changedFields: payload.changedFieldKeys,
      uploadedPhotoCount: payload.uploadedPhotoCount,
    },
  });
}

export function recordAndSendWechatCopyWebhook(
  db: DatabaseSync,
  config: AppConfig,
  params: {
    viewer?: SubmissionRow | null;
    clientIp: string;
    body: Record<string, unknown>;
  }
): { ok: true; throttled: boolean } {
  const rawPurpose = typeof params.body.purpose === 'string' ? params.body.purpose.trim() : '';
  if (!VALID_WECHAT_COPY_PURPOSES.has(rawPurpose as WechatCopyPurpose)) {
    throw new AppError(400, 'INVALID_PURPOSE', '无效的微信号复制业务场景');
  }
  const purpose = rawPurpose as WechatCopyPurpose;

  const targetGuestCode =
    typeof params.body.targetGuestCode === 'string'
      ? params.body.targetGuestCode.trim().toUpperCase().slice(0, 24)
      : '';
  const rawPostId =
    params.body.targetPostId !== undefined && params.body.targetPostId !== null
      ? Number(params.body.targetPostId)
      : 0;
  const targetPostId = Number.isInteger(rawPostId) && rawPostId > 0 ? rawPostId : 0;
  const matchmakerQrCode =
    typeof params.body.matchmakerQrCode === 'string'
      ? params.body.matchmakerQrCode.trim().slice(0, 40)
      : '';
  const contextNote =
    typeof params.body.contextNote === 'string'
      ? params.body.contextNote.trim().slice(0, 120)
      : '';

  const viewer = params.viewer ?? null;
  const actorKey = viewer ? `sub:${viewer.id}` : `ip:${params.clientIp || 'unknown'}`;
  const targetKey = targetGuestCode || (targetPostId ? `post:${targetPostId}` : '');
  const dedupKey = `${actorKey}:${purpose}:${targetKey}`;

  const nowMs = Date.now();
  const prevMs = wechatCopyCooldownMap.get(dedupKey);
  if (prevMs !== undefined && nowMs - prevMs < WECHAT_COPY_COOLDOWN_MS) {
    return { ok: true, throttled: true };
  }
  pruneOldestIfFull(wechatCopyCooldownMap);
  wechatCopyCooldownMap.set(dedupKey, nowMs);

  // Resolve target matchmaker ID: viewer's owner -> matchmakerQrCode -> targetGuestCode owner
  let matchmakerId: number | null = viewer ? Number(viewer.owner_matchmaker_id) : null;
  if (!matchmakerId && matchmakerQrCode) {
    const u = db
      .prepare(`SELECT id FROM users WHERE qr_code = ? LIMIT 1`)
      .get(matchmakerQrCode) as { id: number } | undefined;
    if (u) matchmakerId = Number(u.id);
  }
  if (!matchmakerId && targetGuestCode) {
    const s = db
      .prepare(`SELECT owner_matchmaker_id FROM submissions WHERE UPPER(guest_code) = ? LIMIT 1`)
      .get(targetGuestCode) as { owner_matchmaker_id: number } | undefined;
    if (s) matchmakerId = Number(s.owner_matchmaker_id);
  }
  const badge = resolveMatchmakerBadge(db, matchmakerId);

  const actorLabel = viewer
    ? `${viewer.full_name}（${viewer.guest_code || `#${viewer.id}`}）`
    : `未登录访客 · ${isPrivateOrLocalIp(params.clientIp) ? '本地访客' : '公网访客'}`;

  const fields: OpsWebhookField[] = [
    { label: '高意向场景', value: WECHAT_COPY_PURPOSE_LABELS[purpose], emphasis: 'warning' },
    { label: '客户身份', value: actorLabel, emphasis: 'bold' },
  ];
  if (targetGuestCode) {
    fields.push({ label: '意向目标嘉宾', value: targetGuestCode, emphasis: 'code' });
  }
  if (targetPostId) {
    fields.push({ label: '关联匿名帖', value: `匿名帖 #${targetPostId}`, emphasis: 'code' });
  }
  if (contextNote) {
    fields.push({ label: '场景补充', value: contextNote });
  }
  fields.push({ label: '对接红娘', value: badge.label, emphasis: 'info' });

  dispatchOpsWebhook(db, config, 'webhookNotifyWechatCopy', {
    event: 'client.wechat_copy',
    title: '【高意向复制红娘微信】',
    fields,
    callout: '客户已复制红娘微信号，请留意微信好友申请并第一时间响应承接！',
    createdAt: new Date(nowMs).toISOString(),
    meta: {
      purpose,
      submissionId: viewer ? Number(viewer.id) : null,
      guestCode: viewer ? String(viewer.guest_code ?? '') : '',
      targetGuestCode,
      targetPostId: targetPostId || null,
      matchmakerId: badge.id,
      matchmakerQrCode: badge.qrCode,
    },
  });

  return { ok: true, throttled: false };
}

export function sendBoardQaWebhook(
  db: DatabaseSync,
  config: AppConfig,
  payload: {
    viewer: SubmissionRow;
    postId: number;
    aliasName: string;
    ipRegion: string;
    content: string;
    createdAt: string;
  }
): void {
  const badge = resolveMatchmakerBadge(db, payload.viewer.owner_matchmaker_id);
  const snippet =
    payload.content.length > 140 ? `${payload.content.slice(0, 140)}…` : payload.content;

  dispatchOpsWebhook(db, config, 'webhookNotifyBoardQa', {
    event: 'board.qa_posted',
    title: '【留言墙红娘答疑新提问】',
    fields: [
      {
        label: '提问嘉宾',
        value: `${payload.viewer.full_name}（${payload.viewer.guest_code || `#${payload.viewer.id}`}）`,
        emphasis: 'bold',
      },
      { label: '前台匿名马甲', value: payload.aliasName || '实名展示', emphasis: 'code' },
      { label: 'IP 属地', value: formatDisplayIpRegion(payload.ipRegion, payload.viewer.city) || '未知' },
      { label: '提问内容', value: snippet },
      { label: '归属红娘', value: badge.label, emphasis: 'info' },
    ],
    actionLabel: '前往巡查并官方回复',
    actionUrl: `${config.publicBaseUrl}/m/board`,
    createdAt: payload.createdAt,
    meta: {
      postId: payload.postId,
      submissionId: Number(payload.viewer.id),
      matchmakerId: badge.id,
      matchmakerQrCode: badge.qrCode,
    },
  });
}

export function sendContentReportWebhook(
  db: DatabaseSync,
  config: AppConfig,
  payload: {
    reportId: number;
    reporter: SubmissionRow;
    targetType: 'submission' | 'board_post';
    targetSubmissionId: number | null;
    targetBoardPostId: number | null;
    reason: ReportReasonKey;
    detail: string;
    createdAt: string;
  }
): void {
  let targetSummary = '';
  let targetOwnerId: number | null = null;

  if (payload.targetSubmissionId) {
    const targetSub = db
      .prepare(`SELECT full_name, guest_code, owner_matchmaker_id FROM submissions WHERE id = ? LIMIT 1`)
      .get(payload.targetSubmissionId) as
      | { full_name: string; guest_code: string; owner_matchmaker_id: number }
      | undefined;
    if (targetSub) {
      targetSummary = `${targetSub.full_name}（${targetSub.guest_code}）`;
      targetOwnerId = Number(targetSub.owner_matchmaker_id);
    }
  }
  if (payload.targetType === 'board_post' && payload.targetBoardPostId) {
    const post = db
      .prepare(`SELECT content FROM board_posts WHERE id = ? LIMIT 1`)
      .get(payload.targetBoardPostId) as { content: string } | undefined;
    const preview = post?.content ? String(post.content).slice(0, 60) : '';
    targetSummary = targetSummary
      ? `留言帖 #${payload.targetBoardPostId}（作者：${targetSummary}）：${preview}`
      : `留言帖 #${payload.targetBoardPostId}：${preview}`;
  }

  const badge = resolveMatchmakerBadge(db, targetOwnerId);
  const fields: OpsWebhookField[] = [
    {
      label: '举报人',
      value: `${payload.reporter.full_name}（${payload.reporter.guest_code || `#${payload.reporter.id}`}）`,
    },
    {
      label: '举报对象',
      value: `${payload.targetType === 'board_post' ? '留言墙帖子' : '广场嘉宾'} · ${targetSummary || '待核查'}`,
      emphasis: 'bold',
    },
    { label: '举报原因', value: REPORT_REASON_ZH_LABELS[payload.reason] || payload.reason, emphasis: 'warning' },
  ];
  if (payload.detail) {
    fields.push({ label: '补充说明', value: payload.detail.slice(0, 120) });
  }
  if (targetOwnerId) {
    fields.push({ label: '对象归属红娘', value: badge.label, emphasis: 'info' });
  }

  dispatchOpsWebhook(db, config, 'webhookNotifyReport', {
    event: 'content_report.created',
    title: '【风控举报预警】',
    fields,
    actionLabel: '前往风控队列处置',
    actionUrl: `${config.publicBaseUrl}/admin/reports`,
    createdAt: payload.createdAt,
    meta: {
      reportId: payload.reportId,
      targetType: payload.targetType,
      reason: payload.reason,
      matchmakerId: badge.id,
      matchmakerQrCode: badge.qrCode,
    },
  });
}

export function recordAndMaybeSendBoardRiskInterceptWebhook(
  db: DatabaseSync,
  config: AppConfig,
  payload: {
    viewer: SubmissionRow;
    errorCode: 'CONTACT_INFO_BLOCKED' | 'SENSITIVE_WORD_BLOCKED';
    source: 'post' | 'reply';
  }
): void {
  const key = `${getShanghaiTodayDateString()}:${Number(payload.viewer.id)}`;
  const nextCount = (riskInterceptCountMap.get(key) ?? 0) + 1;
  pruneOldestIfFull(riskInterceptCountMap);
  riskInterceptCountMap.set(key, nextCount);

  // Stay silent on 1st accidental hit; alert staff on repeated attempts (2 / 5 / 10)
  if (!RISK_INTERCEPT_MILESTONES.has(nextCount)) return;

  const badge = resolveMatchmakerBadge(db, payload.viewer.owner_matchmaker_id);
  const interceptType =
    payload.errorCode === 'CONTACT_INFO_BLOCKED' ? '留联系方式防跳单' : '触发敏感违禁词';

  dispatchOpsWebhook(db, config, 'webhookNotifyRiskIntercept', {
    event: 'board.risk_intercept',
    title: '【留言墙违规频次告警】',
    fields: [
      {
        label: '触发嘉宾',
        value: `${payload.viewer.full_name}（${payload.viewer.guest_code || `#${payload.viewer.id}`}）`,
        emphasis: 'bold',
      },
      { label: '拦截类型', value: `${interceptType}（${payload.source === 'post' ? '发主帖' : '发回复'}）`, emphasis: 'warning' },
      { label: '今日累计拦截', value: `第 ${nextCount} 次`, emphasis: 'warning' },
      { label: '归属红娘', value: badge.label, emphasis: 'info' },
    ],
    callout: '该嘉宾今日多次尝试违规发言，请关注是否存在跳单引流风险，必要时可执行留言墙禁言。',
    actionLabel: '前往留言墙管理',
    actionUrl: `${config.publicBaseUrl}/admin/board`,
    createdAt: new Date().toISOString(),
    meta: {
      submissionId: Number(payload.viewer.id),
      errorCode: payload.errorCode,
      hitCountToday: nextCount,
      matchmakerId: badge.id,
      matchmakerQrCode: badge.qrCode,
    },
  });
}

export function sendClientPauseWebhook(
  db: DatabaseSync,
  config: AppConfig,
  payload: { viewer: SubmissionRow; createdAt: string }
): void {
  const badge = resolveMatchmakerBadge(db, payload.viewer.owner_matchmaker_id);

  dispatchOpsWebhook(db, config, 'webhookNotifyClientPause', {
    event: 'client.paused',
    title: '【嘉宾自主隐身流失预警】',
    fields: [
      {
        label: '隐身嘉宾',
        value: `${payload.viewer.full_name}（${payload.viewer.guest_code || `#${payload.viewer.id}`}）`,
        emphasis: 'bold',
      },
      { label: '操作说明', value: '嘉宾在客户端主动点击「暂时隐身」，已自动撤出交友圈大厅' },
      { label: '归属红娘', value: badge.label, emphasis: 'info' },
    ],
    callout: '建议红娘尽快温和回访，了解嘉宾是否已有心仪对象或对匹配体验有顾虑，及时挽留服务！',
    createdAt: payload.createdAt,
    meta: {
      submissionId: Number(payload.viewer.id),
      guestCode: String(payload.viewer.guest_code ?? ''),
      matchmakerId: badge.id,
      matchmakerQrCode: badge.qrCode,
    },
  });
}

export function sendCelebrationPairedWebhook(
  db: DatabaseSync,
  config: AppConfig,
  payload: {
    storyMessage: string;
    guestA: { fullName: string; guestCode: string; ownerMatchmakerId: number };
    guestB?: { fullName: string; guestCode: string; ownerMatchmakerId: number } | null;
    externalPartnerLabel?: string;
    operator: UserRow;
    createdAt: string;
  }
): void {
  const opBadge = resolveMatchmakerBadge(db, Number(payload.operator.id));
  const ownerABadge = resolveMatchmakerBadge(db, payload.guestA.ownerMatchmakerId);
  const coupleText = payload.guestB
    ? `${payload.guestA.fullName}（${payload.guestA.guestCode}） × ${payload.guestB.fullName}（${payload.guestB.guestCode}）`
    : `${payload.guestA.fullName}（${payload.guestA.guestCode}） × ${payload.externalPartnerLabel || '线下有缘人'}`;

  const ownerLabels = new Set<string>([ownerABadge.label]);
  if (payload.guestB) {
    ownerLabels.add(resolveMatchmakerBadge(db, payload.guestB.ownerMatchmakerId).label);
  }

  dispatchOpsWebhook(db, config, 'webhookNotifyCelebration', {
    event: 'couple.paired',
    title: '【牵手脱单喜报】',
    fields: [
      { label: '牵手佳偶', value: coupleText, emphasis: 'bold' },
      { label: '喜报文案', value: payload.storyMessage.slice(0, 160) },
      { label: '归属红娘', value: Array.from(ownerLabels).join(' / '), emphasis: 'info' },
      { label: '登记操作人', value: opBadge.label },
    ],
    actionLabel: '前往牵手喜报管理',
    actionUrl: `${config.publicBaseUrl}/admin/celebrations`,
    createdAt: payload.createdAt,
    meta: {
      guestACode: payload.guestA.guestCode,
      guestBCode: payload.guestB?.guestCode ?? '',
      operatorId: opBadge.id,
      operatorQrCode: opBadge.qrCode,
    },
  });
}

export function sendMembershipDealWebhook(
  db: DatabaseSync,
  config: AppConfig,
  payload: {
    submission: { id: number; fullName: string; guestCode: string; ownerMatchmakerId: number };
    action: 'activate' | 'renew' | 'upgrade';
    prevTier: MemberTier;
    nextTier: MemberTier;
    nextExpiresAt: string;
    deltaDays: number;
    quotaTotal: number;
    meetupTotal: number;
    operator: UserRow;
    createdAt: string;
  }
): void {
  // Product privacy policy: NEVER broadcast concrete ¥ monetary amounts in VIP deal webhooks!
  const actionLabel =
    payload.action === 'activate' ? '新开 VIP' : payload.action === 'renew' ? '续费 VIP' : '升级 VIP';
  const opBadge = resolveMatchmakerBadge(db, Number(payload.operator.id));
  const ownerBadge = resolveMatchmakerBadge(db, payload.submission.ownerMatchmakerId);

  const fields: OpsWebhookField[] = [
    {
      label: '成单嘉宾',
      value: `${payload.submission.fullName}（${payload.submission.guestCode || `#${payload.submission.id}`}）`,
      emphasis: 'bold',
    },
    {
      label: '会员方案',
      value: `${actionLabel} · ${MEMBER_TIER_LABELS[payload.nextTier]}`,
      emphasis: 'warning',
    },
    {
      label: '有效期与权益',
      value: `${payload.deltaDays > 0 ? `+${payload.deltaDays}天` : '长期有效'}${payload.nextExpiresAt ? `（至 ${payload.nextExpiresAt.slice(0, 10)}）` : ''}；牵线 ${payload.quotaTotal === 0 ? '不限次' : `${payload.quotaTotal}次`} / 约见 ${payload.meetupTotal}次`,
    },
    { label: '归属红娘', value: ownerBadge.label, emphasis: 'info' },
    { label: '经办操作人', value: opBadge.label },
  ];

  dispatchOpsWebhook(db, config, 'webhookNotifyMembership', {
    event: 'membership.deal',
    title: '【VIP 会员开卡喜报】',
    fields,
    createdAt: payload.createdAt,
    meta: {
      submissionId: payload.submission.id,
      guestCode: payload.submission.guestCode,
      action: payload.action,
      prevTier: payload.prevTier,
      nextTier: payload.nextTier,
      deltaDays: payload.deltaDays,
      quotaTotal: payload.quotaTotal,
      meetupTotal: payload.meetupTotal,
      operatorId: opBadge.id,
      operatorQrCode: opBadge.qrCode,
    },
  });
}

export function sendSecurityAuditWebhook(
  db: DatabaseSync,
  config: AppConfig,
  payload: {
    eventType: 'reveal_limit_hit' | 'purge_submission';
    operator: UserRow;
    targetGuestCode: string;
    targetFullName?: string;
    detail: string;
    createdAt: string;
  }
): void {
  const opBadge = resolveMatchmakerBadge(db, Number(payload.operator.id));
  const title =
    payload.eventType === 'reveal_limit_hit'
      ? '【安全审计 · 红娘触达明文查看上限】'
      : '【安全审计 · 客户档案彻底删除】';

  const targetText = payload.targetFullName
    ? `${payload.targetFullName}（${payload.targetGuestCode || '无编号'}）`
    : payload.targetGuestCode || '档案已删除';

  dispatchOpsWebhook(db, config, 'webhookNotifySecurityAudit', {
    event: `security.${payload.eventType}`,
    title,
    fields: [
      { label: '操作账号', value: opBadge.label, emphasis: 'bold' },
      { label: '涉及客户', value: targetText, emphasis: 'code' },
      { label: '审计详情', value: payload.detail.slice(0, 200), emphasis: 'warning' },
    ],
    actionLabel: '查看安全审计日志',
    actionUrl: `${config.publicBaseUrl}/admin/audit`,
    createdAt: payload.createdAt,
    meta: {
      eventType: payload.eventType,
      operatorId: opBadge.id,
      operatorQrCode: opBadge.qrCode,
      targetGuestCode: payload.targetGuestCode,
    },
  });
}

export function sendBatchReassignWebhook(
  db: DatabaseSync,
  config: AppConfig,
  payload: {
    operator: UserRow;
    targetMatchmakerId: number;
    updatedCount: number;
    guestLabels: string[];
    reason: string;
    createdAt: string;
  }
): void {
  const targetBadge = resolveMatchmakerBadge(db, payload.targetMatchmakerId);
  const opBadge = resolveMatchmakerBadge(db, Number(payload.operator.id));
  const previewText =
    payload.guestLabels.length > 0
      ? payload.updatedCount > payload.guestLabels.length
        ? `${payload.guestLabels.join('、')} 等 ${payload.updatedCount} 位`
        : payload.guestLabels.join('、')
      : `${payload.updatedCount} 位客户`;

  dispatchOpsWebhook(db, config, null, {
    event: 'submission.batch_reassign',
    title: '【公海批量派单通知】',
    fields: [
      { label: '接单红娘', value: targetBadge.label, emphasis: 'bold' },
      { label: '派单数量', value: `${payload.updatedCount} 位客户`, emphasis: 'info' },
      { label: '客户预览', value: previewText },
      { label: '派单说明', value: payload.reason },
      { label: '经办操作人', value: opBadge.label },
    ],
    callout: '请接单红娘及时跟进联系新分配的客户档案！',
    actionLabel: '前往红娘工作台',
    actionUrl: `${config.publicBaseUrl}/m/dashboard`,
    createdAt: payload.createdAt,
    meta: {
      targetMatchmakerId: targetBadge.id,
      targetMatchmakerQrCode: targetBadge.qrCode,
      targetMatchmakerRegion: targetBadge.region,
      updatedCount: payload.updatedCount,
      guestLabels: payload.guestLabels,
      reason: payload.reason,
      operatorId: opBadge.id,
    },
  });
}
