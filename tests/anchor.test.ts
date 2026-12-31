import { expect, it } from 'vitest';
import { contextOf, reanchor } from '@/lib/anchor';
import { sameKey } from '@/lib/capture';
import { buildText, segmentsOf, skippedBefore } from '@/lib/text';
import type { Block, Mark } from '@/lib/types';

const p = (text: string): Block => ({ type: 'p', text });
const mark = (blocks: Block[], block: number, text: string): Mark => {
  const start = blocks[block].text.lastIndexOf(text);
  return { id: 'm', docId: 'd', block, start, end: start + text.length, color: 'green', style: 'highlight', flag: false, text, createdAt: 1, ...contextOf(blocks, block, start, start + text.length) };
};

it('follows its text to a new place', () => {
  const old = [p('Intro.'), p('Keep this part of it.')];
  const next = [p('Intro.'), { type: 'img', text: '', src: 'x' } as Block, p('And now: keep  this “part” of it.'), p('Keep this part of it.')];
  expect(reanchor([mark(old, 1, 'this part')], next)[0]).toMatchObject({ block: 3, text: 'this part' });
});
it('uses the surrounding words to choose between repeats', () => {
  const old = [p('the cat sat. Then the dog sat.')];
  const next = [p('New.'), p('the dog sat, the cat sat. Then the dog sat.')];
  const [m] = reanchor([mark(old, 0, 'sat')], next);
  expect(next[1].text.slice(0, m.start)).toBe('the dog sat, the cat sat. Then the dog ');
});
it('keeps a mark whose text is gone', () => {
  expect(reanchor([mark([p('Lost words here')], 0, 'Lost words')], [p('Something else')])[0]).toMatchObject({ block: -1, text: 'Lost words' });
});
it('skips code and tables when reading aloud, and says so', () => {
  const blocks: Block[] = [p('One two.'), { type: 'code', text: 'x = 1' }, { type: 'img', text: '', src: 'a' }, p('Three.')];
  expect(buildText(blocks).tokens.map((t) => t.word)).toEqual(['One', 'two.', 'Three.']);
  expect(skippedBefore(blocks, 3)).toBe('code and image');
});
it('never cuts a formula in two', () => {
  const segs = segmentsOf(9, [], { block: 0, start: 0, end: 4 }, null, 0, 9, [{ s: 2, e: 6, t: 'math' }]);
  expect(segs.map((s) => [s.start, s.end])).toEqual([[0, 2], [2, 6], [6, 9]]);
});
it('treats tracking tags as the same page', () => {
  expect(sameKey('https://www.a.com/x/?utm_source=t&b=1')).toBe(sameKey('https://a.com/x?b=1'));
});
