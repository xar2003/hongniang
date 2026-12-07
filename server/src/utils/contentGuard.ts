import { AppError } from './errors.js';

const BLOCKED_MSG =
  '为保护隐私与防骚扰，留言内容禁止包含手机号、微信号、QQ号或网址链接，如需联系对方请使用「请红娘私密牵线」功能';

const SENSITIVE_WORD_MSG = '内容包含平台限制词汇，请文明规范表达后重试';

const RAW_MOBILE_REGEX = /(?<!\d)1[3-9]\d{9}(?!\d)/;
const LONG_DIGITS_REGEX = /\d{8,}/;
const CONTACT_KEYWORD_REGEX = /(微信|威信|微芯|v信|vx|wx|加我|扣扣|qq\s*[:：]?\s*\d{5,}|加个好友)/i;
const URL_REGEX = /(https?:\/\/|www\.|\.(com|cn|net|vip|xyz|uno)\b)/i;

export function parseBoardBannedWords(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of raw.split(/[\r\n,，、;；]+/)) {
    const cleaned = part.trim().toLowerCase();
    if (cleaned.length >= 2 && !seen.has(cleaned)) {
      seen.add(cleaned);
      tokens.push(cleaned);
    }
  }
  return tokens;
}

function assertCleanBoardText(trimmed: string, bannedWordsRaw?: string): void {
  // Collapse separators between digits (e.g. "138-1234-5678" or "138 1234 5678") to catch obfuscated phones
  const compactDigitsOnlyRuns = trimmed.replace(/(?<=\d)[\s\-_.·—–/]+(?=\d)/g, '');

  if (
    RAW_MOBILE_REGEX.test(trimmed) ||
    RAW_MOBILE_REGEX.test(compactDigitsOnlyRuns) ||
    LONG_DIGITS_REGEX.test(trimmed) ||
    CONTACT_KEYWORD_REGEX.test(trimmed) ||
    URL_REGEX.test(trimmed)
  ) {
    throw new AppError(400, 'CONTACT_INFO_BLOCKED', BLOCKED_MSG);
  }

  const bannedWords = parseBoardBannedWords(bannedWordsRaw);
  if (bannedWords.length > 0) {
    const lowerText = trimmed.toLowerCase();
    for (const word of bannedWords) {
      if (lowerText.includes(word)) {
        throw new AppError(400, 'SENSITIVE_WORD_BLOCKED', SENSITIVE_WORD_MSG);
      }
    }
  }
}

export function validateBoardContent(raw: unknown, bannedWordsRaw?: string): string {
  if (typeof raw !== 'string') {
    throw new AppError(400, 'INVALID_CONTENT', '留言内容必须为文本');
  }

  const trimmed = raw.trim();
  if (trimmed.length < 5 || trimmed.length > 300) {
    throw new AppError(400, 'INVALID_CONTENT', '留言内容长度须在 5~300 字之间');
  }

  assertCleanBoardText(trimmed, bannedWordsRaw);
  return trimmed;
}

export function validateBoardReplyContent(raw: unknown, bannedWordsRaw?: string): string {
  if (typeof raw !== 'string') {
    throw new AppError(400, 'INVALID_CONTENT', '回复内容必须为文本');
  }

  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 200) {
    throw new AppError(400, 'INVALID_CONTENT', '回复内容长度须在 2~200 字之间');
  }

  assertCleanBoardText(trimmed, bannedWordsRaw);
  return trimmed;
}
