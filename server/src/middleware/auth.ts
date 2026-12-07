import type { FastifyReply, FastifyRequest } from 'fastify';
import jwt from 'jsonwebtoken';
import type { AppConfig } from '../config.js';
import type { AppContext } from '../context.js';
import type { UserRole, UserRow } from '../types.js';
import { AppError } from '../utils/errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    currentUser?: UserRow;
  }
}

export interface JwtPayload {
  tokenType?: 'staff';
  sub: number;
  role: UserRole;
  username: string;
}

export function signAuthToken(user: UserRow, config: AppConfig): string {
  const payload: JwtPayload = {
    tokenType: 'staff',
    sub: Number(user.id),
    role: user.role,
    username: String(user.username),
  };
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAuthToken(token: string, config: AppConfig): JwtPayload {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    if (decoded.tokenType === 'client') {
      throw new AppError(401, 'INVALID_TOKEN', '客户端登录令牌无法访问管理后台，请使用员工账号登录');
    }
    if (decoded.tokenType !== undefined && decoded.tokenType !== 'staff') {
      throw new AppError(401, 'INVALID_TOKEN', '令牌类型无效，请重新登录');
    }
    const sub = Number(decoded.sub);
    const role = decoded.role as UserRole;
    const username = String(decoded.username ?? '');
    if (!Number.isInteger(sub) || (role !== 'admin' && role !== 'matchmaker')) {
      throw new Error('Invalid token claims');
    }
    return { tokenType: 'staff', sub, role, username };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(401, 'UNAUTHORIZED', '登录状态已失效，请重新登录');
  }
}

function extractBearerToken(request: FastifyRequest): string {
  const header = request.headers.authorization;
  if (!header || typeof header !== 'string') {
    throw new AppError(401, 'UNAUTHORIZED', '请先登录后再访问');
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    throw new AppError(401, 'UNAUTHORIZED', '认证令牌格式不正确');
  }
  return match[1].trim();
}

export function createRequireAuth(ctx: AppContext) {
  return async function requireAuth(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    const token = extractBearerToken(request);
    const payload = verifyAuthToken(token, ctx.config);

    const row = ctx.db
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(payload.sub) as UserRow | undefined;

    if (!row) {
      throw new AppError(401, 'UNAUTHORIZED', '账号不存在或已被移除，请重新登录');
    }
    if (Number(row.is_active) !== 1) {
      throw new AppError(401, 'ACCOUNT_DISABLED', '该账号已被停用，请联系管理员');
    }

    request.currentUser = row;
  };
}

export function createRequireAdmin(ctx: AppContext) {
  const requireAuth = createRequireAuth(ctx);
  return async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await requireAuth(request, reply);
    if (request.currentUser?.role !== 'admin') {
      throw new AppError(403, 'FORBIDDEN', '仅总管理员有权执行此操作');
    }
  };
}
