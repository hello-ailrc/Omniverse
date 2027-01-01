// Version 2's answer to "what should I read now?"
import type { DocMeta } from './types';

const WPM = 230;
export const TIMES = [5, 15, 30, 0]; // minutes; 0 means any length

export const progress = (d: DocMeta): number => (d.words ? Math.min(1, (d.pos + 1) / d.words) : 0);
export const isStarted = (d: DocMeta): boolean => d.pos > 0 && progress(d) > 0.02;
const isFinished = (d: DocMeta): boolean => progress(d) >= 0.98;

export function minutesLeft(d: DocMeta): number {
  const rest = isStarted(d) && !isFinished(d) ? d.words - d.pos : d.words;
  return Math.max(1, Math.round(rest / WPM));
}

// Articles that fit the time: ones already started first (latest first), then the newest
// saved, and last the ones read to the end but not yet put away.
export function queue(docs: DocMeta[], minutes: number): DocMeta[] {
  const group = (d: DocMeta) => (isFinished(d) ? 2 : isStarted(d) ? 0 : 1);
  return docs
    .filter((d) => !d.archivedAt && (!minutes || minutesLeft(d) <= minutes))
    .sort((a, b) => group(a) - group(b) || (group(a) === 0 ? (b.updatedAt ?? 0) - (a.updatedAt ?? 0) : b.savedAt - a.savedAt));
}

const KEY = 'home-minutes';
export function loadMinutes(): number {
  try {
    const n = Number(localStorage.getItem(KEY) ?? 15);
    return TIMES.includes(n) ? n : 15;
  } catch {
    return 15;
  }
}
export function keepMinutes(n: number): void {
  try {
    localStorage.setItem(KEY, String(n));
  } catch {
    // storage unavailable: the choice lasts for this visit only
  }
}
