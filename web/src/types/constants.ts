import type { WebhookType } from './admin';
import type { MatchRequestStatus } from './matching';
import type {
  AuditAction,
  FollowupCategory,
  MemberStatus,
  MemberTier,
  MembershipLogAction,
  SubmissionStatus,
} from './submission';

export const STATUS_LABELS: Record<SubmissionStatus, string> = {
  new: '新提交',
  verified: '已核实有效',
  matched: '跟进/匹配中',
  deal: '已成交',
  settled: '已结提成',
  invalid: '无效作废',
};

export const FOLLOWUP_CATEGORY_LABELS: Record<FollowupCategory, string> = {
  contact: '沟通联系',
  verify: '资料核实',
  match: '方案匹配',
  meetup: '线下约见',
  deal: '签约成交',
  other: '其他跟进',
};

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  initial_bind: '首次扫码归属',
  collision_locked: '保护期撞单锁定',
  expired_rebind: '超期重新归属',
  admin_reassign: '管理员改派归属',
  reveal_pii: '查看明文联系方式',
  cleanup_archive: '存储归档清理',
  edit_profile: '补录/修改档案',
  update_commission: '更新提成核算',
  export_data: '导出客户/财务数据',
  reveal_limit_hit: '触发明文查看上限',
  purge_submission: '彻底注销客户档案',
  client_pause: '客户自主暂时隐身',
  profile_change_review: '资料变更审核',
  update_membership: '会员开通/续费变更',
  board_ban: '社区留言禁言/解封',
  board_moderate: '留言墙合规巡查处置',
  fingerprint_manage: '防撞单指纹管理',
};

export const MEMBER_TIER_LABELS: Record<MemberTier, string> = {
  free: '普通嘉宾',
  vip_quarter: '季度 VIP',
  vip_year: '年度 VIP',
  vip_exclusive: '尊享一对一 VIP',
};

export const MEMBER_STATUS_LABELS: Record<MemberStatus, string> = {
  free: '普通免费',
  active: 'VIP 生效中',
  expiring_soon: 'VIP 即将到期',
  expired: 'VIP 已过期',
};

export const MEMBERSHIP_LOG_ACTION_LABELS: Record<MembershipLogAction, string> = {
  activate: '开通会员',
  renew: '续费延期',
  upgrade: '等级升级/变更',
  adjust_quota: '调整牵线/约见额度',
  consume_quota: '核销 1 次人工牵线',
  consume_meetup: '核销 1 次线下约见',
  cancel: '退回普通嘉宾',
};

export const WEBHOOK_TYPE_LABELS: Record<WebhookType, string> = {
  wecom: '企业微信群机器人',
  dingtalk: '钉钉群机器人',
  feishu: '飞书群机器人',
  custom: '自定义 JSON Webhook',
};

export const EDUCATION_OPTIONS = [
  '高中及以下',
  '大专',
  '本科',
  '硕士',
  '博士及以上',
];

export const MARITAL_OPTIONS = [
  '未婚',
  '离异无孩',
  '离异有孩',
  '丧偶',
];

export const INCOME_OPTIONS = [
  '5万以下',
  '5-10万',
  '10-20万',
  '20-50万',
  '50-100万',
  '100万以上',
];

export const HOUSING_OPTIONS = [
  '已购房无贷',
  '已购房有贷',
  '计划近期购房',
  '暂未购房',
  '与父母同住',
];

export const CAR_OPTIONS = [
  '已购车',
  '计划购车',
  '暂未购车',
];

export const MBTI_OPTIONS = [
  'INTJ', 'INTP', 'ENTJ', 'ENTP',
  'INFJ', 'INFP', 'ENFJ', 'ENFP',
  'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ',
  'ISTP', 'ISFP', 'ESTP', 'ESFP',
];

export const LIFESTYLE_OPTIONS = [
  '早睡早起', '不抽烟', '不喝酒', '爱干净',
  '喜欢做饭', '爱养宠物', '规律健身', '不熬夜',
  '重视家庭', '理性消费',
];

export const HOBBY_OPTIONS = [
  '旅行摄影', '美食探店', '电影追剧', '徒步露营',
  '阅读写作', '音乐演出', '运动健身', '桌游剧本杀',
  '咖啡茶艺', '自驾游', '手作烘焙', '二次元/游戏',
];

export const LOVE_PACE_OPTIONS = [
  '先从朋友聊起，顺其自然',
  '以结婚为前提，认真相处',
  '计划 1 年内步入婚姻',
  '希望遇到三观契合的灵魂伴侣',
];

export const MATCH_REQUEST_STATUS_LABELS: Record<MatchRequestStatus, string> = {
  pending: '已提交待受理',
  contacted: '红娘已沟通',
  evaluating: '对方了解中',
  agreed: '双方有意向',
  meetup: '已安排约见',
  completed: '牵线成功',
  closed: '暂不合适/已结束',
};

export const MATCH_REQUEST_ACTIVE_STEPS: MatchRequestStatus[] = [
  'pending',
  'contacted',
  'evaluating',
  'agreed',
  'meetup',
  'completed',
];

export const MATCH_REQUEST_QUICK_REPLIES: Record<MatchRequestStatus, string[]> = {
  pending: ['已收到您的牵线申请，红娘正在加紧查看双方资料。'],
  contacted: [
    '已与您完成初步沟通，红娘正在整理脱敏档案准备联系对方。',
    '已通过微信与意向嘉宾取得联系，确认对方近期交友意愿。',
  ],
  evaluating: [
    '已将您的脱敏资料与生活照转达给对方，正在等待对方反馈，请耐心等候。',
    '对方已查看您的基本条件，表示正在认真了解中。',
  ],
  agreed: [
    '好消息！对方已表达进一步了解的意愿，红娘即将为您协调沟通或约见时间。',
    '双方意向达成一致，红娘将尽快安排下一步对接。',
  ],
  meetup: [
    '已为双方约定好线下/线上见面时间与地点，祝您们相处愉快！',
    '已通过红娘协助双方建立联系，祝沟通顺利，后续可随时反馈进展。',
  ],
  completed: [
    '恭喜牵线成功进入交往阶段！祝两位甜甜蜜蜜，有需要随时联系专属红娘。',
  ],
  closed: [
    '经红娘多方沟通，双方在部分核心条件上暂不太匹配，别灰心，红娘继续为您物色更合适的人选！',
    '对方近期暂缓相亲安排，本次牵线暂告一段落，红娘为您推荐其他优质嘉宾。',
  ],
};
