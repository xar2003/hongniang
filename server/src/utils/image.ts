import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { AppError } from './errors.js';

export interface ProcessedPhoto {
  photoId: string;
  origRelPath: string;
  thumbRelPath: string;
  sizeBytes: number;
  previewDataUrl: string;
}

const ALLOWED_IMAGE_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp', 'gif', 'heif', 'heic', 'avif', 'tiff']);

export async function processUploadedPhoto(
  buffer: Buffer,
  uploadsDir: string
): Promise<ProcessedPhoto> {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'EMPTY_IMAGE', '上传的图片文件为空');
  }

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer, { failOn: 'error' }).metadata();
  } catch {
    throw new AppError(400, 'INVALID_IMAGE', '无法解析图片文件，请上传有效的 JPG/PNG/WebP 图片');
  }

  if (!metadata.format || !ALLOWED_IMAGE_FORMATS.has(metadata.format.toLowerCase())) {
    throw new AppError(400, 'UNSUPPORTED_IMAGE_FORMAT', '不支持的图片格式，请上传 JPG、PNG 或 WebP 图片');
  }

  if (!metadata.width || !metadata.height) {
    throw new AppError(400, 'INVALID_IMAGE', '图片尺寸无效');
  }

  const now = new Date();
  const monthFolder = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const targetDir = path.join(uploadsDir, monthFolder);
  fs.mkdirSync(targetDir, { recursive: true });

  const photoId = crypto.randomUUID().replace(/-/g, '');
  const origName = `orig_${photoId}.webp`;
  const thumbName = `thumb_${photoId}.webp`;
  const origRelPath = `${monthFolder}/${origName}`;
  const thumbRelPath = `${monthFolder}/${thumbName}`;
  const origAbsPath = path.join(targetDir, origName);
  const thumbAbsPath = path.join(targetDir, thumbName);

  const [origBuf, thumbBuf] = await Promise.all([
    sharp(buffer)
      .rotate()
      .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer(),
    sharp(buffer)
      .rotate()
      .resize({ width: 360, height: 360, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer(),
  ]);

  fs.writeFileSync(origAbsPath, origBuf);
  fs.writeFileSync(thumbAbsPath, thumbBuf);

  const sizeBytes = origBuf.length + thumbBuf.length;
  const previewDataUrl = `data:image/webp;base64,${thumbBuf.toString('base64')}`;

  return {
    photoId,
    origRelPath,
    thumbRelPath,
    sizeBytes,
    previewDataUrl,
  };
}

export function safeUnlinkFile(absPath: string): number {
  try {
    const st = fs.statSync(absPath);
    fs.unlinkSync(absPath);
    return st.size;
  } catch {
    return 0;
  }
}

export function resolveUploadPath(uploadsDir: string, relPath: string): string {
  const base = path.resolve(uploadsDir);
  const full = path.resolve(base, relPath);
  if (!full.startsWith(base + path.sep) && full !== base) {
    throw new AppError(400, 'INVALID_PATH', '非法文件路径');
  }
  return full;
}

export function cleanupOrphanedUploads(
  db: DatabaseSync,
  uploadsDir: string,
  maxAgeMs = 2 * 60 * 60 * 1000
): number {
  const cutoffIso = new Date(Date.now() - maxAgeMs).toISOString();
  const rows = db
    .prepare(
      `SELECT id, orig_path, thumb_path FROM submission_photos
       WHERE submission_id IS NULL AND created_at < ?`
    )
    .all(cutoffIso) as Array<{ id: string; orig_path: string; thumb_path: string }>;

  if (rows.length === 0) return 0;

  const delStmt = db.prepare(`DELETE FROM submission_photos WHERE id = ?`);
  for (const row of rows) {
    try {
      safeUnlinkFile(resolveUploadPath(uploadsDir, row.orig_path));
      safeUnlinkFile(resolveUploadPath(uploadsDir, row.thumb_path));
    } catch {
      // ignore path error
    }
    delStmt.run(row.id);
  }
  return rows.length;
}
