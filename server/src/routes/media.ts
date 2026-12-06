import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { createRequireAuth } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import { resolveUploadPath } from '../utils/image.js';

export function registerMediaRoutes(app: FastifyInstance, ctx: AppContext): void {
  const requireAuth = createRequireAuth(ctx);

  app.get<{ Params: { photoId: string }; Querystring: { type?: string } }>(
    '/api/media/:photoId',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const photoId = (request.params.photoId || '').trim();
      if (!photoId) {
        throw new AppError(400, 'INVALID_PHOTO_ID', '无效的照片 ID');
      }

      const row = ctx.db
        .prepare(
          `SELECT
             p.id, p.submission_id, p.orig_path, p.thumb_path, p.mime_type,
             s.owner_matchmaker_id
           FROM submission_photos p
           INNER JOIN submissions s ON s.id = p.submission_id
           WHERE p.id = ?`
        )
        .get(photoId) as
        | {
            id: string;
            submission_id: number;
            orig_path: string;
            thumb_path: string;
            mime_type: string;
            owner_matchmaker_id: number;
          }
        | undefined;

      if (!row) {
        throw new AppError(404, 'PHOTO_NOT_FOUND', '未找到对应的照片记录');
      }

      const user = request.currentUser!;
      if (user.role !== 'admin' && Number(row.owner_matchmaker_id) !== Number(user.id)) {
        throw new AppError(403, 'FORBIDDEN', '无权查看其他红娘名下客户的照片');
      }

      const reqType = request.query?.type === 'orig' ? 'orig' : 'thumb';
      const relPath = reqType === 'orig' ? String(row.orig_path) : String(row.thumb_path);
      const absPath = resolveUploadPath(ctx.config.uploadsDir, relPath);

      if (!fs.existsSync(absPath)) {
        throw new AppError(404, 'PHOTO_FILE_MISSING', '照片文件已被清理或不存在');
      }

      reply
        .header('Content-Type', String(row.mime_type || 'image/webp'))
        .header('Cache-Control', 'private, max-age=86400')
        .header('X-Content-Type-Options', 'nosniff');

      return reply.send(fs.createReadStream(absPath));
    }
  );
}
