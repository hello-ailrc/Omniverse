// Page HTML in, article out. Pure: no network and no storage, so it is easy to test.
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import type { Block, Issue } from '../types';
import { safeDecode, toBlocks } from './blocks';
import { absolute, prepare } from './prepare';
import { ruleFor } from './sites';

export type Extracted = {
  title: string;
  byline?: string;
  site: string;
  excerpt?: string;
  image?: string;
  lang?: string;
  published?: string;
  blocks: Block[];
  issues: Issue[];
};

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const wordsIn = (s: string) => (s.match(/\S+/g) ?? []).length;
const words = (blocks: Block[]) => blocks.reduce((n, b) => n + wordsIn(b.text), 0);

type Ld = { type?: string; free?: boolean; body?: string; author?: string; date?: string; title?: string };

function readLd(doc: Document): Ld {
  const out: Ld = {};
  const visit = (o: unknown, depth: number): void => {
    if (!o || typeof o !== 'object' || depth > 4) return;
    if (Array.isArray(o)) return o.forEach((x) => visit(x, depth + 1));
    const r = o as Record<string, unknown>;
    if (/Article|BlogPosting|Report/.test(String(r['@type'] ?? ''))) {
      if (/^false$/i.test(String(r.isAccessibleForFree))) out.free = false;
      if (typeof r.articleBody === 'string') out.body ??= r.articleBody;
      if (typeof r.datePublished === 'string') out.date ??= r.datePublished;
      if (typeof r.headline === 'string') out.title ??= r.headline;
      const names = [r.author].flat().map((a) => (typeof a === 'string' ? a : (a as { name?: unknown } | null)?.name));
      const author = names.filter((x) => typeof x === 'string').join(', ');
      if (author) out.author ??= author;
    }
    if (r['@graph']) visit(r['@graph'], depth + 1);
  };
  doc.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try {
      visit(JSON.parse(s.textContent ?? ''), 0);
    } catch {
      // Broken metadata is common and harmless.
    }
  });
  return out;
}

// The page's own article element, used to check that nothing was left behind.
function articleElement(doc: Document): Element | null {
  const body = doc.querySelectorAll('[itemprop="articleBody"]');
  if (body.length === 1) return body[0];
  const arts = Array.from(doc.querySelectorAll('article')).filter((a) => !a.parentElement?.closest('article'));
  return arts.length === 1 ? arts[0] : null;
}

function parse(html: string): Document {
  return parseHTML(/<html[\s>]/i.test(html) ? html : `<!doctype html><html><head></head><body>${html}</body></html>`).document as unknown as Document;
}

const PAYWALL = /(subscribe|sign in|log in|register|become a member|create (a|an) (free )?account)[^.]{0,40}(to (continue|keep|read|unlock)|for full access)|this (article|post|story|content) is (for|only available to) (paid |paying )?(subscribers|members)|member-only story|already a subscriber\?/i;

