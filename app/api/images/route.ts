import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { BUCKET, validId, whoIs } from '@/lib/server/auth';
import { safeFetch } from '@/lib/server/safeFetch';
import type { Asset } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Copies an article's pictures into private storage, resized to what a reading column needs.
export async function POST(req: Request) {
  const who = await whoIs(req);
  if (who instanceof NextResponse) return who;
  if (!who.uid) return NextResponse.json({ assets: {}, failed: [] });

  const body = (await req.json().catch(() => ({}))) as { id?: unknown; page?: unknown; srcs?: unknown };
  if (!validId(body.id) || !Array.isArray(body.srcs) || body.srcs.length > 6) {
    return NextResponse.json({ error: 'That request is not valid.' }, { status: 400 });
  }
  const assets: Record<string, Asset> = {};
  const failed: string[] = [];
  await Promise.all(
    body.srcs.map(String).map(async (src) => {
      try {
        const got = await safeFetch(src, {
          accept: 'image/avif,image/webp,image/*,*/*;q=0.5',
          maxBytes: 20_000_000,
          timeout: 20_000,
          referer: typeof body.page === 'string' ? body.page : undefined,
        });
        const { data, info } = await sharp(got.body, { animated: true, limitInputPixels: 100_000_000 })
          .rotate()
          .resize({ width: 1600, withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer({ resolveWithObject: true });
        const path = `${who.uid}/${body.id}/${createHash('sha256').update(src).digest('hex').slice(0, 24)}.webp`;
        const up = await who.client.storage.from(BUCKET).upload(path, data, { contentType: 'image/webp', upsert: true });
        if (up.error) throw up.error;
        assets[src] = { path, w: info.width, h: info.pageHeight ?? info.height, bytes: data.length };
      } catch {
        failed.push(src);
      }
    }),
  );
  return NextResponse.json({ assets, failed });
}
