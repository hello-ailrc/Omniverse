'use client';
// Version 2 of the reading screen: only the article, with tools that appear when needed.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { loadMinutes, minutesLeft, queue } from '@/lib/queue';
import { listDocs, savePosition, setArchived } from '@/lib/store';
import { COLORS, COLOR_LABEL, swatchVar, tagOf, type Doc, type DocMeta, type Mark, type MarkColor, type Settings, type TextRange } from '@/lib/types';
import Appearance from './Appearance';
import { Archive, Back, Bolt, Headphones, More, Note } from './icons';
import { BlockView } from './Rich';

const NONE: Mark[] = [];

function NoteEditor({ mark, onSave, onClose }: { mark: Mark; onSave: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(mark.note ?? '');
  const box = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => box.current?.focus(), []);
  const done = () => {
    onSave(text);
    onClose();
  };
  return (
    <form
      className="r2-note"
      role="dialog"
      aria-label="Note"
      onSubmit={(e) => {
        e.preventDefault();
        done();
      }}
    >
      <p style={{ borderColor: swatchVar(mark.color, mark.style) }}>{mark.text}</p>
      <textarea
        ref={box}
        className="field"
        aria-label="Your note"
        placeholder="Your note"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) done();
        }}
      />
      <div className="add-row">
        <button className="btn primary">Save note</button>
        <button className="btn" type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function ReaderNew(p: {
  doc: Doc;
  marks: Mark[];
  marksByBlock: Map<number, Mark[]>;
  settings: Settings;
  update: (x: Partial<Settings>) => void;
  articleRef: RefObject<HTMLElement | null>;
  selected: Mark | null;
  hasPending: boolean;
  listening: boolean;
  more: boolean;
  pos: number;
  total: number;
  sentence: TextRange | null;
  word: TextRange | null;
  refreshing: boolean;
  issues: ReactNode;
  children: ReactNode;
  onSelect: (id: string | null) => void;
  onMarkTap: (id: string) => void;
  onJump: (id: string) => void;
  onColor: (c: MarkColor) => void;
  onBeginNote: () => string | null;
  onNote: (id: string, text: string) => void;
  onMore: () => void;
  onListen: () => void;
  onSpeed: () => void;
  onExport: () => void;
  onRefresh: (stored: boolean) => void;
}) {
  const { doc, marks, selected, hasPending, articleRef, settings, update } = p;
  const router = useRouter();
  const [dock, setDock] = useState(true);
  const [look, setLook] = useState(false);
  const [wide, setWide] = useState(false);
  const [next, setNext] = useState<DocMeta | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [bar, setBar] = useState<CSSProperties | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1160px)');
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const load = () => listDocs().then((all) => setNext(queue(all.filter((d) => d.id !== doc.id), loadMinutes())[0] ?? null));
    void load();
    window.addEventListener('omniverse:changed', load);
    return () => window.removeEventListener('omniverse:changed', load);
  }, [doc.id]);

  // The toolbar leaves while reading on, and returns when scrolling back or at either end.
  useEffect(() => {
    const el = articleRef.current;
    if (!el) return;
    let last = el.scrollTop;
    const opened = Date.now();
    const onScroll = () => {
      const now = el.scrollTop;
      if (Math.abs(now - last) < 8) return;
      // Opening jumps to the saved place. That is not the reader scrolling.
      if (Date.now() - opened < 800) {
        last = now;
        return;
      }
      setDock(now < last || now < 40 || now + el.clientHeight > el.scrollHeight - 40);
      if (now > last) setLook(false);
      last = now;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [articleRef]);

  // Keep the colours beside the selected words or the tapped mark.
  const selectedId = selected?.id;
  useEffect(() => {
    const place = () => {
      let rects: DOMRect[] = [];
      const sel = window.getSelection();
      if (hasPending && sel?.rangeCount) rects = [...sel.getRangeAt(0).getClientRects()];
      else if (selectedId) rects = [...(articleRef.current?.querySelectorAll('.mk.sel') ?? [])].map((e) => e.getBoundingClientRect());
      rects = rects.filter((r) => r.width > 0);
      if (!rects.length) {
        // A mark whose text is gone has no place, so its tools sit in the middle.
        setBar(selectedId && !hasPending ? { left: Math.max(8, window.innerWidth / 2 - 160), top: window.innerHeight / 2 } : null);
        return;
      }
      const end = rects[rects.length - 1];
      const width = Math.min(window.innerWidth - 16, hasPending ? 282 : 326);
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, Math.min(...rects.map((r) => r.left))));
      const below = end.bottom + 10;
      setBar({ left, top: below + 60 < window.innerHeight ? below : Math.max(8, rects[0].top - 60) });
    };
    place();
    const el = articleRef.current;
    document.addEventListener('selectionchange', place);
    window.addEventListener('resize', place);
    el?.addEventListener('scroll', place, { passive: true });
    return () => {
      document.removeEventListener('selectionchange', place);
      window.removeEventListener('resize', place);
      el?.removeEventListener('scroll', place);
    };
  }, [hasPending, selectedId, marks, articleRef]);

  const putAway = async (then: DocMeta | null) => {
    if (!doc.archivedAt) await setArchived(doc.id, true);
    router.push(then ? `/read/${then.id}` : '/');
  };

  const done = p.total ? Math.min(1, (p.pos + 1) / p.total) : 0;
  const left = Math.max(0, Math.ceil(((1 - done) * p.total) / 230));
  const noted = (i: number) => (p.marksByBlock.get(i) ?? NONE).filter((m) => m.note);
  const lost = marks.filter((m) => m.block < 0);
  const note = (m: Mark) => (
    <button key={m.id} className="r2-side" style={{ borderColor: swatchVar(m.color, m.style) }} onClick={() => setEditing(m.id)}>
      <b>{tagOf(m.color, m.style)}</b>
      {m.note}
    </button>
  );
  const edited = marks.find((m) => m.id === editing);
  const tools = (hasPending || (selected && !p.more)) && bar && !edited;

  return (
    <div className={'reader r2' + (settings.penMode ? ' pen-on' : '')}>
      <div className="r2-progress" style={{ width: `${done * 100}%` }} />
      <main
        className="article"
        ref={articleRef}
        onClick={(e) => {
          const t = e.target as HTMLElement;
          if (t.closest('.mk,a,button,form,input,textarea')) return;
          if (selected) return p.onSelect(null);
          if (look) return setLook(false);
          if (window.getSelection()?.isCollapsed) setDock((v) => !v);
        }}
      >
        <div className="article-inner serif" data-scope="article">
          <h1>{doc.title}</h1>
          <p className="r2-meta">{[doc.site, doc.byline, `${minutesLeft({ ...doc, pos: 0 })} min`].filter(Boolean).join(' · ')}</p>
          {p.issues}
          {doc.blocks.map((b, i) => {
            const notes = noted(i);
            return (
              <Fragment key={i}>
                {wide && notes.map(note)}
                <BlockView
                  block={b}
                  index={i}
                  marks={p.marksByBlock.get(i) ?? NONE}
                  sentence={p.sentence?.block === i ? p.sentence : null}
                  word={p.word?.block === i ? p.word : null}
                  selectedId={selected?.id ?? null}
                  asset={b.src ? doc.assets?.[b.src] : undefined}
                  onMarkTap={p.onMarkTap}
                  onJump={p.onJump}
                />
                {!wide && notes.map(note)}
              </Fragment>
            );
          })}
          <footer className="r2-end">
            {lost.length > 0 && (
              <div>
                <p>Marks whose text is no longer in the article</p>
                {lost.map((m) => (
                  <button key={m.id} className="r2-side here" style={{ borderColor: swatchVar(m.color, m.style) }} onClick={() => p.onSelect(m.id)}>
                    {m.text}
                  </button>
                ))}
              </div>
            )}
            {next && (
              <>
                <p>Next, {minutesLeft(next)} min</p>
                <h2>{next.title}</h2>
              </>
            )}
            <div className="h2-act">
              {next && (
                <button className="h2-btn main" onClick={() => void putAway(next)}>
                  {doc.archivedAt ? 'Read next' : 'Archive and read next'}
                </button>
              )}
              <button className={'h2-btn' + (next ? '' : ' main')} onClick={() => void putAway(null)}>
                {doc.archivedAt ? 'Library' : next ? 'Archive and stop' : 'Archive'}
              </button>
            </div>
            <div className="r2-more">
              {marks.length > 0 && (
                <button className="h2-quiet" onClick={p.onExport}>
                  Copy {marks.length} {marks.length === 1 ? 'mark' : 'marks'}
                </button>
              )}
              {doc.url && (
                <>
                  <a className="h2-quiet" href={doc.url} target="_blank" rel="noopener noreferrer">
                    Open original
                  </a>
                  <button className="h2-quiet" disabled={p.refreshing} onClick={() => p.onRefresh(false)}>
                    {p.refreshing ? 'Reading' : 'Fetch again'}
                  </button>
                  <button className="h2-quiet" disabled={p.refreshing} onClick={() => p.onRefresh(true)}>
                    Rebuild from saved copy
                  </button>
                </>
              )}
            </div>
          </footer>
        </div>
      </main>

      {!p.listening && (
        <nav className={'dock' + (dock || look ? '' : ' off')} aria-label="Reading tools" onFocus={() => setDock(true)}>
          <Link href="/" className="icon-btn" aria-label="Back to library" style={{ color: 'inherit' }}>
            <Back />
          </Link>
          <button className="icon-btn" aria-label="Listen" onClick={p.onListen}>
            <Headphones />
          </button>
          <button className="icon-btn" aria-label="Speed read" onClick={p.onSpeed}>
            <Bolt />
          </button>
          <span className="dock-text">{left} min left</span>
          <button className="icon-btn" aria-label="Appearance and version" aria-expanded={look} onClick={() => setLook((v) => !v)}>
            <span style={{ fontWeight: 600, fontSize: 16 }}>Aa</span>
          </button>
          <button
            className="icon-btn"
            aria-label={doc.archivedAt ? 'Move back to To read' : 'Archive'}
            onClick={() => (doc.archivedAt ? void setArchived(doc.id, false).then(() => savePosition(doc.id, 0)).then(() => router.push('/')) : void putAway(null))}
          >
            <Archive />
          </button>
        </nav>
      )}
      {look && (
        <Appearance
          settings={settings}
          update={(x) => {
            // Leave at the exact place, so the other version opens there.
            if (x.ui) void savePosition(doc.id, p.pos).then(() => update(x));
            else update(x);
          }}
        />
      )}

      {tools && (
        <div className="r2-tools" role="toolbar" aria-label="Mark" style={bar!} onPointerDown={(e) => e.preventDefault()}>
          {COLORS.map((c) => (
            <button key={c} aria-label={COLOR_LABEL[c]} title={COLOR_LABEL[c]} aria-pressed={!hasPending && selected?.color === c} onClick={() => p.onColor(c)}>
              <i style={{ background: swatchVar(c, selected && !hasPending ? selected.style : settings.armedStyle) }} />
            </button>
          ))}
          <button
            aria-label="Note"
            onClick={() => {
              const id = p.onBeginNote();
              p.onSelect(null);
              setEditing(id);
            }}
          >
            <Note />
          </button>
          {!hasPending && (
            <button aria-label="Underline, flag, resize, copy or delete" onClick={p.onMore}>
              <More />
            </button>
          )}
        </div>
      )}
      {edited && <NoteEditor key={edited.id} mark={edited} onSave={(t) => p.onNote(edited.id, t)} onClose={() => setEditing(null)} />}
      {p.children}
    </div>
  );
}
