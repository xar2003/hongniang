import type { ExtraFieldDef, FormConfig } from '../types.js';
import { AppError } from './errors.js';

const ALLOWED_FIELD_TYPES = new Set(['text', 'textarea', 'select', 'multiselect']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function getDefaultFormConfig(displayName = '专属红娘'): FormConfig {
  return {
    title: '缘分登记表',
    subtitle: '真实填写真诚交友，一对一精准牵线',
    intro: `您好，我是${displayName}，请认真填写以下基本资料，所有隐私信息将严格加密保护，仅用于婚恋匹配服务。`,
    contactWechat: '',
    themeColor: '#e11d48',
    privacyNotice: '您的手机号、身份证号与生活照均经过加密存储，仅用于专属红娘一对一审核与匹配，绝不对外公开。',
    extraFields: [],
  };
}

export function parseFormConfig(rawJson: string | null | undefined, displayName?: string): FormConfig {
  const fallback = getDefaultFormConfig(displayName);
  if (!rawJson) return fallback;
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    const rawExtra = Array.isArray(parsed.extraFields)
      ? parsed.extraFields
      : Array.isArray(parsed.extra_fields)
        ? parsed.extra_fields
        : [];
    const extraFields: ExtraFieldDef[] = [];
    for (const item of rawExtra) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const type = String(rec.type ?? 'text');
      if (!ALLOWED_FIELD_TYPES.has(type)) continue;
      const id = String(rec.id ?? '').trim();
      const label = String(rec.label ?? '').trim();
      if (!id || !label) continue;
      const options = Array.isArray(rec.options)
        ? rec.options.map((o) => String(o).trim()).filter(Boolean)
        : undefined;
      extraFields.push({
        id,
        label,
        type: type as ExtraFieldDef['type'],
        required: Boolean(rec.required),
        placeholder: typeof rec.placeholder === 'string' ? rec.placeholder : undefined,
        options,
      });
    }

    const themeColor = String(parsed.themeColor ?? parsed.theme_color ?? fallback.themeColor);
    return {
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : fallback.title,
      subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : fallback.subtitle,
      intro: typeof parsed.intro === 'string' ? parsed.intro : fallback.intro,
      contactWechat:
        typeof parsed.contactWechat === 'string'
          ? parsed.contactWechat
          : typeof parsed.contact_wechat === 'string'
            ? parsed.contact_wechat
            : fallback.contactWechat,
      themeColor: HEX_COLOR_RE.test(themeColor) ? themeColor : fallback.themeColor,
      privacyNotice:
        typeof parsed.privacyNotice === 'string'
          ? parsed.privacyNotice
          : typeof parsed.privacy_notice === 'string'
            ? parsed.privacy_notice
            : fallback.privacyNotice,
      extraFields: extraFields.slice(0, 15),
    };
  } catch {
    return fallback;
  }
}

export function validateAndNormalizeFormConfig(input: unknown): FormConfig {
  if (!input || typeof input !== 'object') {
    throw new AppError(400, 'INVALID_FORM_CONFIG', '表单配置格式不正确');
  }

  const obj = input as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (title.length < 1 || title.length > 50) {
    throw new AppError(400, 'INVALID_FORM_CONFIG', '表单主标题长度须在 1~50 字之间');
  }

  const subtitle = typeof obj.subtitle === 'string' ? obj.subtitle.trim() : '';
  if (subtitle.length > 120) {
    throw new AppError(400, 'INVALID_FORM_CONFIG', '副标题长度不能超过 120 字');
  }

  const intro = typeof obj.intro === 'string' ? obj.intro.trim() : '';
  if (intro.length > 500) {
    throw new AppError(400, 'INVALID_FORM_CONFIG', '红娘自我介绍长度不能超过 500 字');
  }

  const contactWechat = typeof obj.contactWechat === 'string' ? obj.contactWechat.trim() : '';
  if (contactWechat.length > 64) {
    throw new AppError(400, 'INVALID_FORM_CONFIG', '联系微信号长度不能超过 64 字符');
  }

  const themeColorRaw = typeof obj.themeColor === 'string' ? obj.themeColor.trim() : '#e11d48';
  const themeColor = HEX_COLOR_RE.test(themeColorRaw) ? themeColorRaw : '#e11d48';

  const privacyNotice = typeof obj.privacyNotice === 'string' ? obj.privacyNotice.trim() : '';
  if (privacyNotice.length > 500) {
    throw new AppError(400, 'INVALID_FORM_CONFIG', '隐私补充文案不能超过 500 字');
  }

  const rawExtra = obj.extraFields ?? [];
  if (!Array.isArray(rawExtra)) {
    throw new AppError(400, 'INVALID_FORM_CONFIG', '附加题必须为数组');
  }
  if (rawExtra.length > 15) {
    throw new AppError(400, 'TOO_MANY_EXTRA_FIELDS', '附加题数量不能超过 15 道');
  }

  const seenIds = new Set<string>();
  const extraFields: ExtraFieldDef[] = [];

  for (let i = 0; i < rawExtra.length; i++) {
    const raw = rawExtra[i];
    if (!raw || typeof raw !== 'object') {
      throw new AppError(400, 'INVALID_EXTRA_FIELD', `第 ${i + 1} 道附加题格式不正确`);
    }
    const rec = raw as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `ef_${i + 1}`;
    if (seenIds.has(id)) {
      throw new AppError(400, 'DUPLICATE_EXTRA_FIELD_ID', `附加题标识重复：${id}`);
    }
    seenIds.add(id);

    const label = typeof rec.label === 'string' ? rec.label.trim() : '';
    if (label.length < 1 || label.length > 40) {
      throw new AppError(400, 'INVALID_EXTRA_FIELD', `第 ${i + 1} 道附加题题干长度须在 1~40 字之间`);
    }

    const type = typeof rec.type === 'string' ? rec.type.trim() : '';
    if (!ALLOWED_FIELD_TYPES.has(type)) {
      throw new AppError(400, 'INVALID_EXTRA_FIELD', `第 ${i + 1} 道附加题类型不支持：${type}`);
    }

    const required = Boolean(rec.required);
    const placeholder =
      typeof rec.placeholder === 'string' ? rec.placeholder.trim().slice(0, 80) : undefined;

    let options: string[] | undefined;
    if (type === 'select' || type === 'multiselect') {
      if (!Array.isArray(rec.options)) {
        throw new AppError(400, 'INVALID_EXTRA_FIELD', `选择题「${label}」必须提供选项列表`);
      }
      options = rec.options
        .map((o) => String(o ?? '').trim())
        .filter((o) => o.length > 0)
        .slice(0, 30);
      if (options.length === 0) {
        throw new AppError(400, 'INVALID_EXTRA_FIELD', `选择题「${label}」至少需要 1 个有效选项`);
      }
    }

    extraFields.push({
      id,
      label,
      type: type as ExtraFieldDef['type'],
      required,
      ...(placeholder ? { placeholder } : {}),
      ...(options ? { options } : {}),
    });
  }

  return {
    title,
    subtitle,
    intro,
    contactWechat,
    themeColor,
    privacyNotice,
    extraFields,
  };
}
