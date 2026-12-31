'use client';
// Draws an article's blocks. Each piece of text sits in an element carrying data-b (block)
// and data-off (where its text starts), which is how selections turn into marks.
import { memo, useEffect, useState, type ReactNode } from 'react';
import { cacheImage, cachedImage } from '@/lib/store';
import { downloadImage } from '@/lib/sync';
import { segmentsOf } from '@/lib/text';
import type { Asset, Block, Mark, Span, TextRange } from '@/lib/types';

export function segClass(marks: Mark[], selectedId: string | null, sentence: boolean, word: boolean): string {
  const cls: string[] = [];
  if (marks.length) {
    cls.push('mk');
    const sorted = [...marks].sort((a, b) => a.createdAt - b.createdAt);
    const hl = sorted.filter((m) => m.style === 'highlight').pop();
    const ul = sorted.filter((m) => m.style === 'underline').pop();
    if (hl) cls.push('hl-' + hl.color);
    if (ul) cls.push('ul', 'ul-' + ul.color);
    if (marks.some((m) => m.flag)) cls.push('flagged');
    if (selectedId && marks.some((m) => m.id === selectedId)) cls.push('sel');
  }
  if (sentence) cls.push('tts-sent');
  if (word) cls.push('tts-word');
  return cls.join(' ');
}

// The maths library is large, so it loads only when an article needs it.
function Formula({ tex, display }: { tex: string; display?: boolean }) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    import('katex')
      .then((k) => live && setHtml(k.default.renderToString(tex, { displayMode: display, throwOnError: false, trust: false, strict: false })))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [tex, display]);
  if (html === null) return <span data-tex={tex}>{tex}</span>;
  return <span data-tex={tex} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Picture({ src, alt, asset }: { src: string; alt?: string; asset?: Asset }) {
  const [url, setUrl] = useState<string | null>(asset ? null : src);
  const [broken, setBroken] = useState(false);
  const path = asset?.path;
  useEffect(() => {
    setBroken(false);
    if (!path) {
      setUrl(src);
      return;
    }
    let live = true;
    let made = '';
    (async () => {
      let blob = await cachedImage(path);
      if (!blob) {
        blob = (await downloadImage(path)) ?? undefined;
        if (blob) await cacheImage(path, blob).catch(() => undefined);
      }
      if (!live) return;
      if (blob) made = URL.createObjectURL(blob);
      setUrl(made || src);
    })().catch(() => live && setUrl(src));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [path, src]);

  if (broken) return <div className="img-missing">{alt ? `Image not available: ${alt}` : 'Image not available'}</div>;
  const size = asset ? { aspectRatio: `${asset.w} / ${asset.h}`, width: asset.w } : undefined;
  if (!url) return <div className="img-wait" style={size} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt ?? ''} style={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
}

function wrap(spans: Span[], inner: ReactNode, onJump: (id: string) => void): ReactNode {
  return [...spans].reverse().reduce<ReactNode>((kid, s) => {
    switch (s.t) {
      case 'b':
        return <strong>{kid}</strong>;
      case 'i':
        return <em>{kid}</em>;
      case 's':
        return <s>{kid}</s>;
      case 'code':
        return <code>{kid}</code>;
      case 'sup':
        return <sup>{kid}</sup>;
      case 'sub':
        return <sub>{kid}</sub>;
      case 'a':
        return s.href?.startsWith('#') ? (
          <a
            href={s.href}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onJump(s.href!.slice(1));
            }}
          >
            {kid}
          </a>
        ) : (
          <a href={s.href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
            {kid}
          </a>
        );
      default:
        return kid;
    }
  }, inner);
}

export type BlockProps = {
  block: Block;
  index: number;
  marks: Mark[];
  sentence: TextRange | null;
  word: TextRange | null;
  selectedId: string | null;
  asset?: Asset;
  onMarkTap: (id: string) => void;
  onJump: (id: string) => void;
};

export const BlockView = memo(function BlockView({ block, index, marks, sentence, word, selectedId, asset, onMarkTap, onJump }: BlockProps) {
  const text = (from = 0, to = block.text.length) =>
    segmentsOf(block.text.length, marks, sentence, word, from, to, block.spans).map((s) => {
      const top = s.marks.length ? [...s.marks].sort((a, b) => b.createdAt - a.createdAt)[0] : null;
      const raw = block.text.slice(s.start, s.end);
      return (
        <span
          key={s.start}
          className={segClass(s.marks, selectedId, s.sentence, s.word) || undefined}
          onClick={
            top
              ? () => {
                  const sel = window.getSelection();
                  if (!sel || sel.isCollapsed) onMarkTap(top.id);
                }
              : undefined
          }
        >
          {wrap(s.spans, s.spans.some((x) => x.t === 'math') ? <Formula tex={raw} /> : raw, onJump)}
        </span>
      );
    });
  const at = { 'data-blk': index, 'data-b': index };

  switch (block.type) {
    case 'h': {
      const Tag = (block.level ?? 2) <= 2 ? 'h2' : block.level === 3 ? 'h3' : 'h4';
      return (
        <Tag className="blk h" {...at}>
          {text()}
        </Tag>
      );
    }
    case 'li':
      return (
        <p className={'blk li' + (block.cont ? ' cont' : '')} style={{ marginLeft: `${(block.depth ?? 0) * 1.3}em` }} data-n={block.n !== undefined ? `${block.n}.` : undefined} {...at}>
          {text()}
        </p>
      );
    case 'code':
      return (
        <pre className="blk code" data-blk={index} tabIndex={0} aria-label={block.lang ? `Code, ${block.lang}` : 'Code'}>
          <code data-b={index}>{text()}</code>
        </pre>
      );
    case 'math':
      return (
        <div className="blk math" {...at}>
          <Formula tex={block.text} display />
        </div>
      );
    case 'hr':
      return <hr className="blk" data-blk={index} />;
    case 'embed':
      return (
        <p className="blk embed" data-blk={index}>
          <a href={block.href} target="_blank" rel="noopener noreferrer">
            <span data-b={index}>{block.text}</span> ↗
          </a>
        </p>
      );
    case 'img':
      return (
        <figure className="blk img" data-blk={index}>
          <Picture src={block.src!} alt={block.alt} asset={asset} />
          {block.text && <figcaption data-b={index}>{text()}</figcaption>}
        </figure>
      );
    case 'table': {
      let off = 0;
      const rows = block.text.split('\n').map((r) =>
        r.split('\t').map((c) => {
          const cell = { from: off, to: off + c.length };
          off += c.length + 1;
          return cell;
        }),
      );
      const row = (r: { from: number; to: number }[], y: number, Cell: 'th' | 'td') => (
        <tr key={y}>
          {r.map((c) => (
            <Cell key={c.from} data-b={index} data-off={c.from}>
              {c.to > c.from && text(c.from, c.to)}
            </Cell>
          ))}
        </tr>
      );
      return (
        <div className="blk table" data-blk={index} tabIndex={0} role="group" aria-label="Table">
          <table>
            {block.head && <thead>{row(rows[0], 0, 'th')}</thead>}
            <tbody>{rows.slice(block.head ? 1 : 0).map((r, y) => row(r, y + 1, 'td'))}</tbody>
          </table>
        </div>
      );
    }
    default:
      return (
        <p className={'blk ' + block.type} {...at}>
          {text()}
        </p>
      );
  }
});
