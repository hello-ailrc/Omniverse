import { expect, it } from 'vitest';
import { minutesLeft, queue } from '@/lib/queue';
import type { DocMeta } from '@/lib/types';

const d = (id: string, x: Partial<DocMeta>): DocMeta => ({ id, title: id, savedAt: 1, words: 2300, pos: 0, ...x });

it('counts only what is left of a started article', () => {
  expect(minutesLeft(d('a', {}))).toBe(10);
  expect(minutesLeft(d('a', { pos: 1150 }))).toBe(5);
  expect(minutesLeft(d('a', { words: 0 }))).toBe(1);
});
it('suggests started articles, then the newest, then finished ones, and never archived ones', () => {
  const docs = [d('old', { savedAt: 1 }), d('new', { savedAt: 9 }), d('done', { pos: 2299 }), d('away', { archivedAt: 5 }), d('begun', { pos: 500 })];
  expect(queue(docs, 0).map((x) => x.id)).toEqual(['begun', 'new', 'old', 'done']);
});
it('keeps to the time available', () => {
  expect(queue([d('long', {}), d('short', { words: 900 }), d('nearly', { pos: 1500 })], 5).map((x) => x.id)).toEqual(['nearly', 'short']);
});
