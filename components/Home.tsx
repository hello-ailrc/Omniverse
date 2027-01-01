'use client';
// Version 2 of the library: one question, one suggestion, and the rest in a plain list.
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { save, saveText, storeImages } from '@/lib/capture';
import { TIMES, isStarted, keepMinutes, loadMinutes, minutesLeft, progress, queue } from '@/lib/queue';
import { deleteDoc, listDocs, searchDocs, setArchived, type Hit } from '@/lib/store';
import type { DocMeta, Settings } from '@/lib/types';
import Appearance, { VersionSwitch } from './Appearance';
import Highlights from './Highlights';
import { Bolt, Headphones, More, Search } from './icons';
import SyncPanel from './SyncPanel';

type Tab = 'read' | 'archive' | 'highlights';
const TABS: [Tab, string][] = [['read', 'To read'], ['archive', 'Archive'], ['highlights', 'Highlights']];
const PAGE = 40;
const isLink = (s: string) => /^(https?:\/\/\S+|(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?)$/i.test(s.trim());

function Menu({ doc, onArchive, onDelete }: { doc: DocMeta; onArchive: (d: DocMeta) => void; onDelete: (d: DocMeta) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', away);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', away);
    };
  }, [open]);
  return (
    <div className="h2-menu" ref={box}>
      <button className="icon-btn" aria-label={`More for ${doc.title}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <More />
      </button>
      {open && (
        <div className="h2-pop">
          <button
            onClick={() => {
              setOpen(false);
              onArchive(doc);
            }}
          >
            {doc.archivedAt ? 'Move back to To read' : 'Archive'}
          </button>
          {doc.url && (
            <a href={doc.url} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
              Open original
            </a>
          )}
          <button
            className="bad"
            onClick={() => {
              setOpen(false);
              onDelete(doc);
            }}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

export default function Home({ settings, update }: { settings: Settings; update: (p: Partial<Settings>) => void }) {
  const [docs, setDocs] = useState<DocMeta[] | null>(null);
  const [tab, setTab] = useState<Tab>('read');
  const [minutes, setMinutes] = useState(15);
  const [skip, setSkip] = useState(0);
  const [shown, setShown] = useState(PAGE);
  const [look, setLook] = useState(false);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState({ title: '', text: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null);
  const field = useRef<HTMLInputElement | null>(null);

  const load = useCallback(() => listDocs().then(setDocs), []);
  useEffect(() => {
    setMinutes(loadMinutes());
    try {
      const t = sessionStorage.getItem('lib-tab');
      if (t === 'archive' || t === 'highlights') setTab(t);
    } catch {
      // storage unavailable: start on To read
    }
    void load();
    window.addEventListener('omniverse:changed', load);
    return () => window.removeEventListener('omniverse:changed', load);
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFinding(false);
        setLook(false);
      }
      if (e.key !== '/' || e.metaKey || e.ctrlKey || /^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return;
      e.preventDefault();
      setFinding(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (finding) field.current?.focus();
    else {
      setQuery('');
      setPasting(false);
      setError('');
    }
  }, [finding]);

  // Search as you type, ignoring answers to an older question.
  useEffect(() => {
    if (!query.trim() || isLink(query)) return setHits(null);
    let live = true;
    const t = window.setTimeout(() => void searchDocs(query).then((h) => live && setHits(h)), 120);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [query, docs]);

  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), 6000);
    return () => window.clearTimeout(t);
  }, [undo]);

  const pickTab = (t: Tab) => {
    setTab(t);
    setShown(PAGE);
    setFinding(false);
    try {
      sessionStorage.setItem('lib-tab', t);
    } catch {
      // storage unavailable: the choice lasts for this visit only
    }
  };
  const pickMinutes = (n: number) => {
    setMinutes(n);
    setSkip(0);
    keepMinutes(n);
  };

  const archive = async (d: DocMeta) => {
    const on = !d.archivedAt;
    await setArchived(d.id, on);
    await load();
    setUndo({
      text: on ? 'Archived' : 'Moved back to To read',
      run: () => {
        setUndo(null);
        void setArchived(d.id, !on).then(load);
      },
    });
  };
  const remove = async (d: DocMeta) => {
    if (!window.confirm(`Delete "${d.title}" and its marks?`)) return;
    await deleteDoc(d.id);
    await load();
  };

  const saveLink = async () => {
    if (!isLink(query) || busy) return;
    setBusy(true);
    setError('');
    try {
      const raw = query.trim();
      const got = await save({ url: /^https?:\/\//i.test(raw) ? raw : 'https://' + raw });
      void storeImages(got.id);
      await load();
      pickTab('read');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The page could not be saved.');
    }
    setBusy(false);
  };
  const savePasted = async () => {
    if (!pasted.text.trim()) return setError('Paste some text first.');
    await saveText(pasted.title, pasted.text);
    setPasted({ title: '', text: '' });
    await load();
    pickTab('read');
  };

  const row = (d: DocMeta, snippet?: string) => (
    <li key={d.id}>
      <Link href={`/read/${d.id}`}>
        <span className="h2-title">{d.title}</span>
        {snippet && <span className="h2-snip">{snippet}</span>}
        <span className="h2-meta">
          {[d.site, `${minutesLeft(d)} min${isStarted(d) ? ' left' : ''}`, d.issues?.length ? 'May be incomplete' : null].filter(Boolean).join(' · ')}
        </span>
      </Link>
      <Menu doc={d} onArchive={archive} onDelete={remove} />
    </li>
  );

  const waiting = (docs ?? []).filter((d) => !d.archivedAt);
  const fits = queue(waiting, minutes);
  const pick = fits.length ? fits[skip % fits.length] : null;
  const rest = fits.filter((d) => d !== pick);
  const longer = waiting.length - fits.length;
  const archived = (docs ?? []).filter((d) => d.archivedAt).sort((a, b) => b.archivedAt! - a.archivedAt!);
  const searching = finding && (pasting || !!query.trim());

  return (
    <main className="home2">
      <header className="h2-top">
        <nav aria-label="Library sections">
          {TABS.map(([t, name]) => (
            <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => pickTab(t)}>
              {name}
            </button>
          ))}
        </nav>
        <div className="h2-tools">
          <button className="icon-btn" aria-label="Search or save a link" aria-expanded={finding} onClick={() => setFinding((v) => !v)}>
            <Search />
          </button>
          <SyncPanel />
          <button className="icon-btn" aria-label="Appearance and version" aria-expanded={look} onClick={() => setLook((v) => !v)}>
            <span style={{ fontWeight: 600, fontSize: 16 }}>Aa</span>
          </button>
        </div>
        {look && <Appearance settings={settings} update={update} />}
      </header>

      {finding && (
        <section className="h2-find" aria-label="Search or save">
          {!pasting && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveLink();
              }}
            >
              <input
                ref={field}
                className="field"
                aria-label="Search, or paste a link to save"
                placeholder="Search, or paste a link to save"
                autoCapitalize="off"
                autoCorrect="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {isLink(query) && (
                <button className="btn primary" disabled={busy}>
                  {busy ? 'Saving' : 'Save'}
                </button>
              )}
            </form>
          )}
          {pasting && (
            <>
              <input className="field" aria-label="Title" placeholder="Title (optional)" value={pasted.title} onChange={(e) => setPasted({ ...pasted, title: e.target.value })} />
              <textarea className="field" aria-label="Text" placeholder="Paste the text here" value={pasted.text} onChange={(e) => setPasted({ ...pasted, text: e.target.value })} />
              <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={() => void savePasted()}>
                Save text
              </button>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {(!query.trim() || error) && (
            <button
              className="h2-quiet"
              onClick={() => {
                setError('');
                setPasting((v) => !v);
              }}
            >
              {pasting ? 'Back to search' : 'Paste text instead'}
            </button>
          )}
          {hits && !pasting && (hits.length ? <ul className="h2-list">{hits.slice(0, 60).map((h) => row(h.doc, h.snippet))}</ul> : <p className="muted">Nothing matches.</p>)}
        </section>
      )}

      {!searching && tab === 'read' && docs && (
        <>
          {waiting.length > 0 && (
            <div className="h2-ask" role="group" aria-label="How long have you got?">
              <span>How long have you got?</span>
              {TIMES.map((n) => (
                <button key={n} aria-pressed={minutes === n} onClick={() => pickMinutes(n)}>
                  {n ? `${n} min` : 'Any'}
                </button>
              ))}
            </div>
          )}
          {pick && (
            <section className="h2-hero" aria-label="Suggested">
              <h1>
                <Link href={`/read/${pick.id}`}>{pick.title}</Link>
              </h1>
              <p>
                {[pick.site, `${minutesLeft(pick)} min${isStarted(pick) ? ' left' : ''}`, pick.issues?.length ? 'May be incomplete' : null].filter(Boolean).join(' · ')}
              </p>
              <div className="h2-bar">
                <i style={{ width: `${isStarted(pick) ? progress(pick) * 100 : 0}%` }} />
              </div>
              <div className="h2-act">
                <Link className="h2-btn main" href={`/read/${pick.id}`}>
                  {isStarted(pick) ? 'Continue' : 'Read'}
                </Link>
                <Link className="h2-btn" href={`/read/${pick.id}#listen`}>
                  <Headphones />
                  Listen
                </Link>
                <Link className="h2-btn" href={`/read/${pick.id}#speed`}>
                  <Bolt />
                  Speed
                </Link>
                <span className="h2-side">
                  {fits.length > 1 && (
                    <button className="h2-quiet" onClick={() => setSkip((n) => n + 1)}>
                      Something else
                    </button>
                  )}
                  <Menu doc={pick} onArchive={archive} onDelete={remove} />
                </span>
              </div>
            </section>
          )}
          {!pick && waiting.length > 0 && <p className="h2-empty">Nothing that short is waiting. Try a little longer.</p>}
          {!waiting.length && (
            <div className="h2-empty">
              <p>{archived.length ? 'You have read everything here.' : 'Nothing saved yet.'}</p>
              <button className="btn primary" onClick={() => setFinding(true)}>
                Save a link
              </button>
            </div>
          )}
          {rest.length > 0 && <ul className="h2-list">{rest.slice(0, shown).map((d) => row(d))}</ul>}
          {rest.length > shown && (
            <button className="h2-quiet" onClick={() => setShown((n) => n + PAGE)}>
              Show more
            </button>
          )}
          {longer > 0 && (
            <button className="h2-quiet" onClick={() => pickMinutes(0)}>
              {longer} {longer === 1 ? 'takes' : 'take'} longer
            </button>
          )}
        </>
      )}

      {!searching && tab === 'archive' && docs && (archived.length ? <ul className="h2-list">{archived.slice(0, shown).map((d) => row(d))}</ul> : <p className="h2-empty">Articles you finish are kept here.</p>)}
      {!searching && tab === 'archive' && archived.length > shown && (
        <button className="h2-quiet" onClick={() => setShown((n) => n + PAGE)}>
          Show more
        </button>
      )}
      {!searching && tab === 'highlights' && <Highlights />}

      <footer className="h2-foot">
        <VersionSwitch ui="v2" update={update} />
      </footer>
      {undo && (
        <div className="h2-undo" role="status">
          {undo.text}
          <button onClick={undo.run}>Undo</button>
        </div>
      )}
    </main>
  );
}
