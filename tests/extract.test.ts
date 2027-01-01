import { describe, expect, it } from 'vitest';
import { extractArticle } from '@/lib/extract';
import { bestOfSrcset } from '@/lib/extract/prepare';
import type { Block } from '@/lib/types';

const P = 'Good writing about software tends to age slowly. The tools change, but the reasons people reach for them do not, and a careful reader keeps track of both while returning to the parts that mattered.';
const page = (body: string, head = '') =>
  `<!doctype html><html lang="en"><head><title>My piece</title>${head}</head><body><nav><a href="/">Home</a></nav><article><h1>My piece</h1>${`<p>${P}</p>`.repeat(4)}${body}<p>${P}</p></article></body></html>`;
const run = (body: string, head = '', url = 'https://blog.example.com/a/b') => extractArticle(page(body, head), url);
const of = (r: { blocks: Block[] }, t: Block['type']) => r.blocks.filter((b) => b.type === t);
const spanText = (b: Block, t: string) => b.spans?.filter((s) => s.t === t).map((s) => b.text.slice(s.s, s.e));

describe('structure', () => {
  it('keeps links, bold, italics and inline code', () => {
    const r = run('<p>Read <a href="/docs">the <b>docs</b></a>, <em>slowly</em>, then run <code>npm test</code>.</p>');
    const b = r.blocks.find((x) => x.text.startsWith('Read the'))!;
    expect(b.text).toBe('Read the docs, slowly, then run npm test.');
    expect(b.spans).toContainEqual({ s: 5, e: 13, t: 'a', href: 'https://blog.example.com/docs' });
    expect(spanText(b, 'b')).toEqual(['docs']);
    expect(spanText(b, 'i')).toEqual(['slowly']);
    expect(spanText(b, 'code')).toEqual(['npm test']);
  });

  it('keeps code line breaks, indentation and language', () => {
    const r = run('<pre><code class="language-python">def f(x):\n    if x:\n        return 1\n</code></pre>');
    expect(of(r, 'code')).toEqual([{ type: 'code', text: 'def f(x):\n    if x:\n        return 1', lang: 'python' }]);
  });

  it('drops line numbers from code tables', () => {
    const r = run('<div class="highlight"><table><tr><td class="gutter"><pre>1\n2</pre></td><td class="code"><pre>a = 1\nb = 2</pre></td></tr></table></div>');
    expect(of(r, 'code').map((b) => b.text)).toEqual(['a = 1\nb = 2']);
  });

  it('keeps the parent item of a nested list, with depth and numbers', () => {
    const r = run('<ol><li>First<ul><li>Inner</li></ul></li><li><p>Second</p><p>More</p></li></ol>');
    expect(of(r, 'li')).toEqual([
      { type: 'li', text: 'First', depth: 0, n: 1 },
      { type: 'li', text: 'Inner', depth: 1 },
      { type: 'li', text: 'Second', depth: 0, n: 2 },
      { type: 'li', text: 'More', depth: 0, cont: true },
    ]);
  });

  it('keeps tables, including merged cells and formatting', () => {
    const r = run('<table><thead><tr><th>Name</th><th>Val</th></tr></thead><tbody><tr><td rowspan="2">A</td><td><b>42</b></td></tr><tr><td>43</td></tr></tbody></table>');
    const t = of(r, 'table')[0];
    expect(t.text).toBe('Name\tVal\nA\t42\n\t43');
    expect(t.head).toBe(true);
    expect(spanText(t, 'b')).toEqual(['42']);
  });

  it('keeps figures with captions, and finds lazy-loaded pictures', () => {
    const r = run(
      '<figure><img src="data:image/gif;base64,R0" data-src="/img/a.png" alt="Diagram"><figcaption>How it <i>works</i></figcaption></figure>' +
        `<p>${P}</p><img src="s.jpg" srcset="/s.jpg 400w, /m.jpg 1200w, /xl.jpg 5000w">`,
    );
    const [a, b] = of(r, 'img');
    expect(a).toMatchObject({ src: 'https://blog.example.com/img/a.png', alt: 'Diagram', text: 'How it works' });
    expect(b.src).toBe('https://blog.example.com/m.jpg');
  });

  it('keeps maths from KaTeX, MathJax and raw TeX', () => {
    const r = run(
      '<p>Inline <span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span><span class="katex-html">x2</span></span> here.</p>' +
        '<script type="math/tex; mode=display">E = mc^2</script><p>Raw \\(a+b\\) and $$c+d$$ done</p>',
    );
    const b = r.blocks.find((x) => x.text.startsWith('Inline'))!;
    expect(b.text).toBe('Inline x^2 here.');
    expect(spanText(b, 'math')).toEqual(['x^2']);
    expect(of(r, 'math').map((x) => x.text)).toEqual(['E = mc^2', 'c+d']);
    expect(spanText(r.blocks.find((x) => x.text.startsWith('Raw'))!, 'math')).toEqual(['a+b']);
  });

  it('turns video embeds into links and ignores other frames', () => {
    const r = run('<iframe src="https://www.youtube.com/embed/abcdefg123"></iframe><iframe src="https://ads.example.net/x"></iframe>');
    expect(of(r, 'embed')).toEqual([{ type: 'embed', text: 'Video on YouTube', href: 'https://www.youtube.com/watch?v=abcdefg123' }]);
  });

  it('keeps linked footnotes', () => {
    const html = page('<p>A claim worth checking carefully<sup><a href="#fn1">1</a></sup>.</p>').replace(
      '</article>',
      '</article><div class="footnotes"><ol><li id="fn1">The source of it.</li></ol></div>',
    );
    const r = extractArticle(html, 'https://blog.example.com/a');
    expect(r.blocks.find((b) => b.ids?.includes('fn1'))?.text).toBe('The source of it.');
  });

  it('formatting always lies inside the text', () => {
    const r = run('<p><b> spaced <i>out </i></b><br>next<br><br><a href="/x">split <br><br> link</a></p><blockquote><p>One</p><p>Two <b>bold</b></p></blockquote>');
    for (const b of r.blocks) for (const s of b.spans ?? []) {
      expect(s.s).toBeLessThan(s.e);
      expect(s.e).toBeLessThanOrEqual(b.text.length);
    }
    expect(of(r, 'quote').map((b) => b.text)).toEqual(['One', 'Two bold']);
  });
});

