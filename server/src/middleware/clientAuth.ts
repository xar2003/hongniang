import type { FastifyReply, FastifyRequest } from 'fastify';
import jwt from 'jsonwebtoken';
import type { AppConfig } from '../config.js';
import type { AppContext } from '../context.js';
import type { SubmissionRow } from '../types.js';
import { AppError } from '../utils/errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    currentClient?: SubmissionRow;
  }
}

export interface ClientJwtPayload {
  tokenType: 'client';
  sub: string;
  submissionId: number;
  guestCode: string;
}

export function signClientToken(
  submissionId: number,
  guestCode: string,
  config: AppConfig
): string {
  const payload: ClientJwtPayload = {
    tokenType: 'client',
    sub: String(submissionId),
    submissionId: Number(submissionId),
    guestCode: String(guestCode),
  };
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function verifyClientJwtString(token: string, config: AppConfig): ClientJwtPayload {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    if (decoded.tokenType !== 'client') {
      throw new AppError(401, 'INVALID_TOKEN', '令牌类型不匹配，请使用嘉宾账号登录交友圈');
    }
    const subStr = String(decoded.sub ?? decoded.submissionId ?? '').trim();
    const submissionId = Number.parseInt(subStr, 10);
    const guestCode = String(decoded.guestCode ?? '').trim();
    if (!Number.isInteger(submissionId) || submissionId <= 0 || !guestCode) {
      throw new AppError(401, 'INVALID_TOKEN', '嘉宾登录凭证无效，请重新登录');
    }
    return {
      tokenType: 'client',
      sub: String(submissionId),
      submissionId,
      guestCode,
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(401, 'INVALID_TOKEN', '登录状态已失效，请重新登录');
  }
}

function extractOptionalBearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header || typeof header !== 'string') {
    return null;
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return null;
  }
  return match[1].trim();
}

export function verifyClientToken(request: FastifyRequest, ctx: AppContext): SubmissionRow {
  const header = request.headers.authorization;
  if (!header || typeof header !== 'string') {
    throw new AppError(401, 'UNAUTHORIZED', '请先登录嘉宾账号后再操作');
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    throw new AppError(401, 'INVALID_TOKEN', '认证令牌格式不正确');
  }

  const payload = verifyClientJwtString(match[1].trim(), ctx.config);

  const row = ctx.db
    .prepare(
      `SELECT
         s.*,
         ou.display_name AS owner_display_name,
         su.display_name AS source_display_name
       FROM submissions s
       LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
       LEFT JOIN users su ON su.id = s.source_matchmaker_id
       WHERE s.id = ?`
    )
    .get(payload.submissionId) as unknown as SubmissionRow | undefined;

  if (!row) {
    throw new AppError(401, 'INVALID_TOKEN', '嘉宾档案不存在或已被移除，请重新登录');
  }
  if (row.status === 'invalid') {
    throw new AppError(401, 'CLIENT_ACCOUNT_INVALID', '该嘉宾档案已失效，请联系专属红娘');
  }
  if (String(row.guest_code ?? '').toUpperCase() !== payload.guestCode.toUpperCase()) {
    throw new AppError(401, 'INVALID_TOKEN', '嘉宾编号凭证已变更，请重新登录');
  }

  return row;
}

export function createRequireClientAuth(ctx: AppContext) {
  return async function requireClientAuth(
    request: FastifyRequest,
    _reply: FastifyReply
  ): Promise<void> {
    request.currentClient = verifyClientToken(request, ctx);
  };
}

export function createOptionalClientAuth(ctx: AppContext) {
  return async function optionalClientAuth(
    request: FastifyRequest,
    _reply: FastifyReply
  ): Promise<void> {
    const token = extractOptionalBearerToken(request);
    if (!token) {
      request.currentClient = undefined;
      return;
    }
    try {
      request.currentClient = verifyClientToken(request, ctx);
    } catch {
      // Gracefully fall back to anonymous browsing when optional client token is invalid/expired/staff
      request.currentClient = undefined;
    }
  };
}
