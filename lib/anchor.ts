// Keeps marks on the right words when an article is extracted again and its blocks move.
import type { Block, Mark } from './types';

const AROUND = 40;

export function contextOf(blocks: Block[], block: number, start: number, end: number): { before: string; after: string } {
  const t = blocks[block]?.text ?? '';
  return { before: t.slice(Math.max(0, start - AROUND), start), after: t.slice(end, end + AROUND) };
}

// Compare ignoring case, whitespace and quote style, but remember where each letter came from.
function fold(text: string): { s: string; at: number[] } {
  let s = '';
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) continue;
    const c = text[i].toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');
    for (const x of c) {
      s += x;
      at.push(i);
    }
  }
  return { s, at };
}

function shared(a: string, b: string, fromEnd: boolean): number {
  let n = 0;
  while (n < a.length && n < b.length && (fromEnd ? a[a.length - 1 - n] === b[b.length - 1 - n] : a[n] === b[n])) n++;
  return n;
}

export function reanchor(marks: Mark[], blocks: Block[], oldCount = blocks.length): Mark[] {
  const folded = blocks.map((b) => fold(b.text));
  return marks.map((m) => {
    const needle = fold(m.text).s;
    if (!needle) return m;
    const before = fold(m.before ?? '').s;
    const after = fold(m.after ?? '').s;
    const expected = oldCount ? (Math.max(0, m.block) / oldCount) * blocks.length : 0;
    let best: { score: number; block: number; start: number; end: number } | null = null;
    folded.forEach((f, block) => {
      for (let k = f.s.indexOf(needle); k >= 0; k = f.s.indexOf(needle, k + 1)) {
        const score =
          shared(before, f.s.slice(0, k), true) + shared(after, f.s.slice(k + needle.length), false) -
          Math.min(10, (Math.abs(block - expected) / Math.max(1, blocks.length)) * 10);
        if (!best || score > best.score) best = { score, block, start: f.at[k], end: f.at[k + needle.length - 1] + 1 };
      }
    });
    if (!best) return { ...m, block: -1 }; // kept in the notebook, though it has no place in the text
    const { block, start, end } = best as { block: number; start: number; end: number };
    return { ...m, block, start, end, text: blocks[block].text.slice(start, end), ...contextOf(blocks, block, start, end) };
  });
}
