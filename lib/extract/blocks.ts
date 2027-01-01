// Turns the article's HTML into the app's own blocks. Only known content comes through,
// so nothing from the page can run or restyle the app.
import type { Block, Span } from '../types';
import { languageOf } from './prepare';

const SKIP = new Set(['script', 'style', 'noscript', 'template', 'button', 'input', 'select', 'textarea', 'svg', 'canvas', 'object', 'nav', 'link', 'meta', 'head', 'dialog']);
const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'address', 'center', 'details', 'summary', 'dl', 'dd', 'dt', 'fieldset', 'form', 'hgroup', 'figcaption', 'body', 'tbody', 'thead', 'tfoot', 'tr', 'td', 'th', 'caption', 'li']);
const INLINE: Record<string, Span['t']> = {
  b: 'b', strong: 'b', i: 'i', em: 'i', cite: 'i', dfn: 'i', var: 'i', code: 'code', kbd: 'code', samp: 'code', tt: 'code',
  s: 's', del: 's', strike: 's', sup: 'sup', sub: 'sub',
};

type Li = { depth: number; n?: number; used: boolean };
type Ctx = { quote: boolean; li: Li | null; bold?: boolean };

// Collects running text, folding whitespace and tracking formatting as it goes.
class Run {
  text = '';
  spans: Span[] = [];
  open: { t: Span['t']; href?: string; s: number }[] = [];

  add(raw: string): void {
    let s = raw.replace(/[\u200b\u00ad\ufeff]/g, '').replace(/\s+/g, ' ');
    if (!this.text || /\s$/.test(this.text)) s = s.replace(/^ /, '');
    this.text += s;
  }
  begin(t: Span['t'], href?: string): void {
    this.open.push({ t, href, s: this.text.length });
  }
  end(): void {
    const o = this.open.pop();
    if (o) this.close(o);
  }
  private close(o: { t: Span['t']; href?: string; s: number }): void {
    let e = this.text.length;
    let s = o.s;
    while (s < e && /\s/.test(this.text[s])) s++;
    while (e > s && /\s/.test(this.text[e - 1])) e--;
    if (e > s) this.spans.push({ s, e, t: o.t, ...(o.href ? { href: o.href } : {}) });
  }
  // Hand over what has been collected. Formatting still open carries on into the next run.
  take(): { text: string; spans?: Span[] } {
    this.open.forEach((o) => this.close(o));
    const text = this.text.replace(/\s+$/, '');
    const spans = this.spans.filter((x) => x.s < text.length).sort((a, b) => a.s - b.s || b.e - a.e);
    this.text = '';
    this.spans = [];
    this.open.forEach((o) => (o.s = 0));
    return spans.length ? { text, spans } : { text };
  }
}

// Text of a code block: <br> and block-level line wrappers count as line breaks.
export function codeText(el: Element): string {
  let out = '';
  const walk = (n: Node) => {
    if (n.nodeType === 3) out += n.textContent ?? '';
    if (n.nodeType !== 1) return;
    const e = n as Element;
    const tag = e.tagName.toLowerCase();
    if (tag === 'br') out += '\n';
    else if (tag === 'button' || tag === 'style' || tag === 'script') return;
    else {
      const line = tag === 'div' || tag === 'p' || tag === 'li';
      if (line && out && !out.endsWith('\n')) out += '\n';
      e.childNodes.forEach(walk);
      if (line && !out.endsWith('\n')) out += '\n';
    }
  };
  el.childNodes.forEach(walk);
  return out.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/^\s*\n/, '').replace(/\s+$/, '');
}

function isSmall(img: Element): boolean {
  const n = (a: string) => parseInt(img.getAttribute(a) ?? '', 10);
  const [w, h] = [n('width'), n('height')];
  return (w > 0 && w <= 40) || (h > 0 && h <= 40) || /emoji|smiley|icon|avatar/i.test(img.getAttribute('class') ?? '');
}

