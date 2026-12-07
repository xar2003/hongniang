import fs from 'node:fs';
import path from 'node:path';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { createConfig, type AppConfigOverrides } from './config.js';
import type { AppContext } from './context.js';
import { initDatabase } from './db/index.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerClientRoutes } from './routes/client.js';
import { registerMatchmakerRoutes } from './routes/matchmaker.js';
import { registerMatchmakerBoardRoutes } from './routes/matchmakerBoard.js';
import { registerMediaRoutes } from './routes/media.js';
import { registerPublicRoutes } from './routes/public.js';
import { CaptchaService } from './utils/captcha.js';
import { AppError } from './utils/errors.js';
import { cleanupOrphanedUploads } from './utils/image.js';
import { SlidingWindowRateLimiter } from './utils/rateLimit.js';
import { renderShareHtmlWithMeta } from './utils/shareMetaHtml.js';
import { maybeRunScheduledDailyDigest } from './utils/webhook.js';

export interface CreatedApp {
  app: FastifyInstance;
  ctx: AppContext;
}

export async function createApp(overrides: AppConfigOverrides = {}): Promise<CreatedApp> {
  const config = createConfig(overrides);
  const db = await initDatabase(config);
  const captcha = new CaptchaService();

  const ctx: AppContext = {
    db,
    config,
    captcha,
    rateLimiters: {
      login: new SlidingWindowRateLimiter(15, 15 * 60 * 1000, config.disableRateLimit),
      publicUpload: new SlidingWindowRateLimiter(30, 10 * 60 * 1000, config.disableRateLimit),
      publicSubmit: new SlidingWindowRateLimiter(15, 10 * 60 * 1000, config.disableRateLimit),
      clientLogin: new SlidingWindowRateLimiter(15, 15 * 60 * 1000, config.disableRateLimit),
      clientMatchRequest: new SlidingWindowRateLimiter(10, 10 * 60 * 1000, config.disableRateLimit),
      clientForgotGuide: new SlidingWindowRateLimiter(10, 15 * 60 * 1000, config.disableRateLimit),
    },
  };

  const app = Fastify({
    logger: config.nodeEnv === 'test' ? false : { level: 'info' },
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
    exposedHeaders: ['Content-Disposition'],
  });

  await app.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024, // 10 MB per photo
      files: 1,
    },
  });

  // Security headers
  app.addHook('onSend', async (_request, reply, payload) => {
    if (!reply.hasHeader('X-Content-Type-Options')) {
      reply.header('X-Content-Type-Options', 'nosniff');
    }
    if (!reply.hasHeader('X-Frame-Options')) {
      reply.header('X-Frame-Options', 'SAMEORIGIN');
    }
    if (!reply.hasHeader('Referrer-Policy')) {
      reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    }
    return payload;
  });

  // Unified error handler
  app.setErrorHandler((err: FastifyError | AppError | Error, _request, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({
        error: err.message,
        code: err.code,
        ...(err.details !== undefined ? { details: err.details } : {}),
      });
    }

    const fastifyErr = err as FastifyError;
    if (fastifyErr.code === 'FST_REQ_FILE_TOO_LARGE') {
      return reply.code(400).send({
        error: '单张图片大小不能超过 10MB',
        code: 'FILE_TOO_LARGE',
      });
    }
    if (fastifyErr.code === 'FST_INVALID_MULTIPART_CONTENT_TYPE') {
      return reply.code(400).send({
        error: '请使用 multipart/form-data 格式上传图片',
        code: 'INVALID_MULTIPART',
      });
    }
    if (fastifyErr.statusCode && fastifyErr.statusCode >= 400 && fastifyErr.statusCode < 500) {
      return reply.code(fastifyErr.statusCode).send({
        error: fastifyErr.message || '请求参数有误',
        code: fastifyErr.code || 'BAD_REQUEST',
      });
    }

    app.log.error(err);
    return reply.code(500).send({
      error: '服务器内部错误，请稍后重试',
      code: 'INTERNAL_SERVER_ERROR',
    });
  });

  // Health check
  app.get('/api/health', async () => ({
    ok: true,
    time: new Date().toISOString(),
  }));

  // API routes
  registerAuthRoutes(app, ctx);
  registerPublicRoutes(app, ctx);
  registerClientRoutes(app, ctx);
  registerMatchmakerRoutes(app, ctx);
  registerMatchmakerBoardRoutes(app, ctx);
  registerAdminRoutes(app, ctx);
  registerMediaRoutes(app, ctx);

  // Serve built frontend SPA in production if web/dist exists
  const indexHtmlPath = path.join(config.webDistDir, 'index.html');
  const hasWebDist = fs.existsSync(indexHtmlPath);
  const baseIndexHtml = hasWebDist ? fs.readFileSync(indexHtmlPath, 'utf8') : '';

  if (hasWebDist) {
    await app.register(fastifyStatic, {
      root: config.webDistDir,
      prefix: '/',
      wildcard: false,
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const urlPath = request.url.split('?')[0];
    if (urlPath.startsWith('/api/') || urlPath === '/api') {
      return reply.code(404).send({
        error: '请求的接口不存在',
        code: 'NOT_FOUND',
      });
    }
    if (hasWebDist && request.method === 'GET') {
      const shareHtml = renderShareHtmlWithMeta(db, config, urlPath, baseIndexHtml);
      if (shareHtml !== null) {
        return reply.code(200).type('text/html; charset=utf-8').send(shareHtml);
      }
    }
    if (hasWebDist && (request.method === 'GET' || request.method === 'HEAD')) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({
      error: '请求的资源不存在',
      code: 'NOT_FOUND',
    });
  });

  // Periodic orphan upload cleanup (unref'd timer so tests/CLI exit cleanly)
  const cleanupTimer = setInterval(() => {
    try {
      cleanupOrphanedUploads(db, config.uploadsDir);
    } catch {
      // ignore
    }
  }, 60 * 60 * 1000);
  cleanupTimer.unref();

  // V1.2: Scheduled Daily Operational Digest check every 60s (disabled in test env)
  let digestTimer: ReturnType<typeof setInterval> | null = null;
  if (config.nodeEnv !== 'test') {
    digestTimer = setInterval(() => {
      void maybeRunScheduledDailyDigest(db, config, app.log).catch((err) => {
        app.log.warn({ err }, 'Daily digest scheduler tick failed');
      });
    }, 60 * 1000);
    digestTimer.unref();
  }

  app.addHook('onClose', async () => {
    clearInterval(cleanupTimer);
    if (digestTimer) {
      clearInterval(digestTimer);
    }
    try {
      db.close();
    } catch {
      // already closed
    }
  });

  return { app, ctx };
}
