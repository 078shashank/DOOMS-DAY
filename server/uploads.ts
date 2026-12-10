import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';
import type { ImageSlot } from '../shared/types.js';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const LOCAL_UPLOAD_DIR = process.env.VERCEL
  ? path.resolve('/tmp', 'uploads')
  : path.resolve(process.cwd(), 'uploads');
const SAFE_FILENAME_REGEX = /^[a-f0-9-]+\.(jpg|png|webp)$/;

const SLOT_DIMENSION_RULES: Record<
  ImageSlot,
  { minW: number; minH: number; maxW: number; maxH: number }
> = {
  poster: { minW: 200, minH: 300, maxW: 5000, maxH: 7500 },
  backdrop: { minW: 600, minH: 320, maxW: 6000, maxH: 4000 },
  logo: { minW: 80, minH: 30, maxW: 5000, maxH: 3000 },
};

export interface ImageInspection {
  format: 'jpg' | 'png' | 'webp';
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
}

export function isBlobConfigured(): boolean {
  return Boolean((process.env.BLOB_READ_WRITE_TOKEN || '').trim());
}

function detectFormatFromMagicBytes(buf: Buffer): { format: 'jpg' | 'png' | 'webp'; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { format: 'png', mimeType: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { format: 'jpg', mimeType: 'image/jpeg' };
  }
  // WebP: RIFF .... WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { format: 'webp', mimeType: 'image/webp' };
  }
  return null;
}

function parsePngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height };
}

function parseJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 8 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buf[offset + 1];
    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      const height = buf.readUInt16BE(offset + 5);
      const width = buf.readUInt16BE(offset + 7);
      return { width, height };
    }
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segmentLength = buf.readUInt16BE(offset + 2);
    if (segmentLength < 2) return null;
    offset += 2 + segmentLength;
  }
  return null;
}

function parseWebpDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 30) return null;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width, height };
  }
  if (chunk === 'VP8 ') {
    // Simple lossy VP8 frame header
    if (buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return { width, height };
    }
  }
  if (chunk === 'VP8L') {
    if (buf[20] === 0x2f) {
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { width, height };
    }
  }
  return null;
}

export function inspectImageBuffer(buf: Buffer, slot: ImageSlot): ImageInspection {
  if (buf.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buf.length > MAX_UPLOAD_BYTES) {
    throw new Error('Image exceeds the 5 MB file size limit.');
  }
  const detected = detectFormatFromMagicBytes(buf);
  if (!detected) {
    throw new Error('Unsupported file format. Only valid JPEG, PNG, and WebP images are allowed.');
  }

  let dims: { width: number; height: number } | null = null;
  if (detected.format === 'png') dims = parsePngDimensions(buf);
  else if (detected.format === 'jpg') dims = parseJpegDimensions(buf);
  else if (detected.format === 'webp') dims = parseWebpDimensions(buf);

  if (!dims || dims.width <= 0 || dims.height <= 0) {
    throw new Error('Could not read valid image dimensions from the uploaded file.');
  }

  const rule = SLOT_DIMENSION_RULES[slot];
  if (
    dims.width < rule.minW ||
    dims.height < rule.minH ||
    dims.width > rule.maxW ||
    dims.height > rule.maxH
  ) {
    throw new Error(
      `Invalid ${slot} dimensions (${dims.width}x${dims.height}). Expected between ${rule.minW}x${rule.minH} and ${rule.maxW}x${rule.maxH}.`
    );
  }

  return {
    format: detected.format,
    mimeType: detected.mimeType,
    width: dims.width,
    height: dims.height,
  };
}

export async function storeValidatedImage(params: {
  buffer: Buffer;
  slot: ImageSlot;
}): Promise<{
  url: string;
  storage: 'vercel-blob' | 'local-fallback';
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
}> {
  const inspection = inspectImageBuffer(params.buffer, params.slot);
  const fileName = `${crypto.randomUUID()}.${inspection.format}`;

  if (isBlobConfigured()) {
    const { put } = await import('@vercel/blob');
    const blob = await put(`catalog/${params.slot}/${fileName}`, params.buffer, {
      access: 'public',
      contentType: inspection.mimeType,
      token: process.env.BLOB_READ_WRITE_TOKEN,
    });
    return {
      url: blob.url,
      storage: 'vercel-blob',
      width: inspection.width,
      height: inspection.height,
      mimeType: inspection.mimeType,
      sizeBytes: params.buffer.length,
    };
  }

  fs.mkdirSync(LOCAL_UPLOAD_DIR, { recursive: true });
  const targetPath = path.resolve(LOCAL_UPLOAD_DIR, fileName);
  if (!targetPath.startsWith(LOCAL_UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid upload target path.');
  }
  fs.writeFileSync(targetPath, params.buffer);

  return {
    url: `/api/uploads/${fileName}`,
    storage: 'local-fallback',
    width: inspection.width,
    height: inspection.height,
    mimeType: inspection.mimeType,
    sizeBytes: params.buffer.length,
  };
}

export function serveLocalUpload(req: Request, res: Response) {
  const rawName = String(req.params.filename || '');
  if (!SAFE_FILENAME_REGEX.test(rawName)) {
    return res.status(400).json({ error: 'Invalid asset filename.' });
  }
  const resolved = path.resolve(LOCAL_UPLOAD_DIR, rawName);
  if (!resolved.startsWith(LOCAL_UPLOAD_DIR + path.sep)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  if (!fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'Asset not found.' });
  }

  const ext = path.extname(resolved).toLowerCase();
  const contentType =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  return res.sendFile(resolved);
}