export function toBlocks(root: Element, opts: { rawMath?: boolean } = {}): Block[] {
  const blocks: Block[] = [];
  const run = new Run();
  let ids: string[] = [];

  const push = (b: Block) => {
    if (ids.length) {
      b.ids = ids;
      ids = [];
    }
    blocks.push(b);
  };

  const flush = (ctx: Ctx, heading?: number) => {
    const got = run.take();
    if (!got.text) return;
    if (heading) return push({ type: 'h', level: heading, ...got });
    if (ctx.li) {
      const { depth, n, used } = ctx.li;
      ctx.li.used = true;
      return push({ type: 'li', ...got, depth, ...(used ? { cont: true } : n !== undefined ? { n } : {}) });
    }
    push({ type: ctx.quote ? 'quote' : 'p', ...got });
  };

  // Pages that draw maths in the browser still have the TeX in their text.
  const addText = (raw: string, ctx: Ctx) => {
    if (!opts.rawMath || run.open.some((o) => o.t === 'code')) return run.add(raw);
    const re = /\$\$([^$]+)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;
    let at = 0;
    for (const m of raw.matchAll(re)) {
      run.add(raw.slice(at, m.index));
      at = m.index! + m[0].length;
      const tex = (m[1] ?? m[2] ?? m[3]).replace(/\s+/g, ' ').trim();
      if (m[3] !== undefined) {
        run.begin('math');
        run.add(tex);
        run.end();
      } else {
        flush(ctx);
        push({ type: 'math', text: tex });
      }
    }
    run.add(raw.slice(at));
  };

  const inlineOnly = (el: Element): { text: string; spans?: Span[] } => {
    const sub = toBlocks(el, opts).filter((b) => b.text && b.type !== 'img');
    if (sub.length === 1) return { text: sub[0].text.replace(/[\t\n]/g, ' '), spans: sub[0].spans };
    // Several paragraphs in one cell or caption are joined on one line.
    let text = '';
    const spans: Span[] = [];
    sub.forEach((b) => {
      if (text) text += ' ';
      b.spans?.forEach((s) => spans.push({ ...s, s: s.s + text.length, e: s.e + text.length }));
      text += b.text.replace(/[\t\n]/g, ' ');
    });
    return { text, spans };
  };

  const table = (t: Element, ctx: Ctx) => {
    const rows = Array.from(t.querySelectorAll('tr')).filter((r) => r.closest('table') === t);
    const cellsOf = (r: Element) => Array.from(r.children).filter((c) => /^t[dh]$/i.test(c.tagName));
    const width = Math.max(0, ...rows.map((r) => cellsOf(r).length));
    const layout =
      /presentation|none/.test(t.getAttribute('role') ?? '') || width < 2 || !!t.querySelector('table,pre,h1,h2,h3,blockquote') ||
      (rows.length < 2 && !t.querySelector('th'));
    if (layout) return void t.childNodes.forEach((c) => walk(c, ctx));
    const cap = t.querySelector('caption');
    if (cap) {
      const c = inlineOnly(cap);
      if (c.text) push({ type: 'p', ...c });
    }
    const grid: { text: string; spans?: Span[] }[][] = rows.map(() => []);
    rows.forEach((r, y) => {
      let x = 0;
      cellsOf(r).forEach((c) => {
        while (grid[y][x]) x++;
        const cell = inlineOnly(c);
        const cs = Math.min(30, Math.max(1, Number(c.getAttribute('colspan')) || 1));
        const rs = Math.min(rows.length - y, Math.max(1, Number(c.getAttribute('rowspan')) || 1));
        for (let dy = 0; dy < rs; dy++) for (let dx = 0; dx < cs; dx++) grid[y + dy][x + dx] = dx || dy ? { text: '' } : cell;
        x += cs;
      });
    });
    const cols = Math.max(...grid.map((r) => r.length));
    let text = '';
    const spans: Span[] = [];
    grid.forEach((r, y) => {
      if (y) text += '\n';
      for (let x = 0; x < cols; x++) {
        if (x) text += '\t';
        const cell = r[x] ?? { text: '' };
        cell.spans?.forEach((s) => spans.push({ ...s, s: s.s + text.length, e: s.e + text.length }));
        text += cell.text;
      }
    });
    if (!text.trim()) return;
    const head = !!t.querySelector('thead') || (rows[0] && cellsOf(rows[0]).every((c) => /^th$/i.test(c.tagName)));
    push({ type: 'table', text, ...(spans.length ? { spans } : {}), ...(head ? { head: true } : {}) });
  };

  const walk = (n: Node, ctx: Ctx): void => {
    if (n.nodeType === 3) return addText(n.textContent ?? '', ctx);
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(tag) || el.hasAttribute('hidden')) return;
    const kids = (c: Ctx = ctx) => Array.from(el.childNodes).forEach((k) => walk(k, c));
    const id = el.getAttribute('id') || (tag === 'a' ? el.getAttribute('name') : null);
    const block = BLOCK.has(tag) || /^(h[1-6]|ul|ol|blockquote|pre|figure|table|hr)$/.test(tag);
    if (block) flush(ctx);
    if (id) ids.push(id);

    if (el.hasAttribute('data-tex')) {
      const tex = el.textContent ?? '';
      if (!tex) return;
      if (el.getAttribute('data-tex') === 'display') {
        flush(ctx);
        return push({ type: 'math', text: tex });
      }
      run.begin('math');
      run.add(tex);
      return run.end();
    }
    if (/^h[1-6]$/.test(tag)) {
      kids();
      return flush(ctx, Number(tag[1]));
    }
    switch (tag) {
      case 'br':
        if (run.text.endsWith('\n')) flush(ctx);
        else if (run.text) run.text = run.text.replace(/ $/, '') + '\n';
        return;
      case 'hr':
        if (blocks.length && blocks[blocks.length - 1].type !== 'hr') push({ type: 'hr', text: '' });
        return;
      case 'ul':
      case 'ol': {
        const depth = ctx.li ? ctx.li.depth + 1 : 0;
        let num = Number(el.getAttribute('start')) || 1;
        Array.from(el.childNodes).forEach((k) => {
          const li = k.nodeType === 1 && (k as Element).tagName.toLowerCase() === 'li';
          if (!li) return walk(k, k.nodeType === 1 && /^(ul|ol)$/i.test((k as Element).tagName) ? { ...ctx, li: ctx.li ?? { depth, used: true } } : ctx);
          const item: Ctx = { ...ctx, li: { depth, used: false, ...(tag === 'ol' ? { n: Number((k as Element).getAttribute('value')) || num } : {}) } };
          num = (item.li!.n ?? num) + 1;
          walk(k, item);
        });
        return;
      }
      case 'blockquote':
        kids({ ...ctx, quote: true, li: null });
        return flush({ ...ctx, quote: true, li: null });
      case 'pre': {
        const text = codeText(el);
        const lang = languageOf(el);
        if (text) push({ type: 'code', text, ...(lang ? { lang } : {}) });
        return;
      }
      case 'img': {
        const src = el.getAttribute('src');
        const alt = (el.getAttribute('alt') ?? '').trim();
        if (!src) return;
        if (isSmall(el)) return run.add(alt.length <= 4 ? alt : '');
        flush(ctx);
        if (blocks[blocks.length - 1]?.src === src) return;
        return push({ type: 'img', src, text: '', ...(alt ? { alt } : {}) });
      }
      case 'figure': {
        const from = blocks.length;
        const cap = el.querySelector('figcaption');
        const caption = cap ? inlineOnly(cap) : null;
        cap?.remove();
        kids();
        flush(ctx);
        if (caption?.text) {
          const pic = blocks.slice(from).reverse().find((b) => b.type === 'img');
          if (pic) Object.assign(pic, caption);
          else push({ type: 'p', ...caption });
        }
        return;
      }
      case 'table':
        return table(el, ctx);
      case 'dt':
        run.begin('b');
        kids();
        run.end();
        return flush(ctx);
      case 'q':
        run.add('“');
        kids();
        return run.add('”');
      case 'a': {
        const href = el.getAttribute('href') ?? undefined;
        if (el.hasAttribute('data-embed') && href) {
          flush(ctx);
          return push({ type: 'embed', text: (el.textContent ?? '').trim(), href });
        }
        if (!href) return kids();
        run.begin('a', href);
        kids();
        return run.end();
      }
    }
    const fmt = INLINE[tag];
    if (fmt) {
      run.begin(fmt);
      kids();
      return run.end();
    }
    kids();
    if (block) flush(ctx);
  };

  const top: Ctx = { quote: false, li: null };
  root.childNodes.forEach((c) => walk(c, top));
  flush(top);
  while (blocks[blocks.length - 1]?.type === 'hr') blocks.pop();

  // Keep only the anchors that something in the article links to.
  const wanted = new Set(blocks.flatMap((b) => b.spans ?? []).filter((s) => s.href?.startsWith('#')).map((s) => safeDecode(s.href!.slice(1))));
  blocks.forEach((b) => {
    if (!b.ids) return;
    b.ids = b.ids.filter((x) => wanted.has(x));
    if (!b.ids.length) delete b.ids;
  });
  return blocks;
}

export function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
