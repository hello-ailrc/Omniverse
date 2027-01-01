'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { getAllMarks } from '@/lib/store';
import { TAG_ORDER, swatchVar, tagOf, type DocMeta, type Mark } from '@/lib/types';

type Row = { doc: DocMeta; mark: Mark };

// Every mark across the library, newest first, with search and filters.
// Tapping one opens its article at that exact spot.
export default function Highlights() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('All');

  useEffect(() => {
    const load = () => getAllMarks().then((r) => setRows(r.sort((a, b) => b.mark.createdAt - a.mark.createdAt)));
    load();
    // Refresh when changes arrive from another device.
    window.addEventListener('omniverse:changed', load);
    return () => window.removeEventListener('omniverse:changed', load);
  }, []);

  const chips = useMemo(() => {
    if (!rows) return [];
    const present = new Set(rows.map((r) => tagOf(r.mark.color, r.mark.style)));
    const out = ['All', ...TAG_ORDER.filter((t) => present.has(t))];
    if (rows.some((r) => r.mark.flag)) out.push('Reference');
    if (rows.some((r) => r.mark.note)) out.push('With notes');
    return out;
  }, [rows]);

  const shown = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    return rows.filter(({ doc, mark }) => {
      if (filter === 'Reference' && !mark.flag) return false;
      if (filter === 'With notes' && !mark.note) return false;
      if (!['All', 'Reference', 'With notes'].includes(filter) && tagOf(mark.color, mark.style) !== filter) return false;
      if (!needle) return true;
      return [mark.text, mark.note ?? '', doc.title].some((x) => x.toLowerCase().includes(needle));
    });
  }, [rows, q, filter]);

  if (!rows) return null;
  if (rows.length === 0) {
    return <p className="muted">No highlights yet. Open an article, select some text and pick a colour.</p>;
  }

  return (
    <>
      <label htmlFor="hq" style={{ position: 'absolute', left: -9999 }}>
        Search highlights
      </label>
      <input
        id="hq"
        className="field"
        style={{ flex: 'none' }}
        type="search"
        placeholder="Search highlights, notes and titles"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="chips" role="group" aria-label="Filter highlights">
        {chips.map((c) => (
          <button key={c} className="chip" aria-pressed={filter === c} onClick={() => setFilter(c)}>
            {c}
          </button>
        ))}
      </div>
      <p className="doc-meta" style={{ margin: 0 }}>
        {shown.length} of {rows.length}
      </p>
      <ul className="doc-list">
        {shown.map(({ doc, mark }) => (
          <li key={mark.id} style={{ '--c': swatchVar(mark.color, mark.style) } as CSSProperties}>
            <Link href={`/read/${doc.id}#m=${mark.id}`} className="hl-item">
              <span className="hl-top">
                <span
                  className={'nb-dot' + (mark.style === 'underline' ? ' under' : '')}
                  style={{ background: swatchVar(mark.color, mark.style) }}
                />
                {tagOf(mark.color, mark.style)}
                {mark.flag && <span className="nb-flag" style={{ marginTop: 0 }} role="img" aria-label="Flagged to reference later" />}
              </span>
              <span className="hl-text serif">{mark.text}</span>
              {mark.note && <span className="nb-note">{mark.note}</span>}
              <span className="doc-meta">
                {doc.title} · {new Date(mark.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="muted">Nothing matches that search or filter.</p>}
    </>
  );
}