describe('safety', () => {
  it('drops scripts and unsafe addresses', () => {
    const r = run('<p>Go <a href="javascript:alert(1)">here</a><script>alert(2)</script></p><img src="javascript:x" onerror="alert(3)">');
    expect(JSON.stringify(r.blocks)).not.toMatch(/javascript:|alert/);
  });
});

describe('warnings', () => {
  it('has none for a complete article', () => expect(run('').issues).toEqual([]));
  it('spots a paywall', () => {
    const r = extractArticle(`<html><body><article><h1>T</h1><p>${P}</p><p>Subscribe to continue reading.</p></article></body></html>`, 'https://n.example.com/x');
    expect(r.issues.map((i) => i.code)).toContain('paywall');
  });
  it('spots a page that needs its scripts', () => {
    const r = extractArticle('<html><body><div id="root"></div><noscript>Please enable JavaScript</noscript></body></html>', 'https://n.example.com/x');
    expect(r.issues.map((i) => i.code)).toEqual(['script']);
  });
});

describe('metadata and rules', () => {
  it('reads metadata and drops the repeated title', () => {
    const r = run('', '<meta property="og:title" content="My piece"><meta property="article:published_time" content="2026-01-02"><meta property="og:image" content="/o.png">');
    expect(r).toMatchObject({ title: 'My piece', lang: 'en', published: '2026-01-02T00:00:00.000Z', image: 'https://blog.example.com/o.png' });
    expect(of(r, 'h')).toEqual([]);
  });
  it('uses the site rule for Wikipedia', () => {
    const r = extractArticle(
      `<html><body><h1>Cat</h1><div class="mw-parser-output"><p>${P}${P}<sup class="reference">[1]</sup></p><h2>Life<span class="mw-editsection">[edit]</span></h2><p>${P}</p><div class="navbox">junk</div></div></body></html>`,
      'https://en.wikipedia.org/wiki/Cat',
    );
    expect(r.blocks.map((b) => b.type)).toEqual(['p', 'h', 'p']);
    expect(JSON.stringify(r.blocks)).not.toMatch(/junk|\[edit\]|\[1\]/);
  });
  it('reads srcsets whose addresses contain commas', () => {
    expect(bestOfSrcset('https://c.example/w_400,h_2/a.jpg 400w, https://c.example/w_900,h_2/a.jpg 900w')).toBe('https://c.example/w_900,h_2/a.jpg');
  });
});
