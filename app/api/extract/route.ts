import { NextResponse } from 'next/server';
import { gunzipSync, gzipSync } from 'node:zlib';
import { extractArticle } from '@/lib/extract';
import { ruleFor } from '@/lib/extract/sites';
import { BUCKET, validId, whoIs } from '@/lib/server/auth';
import { FetchProblem, checkUrl, decodeHtml, safeFetch } from '@/lib/server/safeFetch';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_HTML = 25_000_000;
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// Reads an article from one of three places: its address, a page sent by the extension,
// or the copy kept when it was first saved. The page is stored so it can be read again later.
export async function POST(req: Request) {
  const who = await whoIs(req);
  if (who instanceof NextResponse) return who;

  let body: { id?: unknown; url?: unknown; html?: unknown; stored?: unknown };
  try {
    // Captured pages arrive compressed, because hosting limits the size of a request.
    const zipped = req.headers.get('content-type') === 'application/gzip';
    const raw = Buffer.from(await req.arrayBuffer());
    body = JSON.parse((zipped ? gunzipSync(raw, { maxOutputLength: MAX_HTML * 2 }) : raw).toString('utf8'));
  } catch {
    return fail('The page could not be received. It may be too large.', 400);
  }
  if (!validId(body.id)) return fail('That request is not valid.', 400);
  const path = who.uid ? `${who.uid}/${body.id}/page.html.gz` : null;

  try {
    let url = checkUrl(String(body.url));
    let html: string;
    let keep = true;
    if (typeof body.html === 'string') {
      html = body.html;
    } else if (body.stored) {
      const got = path ? await who.client!.storage.from(BUCKET).download(path) : null;
      if (!got?.data) return fail('There is no stored copy of this page.', 404);
      html = gunzipSync(Buffer.from(await got.data.arrayBuffer()), { maxOutputLength: MAX_HTML }).toString('utf8');
      keep = false;
    } else {
      const rule = ruleFor(url);
      const page = await safeFetch((rule?.fetchUrl?.(url) ?? url).href, {
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        maxBytes: MAX_HTML,
        timeout: 20_000,
      });
      if (/application\/pdf/.test(page.type)) return fail('PDFs cannot be saved yet.', 415);
      if (page.type && !/html|xml|text\/plain/.test(page.type)) return fail('That link is not a web page.', 415);
      html = decodeHtml(page.body, page.type);
      url = new URL(page.url);
    }

    const article = extractArticle(html, url.href);
    if (!article.blocks.length) {
      const why = article.issues[0]?.message ?? 'No readable article was found on that page.';
      return fail(`${why} Open it in your browser and save it with the extension, or paste the text.`, 422);
    }

    let pageBytes: number | undefined;
    if (keep && path) {
      // Scripts are dropped from the stored copy, apart from the ones that hold text.
      const slim =
        html.replace(/<script\b(?![^>]*(?:ld\+json|math\/tex))[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '') +
        (/mathjax|katex/i.test(html) ? '<!-- mathjax -->' : ''); // the extractor looks for this name
      const zipped = gzipSync(slim);
      const up = await who.client!.storage.from(BUCKET).upload(path, zipped, { contentType: 'application/gzip', upsert: true });
      if (up.error) console.error('page copy not stored:', up.error.message);
      else pageBytes = zipped.length;
    }
    return NextResponse.json({ ...article, url: url.href, pageBytes });
  } catch (e) {
    if (e instanceof FetchProblem) return fail(e.message, e.status);
    console.error('extract failed', e);
    return fail('The page could not be read.', 500);
  }
}
