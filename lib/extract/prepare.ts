// Tidies a page before the article is picked out of it: real image addresses, absolute
// links, maths as TeX, code without line numbers, and embeds turned into links.
import { COMMON_CLUTTER, type SiteRule } from './sites';

const EMBEDS: [RegExp, string][] = [
  [/(^|\.)youtube(-nocookie)?\.com$/, 'Video on YouTube'],
  [/(^|\.)vimeo\.com$/, 'Video on Vimeo'],
  [/(^|\.)(twitter|x)\.com$/, 'Post on X'],
  [/(^|\.)spotify\.com$/, 'Audio on Spotify'],
  [/(^|\.)soundcloud\.com$/, 'Audio on SoundCloud'],
  [/(^|\.)codepen\.io$/, 'Demo on CodePen'],
  [/(^|\.)codesandbox\.io$/, 'Demo on CodeSandbox'],
  [/(^|\.)loom\.com$/, 'Video on Loom'],
  [/(^|\.)datawrapper\.de$/, 'Chart on Datawrapper'],
  [/(^|\.)flourish\.studio$/, 'Chart on Flourish'],
];

const all = (root: ParentNode, sel: string) => Array.from(root.querySelectorAll(sel));

export function absolute(raw: string | null | undefined, base: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim(), base);
    return /^(https?|mailto):$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

// The largest candidate of a srcset. Addresses may contain commas, so split on the descriptor.
export function bestOfSrcset(srcset: string | null | undefined): string | null {
  if (!srcset) return null;
  let best: string | null = null;
  let size = -1;
  const re = /\s*(\S+?)(?:\s+([\d.]+)([wx]))?\s*(?:,(?=\s)|,(?=https?:|\/)|$)/g;
  for (const m of srcset.trim().matchAll(re)) {
    if (!m[1]) continue;
    // Anything past 2000 wide is more than a reading column can show.
    const n = m[2] ? Number(m[2]) * (m[3] === 'x' ? 1000 : 1) : 0;
    if (n > size && (n <= 2000 || size < 0)) {
      best = m[1];
      size = n;
    }
  }
  return best;
}

const usable = (s: string | null | undefined) => !!s && !/^(data|blob|about|javascript):/i.test(s);

function fixImages(doc: Document, base: string): void {
  // Lazy-loading pages often keep the real picture inside <noscript>.
  all(doc, 'noscript').forEach((n) => {
    const html = n.innerHTML.includes('&lt;') ? n.textContent ?? '' : n.innerHTML;
    if (!/<img\b/i.test(html)) return;
    const box = doc.createElement('div');
    box.innerHTML = html;
    const img = box.querySelector('img');
    const prev = n.previousElementSibling;
    const old = prev?.matches('img') ? prev : prev?.querySelector('img');
    if (!img || (box.textContent ?? '').trim()) return;
    if (old && !usable(old.getAttribute('src'))) old.replaceWith(img);
    else if (!old) n.replaceWith(img);
  });

  all(doc, 'img').forEach((img) => {
    const sources = img.parentElement?.matches('picture') ? all(img.parentElement, 'source') : [];
    const attr = (n: string) => img.getAttribute(n);
    const src = attr('src');
    const candidates = [
      attr('data-omni-src'), // what the browser actually showed, from the extension
      bestOfSrcset(attr('data-srcset') ?? attr('data-lazy-srcset') ?? attr('srcset')),
      attr('data-src'),
      attr('data-original'),
      attr('data-lazy-src'),
      attr('data-hi-res-src'),
      src,
      ...sources.map((s) => bestOfSrcset(s.getAttribute('srcset') ?? s.getAttribute('data-srcset'))),
    ];
    let good: string | null = null;
    for (const c of candidates) if (usable(c) && (good = absolute(c, base))) break;
    // A picture written into the page itself is real content once it is more than a placeholder.
    if (!good && src && /^data:image\/(png|jpe?g|gif|webp)/i.test(src) && src.length > 2000 && src.length < 400_000) good = src;
    if (!good) {
      img.remove();
      return;
    }
    ['srcset', 'data-srcset', 'data-src', 'data-lazy-srcset', 'data-omni-src', 'loading', 'sizes'].forEach((a) => img.removeAttribute(a));
    img.setAttribute('src', good);
    const pic = img.parentElement;
    if (pic?.matches('picture')) pic.replaceWith(img);
  });
}

function texOf(el: Element): string | null {
  const note = el.querySelector('annotation[encoding="application/x-tex"]');
  const tex = note?.textContent ?? el.getAttribute('alttext') ?? el.querySelector('math[alttext]')?.getAttribute('alttext');
  return tex?.trim() || null;
}