export function extractArticle(html: string, pageUrl: string): Extracted {
  const url = new URL(pageUrl);
  const doc = parse(html);
  const rule = ruleFor(url);
  const ld = readLd(doc);
  const meta = (...names: string[]) => {
    for (const n of names) {
      const v = clean(doc.querySelector(`meta[property="${n}"],meta[name="${n}"],meta[itemprop="${n}"]`)?.getAttribute('content'));
      if (v) return v;
    }
    return undefined;
  };
  const info = {
    title: meta('og:title', 'twitter:title'),
    site: meta('og:site_name', 'application-name'),
    image: absolute(meta('og:image', 'twitter:image'), pageUrl) ?? undefined,
    excerpt: meta('og:description', 'description'),
    byline: meta('author', 'article:author'),
    published: meta('article:published_time', 'datePublished', 'date') ?? ld.date,
    lang: clean(doc.documentElement.getAttribute('lang')).slice(0, 12) || undefined,
  };
  const rawMath = /mathjax|katex/i.test(html);
  const docTitle = clean(doc.querySelector('head title, title')?.textContent);
  const h1s = Array.from(doc.querySelectorAll('h1')).map((h) => clean(h.textContent)).filter(Boolean);
  const pageText = clean(doc.body?.textContent);
  const emptyApp = !!doc.querySelector('#root:empty,#app:empty,#__next:empty');

  prepare(doc, pageUrl, rule);

  // What the page itself calls the article, measured before anything is thrown away.
  const own = articleElement(doc);
  const reference = own ? toBlocks(own.cloneNode(true) as Element, { rawMath }) : null;
  const footnotes = new Map<string, Element>();
  doc.querySelectorAll('a[href^="#"]').forEach((a) => {
    const id = safeDecode(a.getAttribute('href')!.slice(1));
    if (!/fn|note|cite|ref/i.test(id) || /back|fnref|noteref|cite_ref/i.test(id)) return;
    const target = doc.getElementById(id);
    const box = target?.closest('.footnotes,[role="doc-endnotes"],section[data-footnotes],ol,ul') ?? target;
    if (box && box !== doc.body) footnotes.set(id, box.cloneNode(true) as Element);
  });

  let blocks: Block[] = [];
  let title = '';
  let byline = '';
  let site = '';
  const chosen = rule?.content ? doc.querySelector(rule.content) : null;
  if (chosen) {
    title = clean(doc.querySelector('h1')?.textContent);
    blocks = toBlocks(chosen.cloneNode(true) as Element, { rawMath });
  }
  if (words(blocks) < 40) {
    const art = new Readability(doc, { keepClasses: true }).parse();
    title = clean(art?.title) || title;
    byline = clean(art?.byline);
    site = clean(art?.siteName);
    if (art?.content) {
      const holder = parse(art.content).body;
      // Footnotes look like page furniture to the extractor, so put back any that were linked.
      const added = new Set<string>();
      footnotes.forEach((box, id) => {
        const linked = Array.from(holder.querySelectorAll('a[href^="#"]')).some((a) => safeDecode(a.getAttribute('href')!.slice(1)) === id);
        if (!linked || holder.ownerDocument.getElementById(id) || added.has(box.outerHTML)) return;
        added.add(box.outerHTML);
        const wrap = holder.ownerDocument.createElement('div');
        wrap.innerHTML = '<hr>' + box.outerHTML;
        holder.appendChild(wrap);
      });
      blocks = toBlocks(holder, { rawMath });
    }
  }

  // Some pages carry the full text only in their metadata.
  if (ld.body && wordsIn(ld.body) > words(blocks) * 1.5 && wordsIn(ld.body) > 120) {
    blocks = ld.body.split(/\n+/).map(clean).filter(Boolean).map((text) => ({ type: 'p' as const, text }));
  }

  // A picture above the first paragraph is usually part of the article's own header.
  const pics = (list: Block[]) => list.filter((b) => b.type === 'img');
  if (reference && blocks.length) {
    const have = new Set(pics(blocks).map((b) => b.src));
    const firstText = reference.findIndex((b) => b.type === 'p' && wordsIn(b.text) > 25);
    const hero = reference.slice(0, Math.max(0, firstText)).find((b) => b.type === 'img');
    if (hero && !have.has(hero.src) && blocks[0].type !== 'img') blocks.unshift(hero);
  }

  const same = (a: string, b: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  title = info.title || ld.title || title || docTitle || url.hostname;
  // Page titles often carry the site's name; the page's own heading does not.
  const heading = h1s.find((h) => h.length > 3 && h !== title && title.includes(h) && !/^(blog|news|home)$/i.test(h));
  if (heading && !same(heading, info.site ?? '')) title = heading;
  // The heading is shown separately, so drop a repeat of it.
  const h = blocks.slice(0, 3).findIndex((b) => b.type === 'h' && same(b.text, title));
  if (h >= 0) blocks.splice(h, 1);

  return {
    title,
    byline: byline || info.byline?.replace(/^https?:\S+$/, '') || ld.author || undefined,
    site: info.site || site || url.hostname.replace(/^www\./, ''),
    excerpt: info.excerpt?.slice(0, 400),
    image: info.image,
    lang: info.lang,
    published: info.published && !Number.isNaN(Date.parse(info.published)) ? new Date(info.published).toISOString() : undefined,
    blocks,
    issues: findIssues(blocks, chosen ? null : reference, { free: ld.free, pageText, emptyApp }),
  };
}

function findIssues(blocks: Block[], ref: Block[] | null, page: { free?: boolean; pageText: string; emptyApp: boolean }): Issue[] {
  const issues: Issue[] = [];
  const total = words(blocks);
  const add = (code: string, message: string) => issues.push({ code, message });
  if (total < 500 && (page.free === false || PAYWALL.test(page.pageText))) {
    add('paywall', 'This looks like a preview: the site asks for a sign-in or subscription.');
  } else if (total < 60 && (page.emptyApp || /enable javascript|requires javascript/i.test(page.pageText))) {
    add('script', 'This page builds itself in the browser, so little or nothing could be read.');
  } else if (total < 60) {
    add('short', 'Very little text was found on this page.');
  }
  if (ref && total) {
    if (total < words(ref) * 0.6) add('partial', 'Part of the article text may be missing.');
    const missing = (type: Block['type'], one: string, many: string) => {
      const n = ref.filter((b) => b.type === type).length - blocks.filter((b) => b.type === type).length;
      if (n > 0) add(type, `${n} ${n === 1 ? one : many} may be missing.`);
    };
    missing('img', 'image', 'images');
    missing('code', 'code block', 'code blocks');
    missing('table', 'table', 'tables');
  }
  return issues;
}
