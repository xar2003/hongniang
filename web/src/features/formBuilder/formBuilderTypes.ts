import type { ExtraFieldDef } from '@/types';

export interface EditableExtraField {
  id: string;
  label: string;
  type: ExtraFieldDef['type'];
  required: boolean;
  placeholder: string;
  optionsText: string;
}

export interface FormBasicState {
  title: string;
  subtitle: string;
  intro: string;
  contactWechat: string;
  themeColor: string;
  privacyNotice: string;
}

export interface FormMetaState {
  qrCode: string;
  orgName: string;
  displayName: string;
}

export interface ExtraFieldPreset {
  label: string;
  type: ExtraFieldDef['type'];
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export const MAX_EXTRA_FIELDS = 15;

export const THEME_SWATCHES = [
  { name: '玫瑰红', hex: '#e11d48' },
  { name: '浪漫粉', hex: '#db2777' },
  { name: '典雅紫', hex: '#7c3aed' },
  { name: '信任蓝', hex: '#2563eb' },
  { name: '翡翠绿', hex: '#059669' },
] as const;

export const FIELD_TYPE_OPTIONS: Array<{ value: ExtraFieldDef['type']; label: string }> = [
  { value: 'text', label: '单行文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'select', label: '单选题' },
  { value: 'multiselect', label: '多选题' },
];

export const LOCKED_CORE_FIELDS = [
  { name: '姓名', tag: '必填' },
  { name: '性别', tag: '必填' },
  { name: '手机号', tag: '必填 · 查重加密' },
  { name: '身份证号', tag: '选填 · 国标粗判' },
  { name: '出生年份', tag: '自动/手选' },
  { name: '婚姻状况', tag: '核心字段' },
  { name: '身高 / 体重', tag: '核心字段' },
  { name: '最高学历', tag: '核心字段' },
  { name: '从事职业', tag: '核心字段' },
  { name: '年收入范围', tag: '核心字段' },
  { name: '现居城市', tag: '核心字段' },
  { name: '微信号', tag: '选填' },
  { name: '择偶期望', tag: '核心字段' },
  { name: '个人生活照', tag: '自动压缩上传' },
] as const;

export const QUICK_PRESETS: ExtraFieldPreset[] = [
  {
    label: '是否有房有车',
    type: 'select',
    required: false,
    options: ['有房有车', '有房无车', '有车无房', '计划购置'],
  },
  {
    label: '是否接受异地/跨城发展',
    type: 'select',
    required: false,
    options: ['仅限同城', '可接受周边城市', '全国均可商量'],
  },
  {
    label: '期待结婚时间',
    type: 'select',
    required: false,
    options: ['半年内', '1年内', '1~2年', '顺其自然'],
  },
  {
    label: '个人兴趣爱好',
    type: 'multiselect',
    required: false,
    options: ['旅行', '美食烹饪', '运动健身', '阅读电影', '音乐艺术', '宠物'],
  },
];

export function parseOptionsText(raw: string): string[] {
  const parts = raw
    .split(/[\n,，、]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(parts));
}

export function generateFieldId(): string {
  return `ef_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
