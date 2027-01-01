'use client';
// Saving: sends a link or a captured page to the server, stores the result on this device,
// then copies the pictures into private storage.
import { reanchor } from './anchor';
import * as store from './store';
import { accessToken } from './sync';
import { buildText } from './text';
import type { Asset, Block, Doc, Issue } from './types';

type Reply = Omit<Doc, 'id' | 'savedAt' | 'words' | 'pos' | 'blocks'> & { url: string; blocks: Block[]; issues: Issue[]; pageBytes?: number };

async function post(path: string, body: unknown, zip = false): Promise<Response> {
  const token = await accessToken();
  const json = JSON.stringify(body);
  return fetch(path, {
    method: 'POST',
    headers: {
      'content-type': zip ? 'application/gzip' : 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: zip ? await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob() : json,
  });
}

// The same page often arrives with different tracking tags.
export function sameKey(raw: string): string {
  try {
    const u = new URL(raw);
    [...u.searchParams.keys()].forEach((k) => {
      if (/^(utm_|fbclid|gclid|mc_|igshid|ref$|ref_src$|source$)/.test(k)) u.searchParams.delete(k);
    });
    u.searchParams.sort();
    return (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + u.search).toLowerCase();
  } catch {
    return raw;
  }
}

export type Saved = { id: string; issues: Issue[]; again: boolean };
type Source = { url: string; html?: string; stored?: boolean };

async function run(src: Source, id: string): Promise<Saved> {
  const res = await post('/api/extract', { ...src, id }, !!src.html);
  const data = (await res.json().catch(() => null)) as (Reply & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error || (res.status === 413 ? 'That page is too large to save.' : 'The page could not be saved.'));

  const old = await store.getDoc(id);
  const { pageBytes, ...article } = data;
  const words = buildText(data.blocks).tokens.length;
  const imageBytes = Object.values(old?.assets ?? {}).reduce((n, a) => n + a.bytes, 0);
  await store.saveDoc({
    ...article,
    url: old?.url ?? src.url,
    id,
    savedAt: old?.savedAt ?? Date.now(),
    words,
    pos: old?.words ? Math.min(words, Math.round((old.pos / old.words) * words)) : 0,
    assets: old?.assets ?? {},
    bytes: imageBytes + (pageBytes ?? Math.max(0, (old?.bytes ?? 0) - imageBytes)),
    contentAt: Date.now(),
  });
  if (old) {
    const marks = await store.getMarks(id);
    await store.putMarks(id, reanchor(marks, data.blocks, old.blocks.length));
  }
  await store.setImageTodo(id, true);
  store.announce(new Set([id]));
  return { id, issues: data.issues, again: !!old };
}

// Saving a page that is already in the library refreshes it and keeps its marks.
export async function save(src: Source): Promise<Saved> {
  const key = sameKey(src.url);
  const known = (await store.listDocs()).find((d) => d.url && sameKey(d.url) === key);
  return run(src, known?.id ?? store.newId());
}

function textToBlocks(text: string): Block[] {
  return text
    .split(/\n\s*\n|\r\n\s*\r\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((p) => ({ type: 'p' as const, text: p }));
}

export async function saveText(title: string, text: string): Promise<string> {
  const blocks = textToBlocks(text);
  const id = store.newId();
  const words = buildText(blocks).tokens.length;
  await store.saveDoc({ id, title: title.trim() || blocks[0].text.slice(0, 70), site: 'Pasted text', savedAt: Date.now(), words, pos: 0, blocks, contentAt: Date.now() });
  return id;
}

export async function readAgain(id: string, stored: boolean): Promise<Saved> {
  const doc = await store.getDoc(id);
  if (!doc?.url) throw new Error('This article has no web address.');
  return run({ url: doc.url, stored }, id);
}

const busy = new Map<string, Promise<void>>();

export function storeImages(id: string): Promise<void> {
  const now = busy.get(id);
  if (now) return now;
  const work = (async () => {
    if (!(await accessToken())) return; // resumes once signed in
    const doc = await store.getDoc(id);
    const srcs = [...new Set((doc?.blocks ?? []).map((b) => b.src).filter((s): s is string => !!s && !s.startsWith('data:') && !doc?.assets?.[s]))];
    for (let i = 0; i < srcs.length; i += 4) {
      const res = await post('/api/images', { id, page: doc!.url, srcs: srcs.slice(i, i + 4) });
      if (!res.ok) return; // tried again next time the app opens
      const { assets } = (await res.json()) as { assets: Record<string, Asset> };
      const added = Object.values(assets).reduce((n, a) => n + a.bytes, 0);
      if (added) await store.patchDoc(id, (d) => ({ assets: { ...d.assets, ...assets }, bytes: (d.bytes ?? 0) + added }));
    }
    await store.setImageTodo(id, false);
  })()
    .catch(() => undefined)
    .finally(() => busy.delete(id));
  busy.set(id, work);
  return work;
}

export async function resumeImages(): Promise<void> {
  for (const id of await store.imageTodo()) await storeImages(id);
}