function fixMath(doc: Document): void {
  const put = (el: Element, tex: string, display: boolean) => {
    const span = doc.createElement('span');
    span.setAttribute('data-tex', display ? 'display' : 'inline');
    span.textContent = tex.replace(/\s+/g, ' ').trim();
    if (display) {
      const p = doc.createElement('p');
      p.appendChild(span);
      el.replaceWith(p);
    } else el.replaceWith(span);
  };
  all(doc, 'script[type^="math/tex"]').forEach((s) => {
    put(s, s.textContent ?? '', /mode=display/.test(s.getAttribute('type') ?? ''));
  });
  all(doc, '.MathJax_Preview,.MathJax,.MathJax_Display,.MathJax_SVG').forEach((e) => {
    if (!e.querySelector('[data-tex]')) e.remove();
  });
  for (const sel of ['.katex-display', '.katex', '.mwe-math-element', 'mjx-container', 'math']) {
    all(doc, sel).forEach((el) => {
      if (!doc.contains(el)) return;
      const tex = texOf(el);
      const display =
        sel === '.katex-display' ||
        el.getAttribute('display') === 'block' ||
        el.getAttribute('display') === 'true' ||
        !!el.querySelector('math[display="block"]');
      if (tex) put(el, tex, display);
      else if (sel === 'math') el.replaceWith(doc.createTextNode(el.textContent ?? ''));
    });
  }
}

function fixCode(doc: Document): void {
  // Line numbers beside code, in the forms common highlighters produce.
  all(doc, 'td.gutter,td.blob-num,td.rouge-gutter,.linenos,.lineno,.line-numbers-rows,.hljs-ln-numbers,.gutter pre').forEach((e) => {
    if (e.closest('pre,table,figure,.highlight')) e.remove();
  });
  // Code laid out as a table becomes a plain code block.
  all(doc, '.highlight table,table.rouge-table,table.highlighttable,table.hljs-ln').forEach((t) => {
    const lang = languageOf(t);
    const pres = all(t, 'pre');
    const lines = pres.length ? pres.map((p) => p.textContent ?? '') : all(t, 'tr').map((r) => r.textContent ?? '');
    const text = lines.join('\n').replace(/\n+$/, '');
    if (!text.trim()) return;
    const pre = doc.createElement('pre');
    if (lang) pre.setAttribute('data-lang', lang);
    pre.textContent = text;
    (t.closest('pre') ?? t).replaceWith(pre);
  });
}

export function languageOf(el: Element): string | undefined {
  for (let e: Element | null = el, k = 0; e && k < 4; e = e.parentElement, k++) {
    const own = e.getAttribute('data-lang') ?? e.getAttribute('data-language');
    if (own) return own.toLowerCase();
    const m = (e.getAttribute('class') ?? '').match(/(?:^|\s)(?:language|lang|highlight-source|brush:)[-\s]?([\w+#-]+)/);
    if (m) return m[1].toLowerCase();
  }
  const child = el.querySelector('code[class*="language-"],code[class*="lang-"],code[data-lang]');
  return child && child !== el ? languageOf(child) : undefined;
}

function fixEmbeds(doc: Document, base: string): void {
  all(doc, 'iframe,lite-youtube').forEach((f) => {
    const id = f.getAttribute('videoid');
    const src = id ? `https://www.youtube.com/watch?v=${id}` : absolute(f.getAttribute('src') ?? f.getAttribute('data-src'), base);
    if (!src || !/^http/.test(src)) return f.remove();
    const u = new URL(src);
    const kind = EMBEDS.find(([re]) => re.test(u.hostname));
    if (!kind) return f.remove();
    const yt = u.pathname.match(/^\/embed\/([\w-]{6,})/);
    const p = doc.createElement('p');
    const a = doc.createElement('a');
    a.setAttribute('href', yt && /youtube/.test(u.hostname) ? `https://www.youtube.com/watch?v=${yt[1]}` : src);
    a.setAttribute('data-embed', '1');
    const title = f.getAttribute('title')?.trim();
    a.textContent = title && !/^(youtube )?video player$/i.test(title) ? `${title} (${kind[1]})` : kind[1];
    p.appendChild(a);
    f.replaceWith(p);
  });
  all(doc, 'video,audio').forEach((v) => {
    const src = absolute(v.getAttribute('src') ?? v.querySelector('source')?.getAttribute('src'), base);
    if (!src) return v.remove();
    const p = doc.createElement('p');
    const a = doc.createElement('a');
    a.setAttribute('href', src);
    a.setAttribute('data-embed', '1');
    a.textContent = v.matches('video') ? 'Video' : 'Audio';
    p.appendChild(a);
    v.replaceWith(p);
  });
}

function fixLinks(doc: Document, base: string): void {
  const here = base.split('#')[0];
  all(doc, 'a[href]').forEach((a) => {
    const raw = a.getAttribute('href')!.trim();
    if (raw.startsWith('#')) return;
    const abs = absolute(raw, base);
    if (!abs) a.removeAttribute('href');
    else if (abs.startsWith(here + '#')) a.setAttribute('href', abs.slice(here.length));
    else a.setAttribute('href', abs);
  });
}

export function prepare(doc: Document, pageUrl: string, rule?: SiteRule): void {
  const baseHref = doc.querySelector('base[href]')?.getAttribute('href');
  const base = absolute(baseHref, pageUrl) ?? pageUrl;
  doc.querySelector('base')?.remove(); // addresses are made absolute here instead
  all(doc, COMMON_CLUTTER).forEach((e) => e.remove());
  if (rule?.remove) all(doc, rule.remove).forEach((e) => e.remove());
  fixMath(doc);
  fixCode(doc);
  fixImages(doc, base);
  fixEmbeds(doc, base);
  fixLinks(doc, base);
}
