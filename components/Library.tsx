'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { save, saveText, storeImages } from '@/lib/capture';
import { deleteDoc, listDocs } from '@/lib/store';
import type { DocMeta, Settings } from '@/lib/types';
import { VersionSwitch } from './Appearance';
import Highlights from './Highlights';
import { Trash } from './icons';
import SyncPanel from './SyncPanel';

// Version 1 of the library.
export default function Library({ update }: { update: (p: Partial<Settings>) => void }) {
  const [docs, setDocs] = useState<DocMeta[] | null>(null);
  const [url, setUrl] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'articles' | 'highlights'>('articles');

  // Come back to the same tab after opening an article.
  useEffect(() => {
    try {
      if (sessionStorage.getItem('lib-tab') === 'highlights') setTab('highlights');
    } catch {
      // storage unavailable: start on Articles
    }
  }, []);
  const pickTab = (t: 'articles' | 'highlights') => {
    setTab(t);
    try {
      sessionStorage.setItem('lib-tab', t);
    } catch {
      // storage unavailable: the choice lasts for this visit only
    }
  };

  useEffect(() => {
    const load = () => listDocs().then(setDocs);
    load();
    window.addEventListener('omniverse:changed', load);
    return () => window.removeEventListener('omniverse:changed', load);
  }, []);

  async function saveUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const target = /^https?:\/\//i.test(url.trim()) ? url.trim() : 'https://' + url.trim();
      const got = await save({ url: target });
      void storeImages(got.id);
      setDocs(await listDocs());
      setUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The page could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  async function savePaste() {
    if (!text.trim()) {
      setError('Paste some text first.');
      return;
    }
    setError('');
    await saveText(title, text);
    setDocs(await listDocs());
    setTitle('');
    setText('');
    setPasteOpen(false);
  }

  async function remove(d: DocMeta) {
    if (!window.confirm(`Delete "${d.title}" and its marks?`)) return;
    await deleteDoc(d.id);
    setDocs(await listDocs());
  }

  return (
    <main className="library">
      <div className="lib-head">
        <h1>Library</h1>
        <VersionSwitch ui="v1" update={update} />
        <SyncPanel />
        <div className="seg" role="group" aria-label="Library section">
          <button aria-pressed={tab === 'articles'} onClick={() => pickTab('articles')}>
            Articles
          </button>
          <button aria-pressed={tab === 'highlights'} onClick={() => pickTab('highlights')}>
            Highlights
          </button>
        </div>
      </div>

      {tab === 'highlights' && <Highlights />}

      {tab === 'articles' && (
        <>

      <section className="add" aria-label="Save something to read">
        <form className="add-row" onSubmit={saveUrl}>
          <label htmlFor="url" style={{ position: 'absolute', left: -9999 }}>
            Web address to save
          </label>
          <input
            id="url"
            className="field"
            inputMode="url"
            placeholder="Paste a link to save"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? 'Saving' : 'Save'}
          </button>
          <button className="btn" type="button" aria-expanded={pasteOpen} onClick={() => setPasteOpen((v) => !v)}>
            Paste text
          </button>
        </form>
        {pasteOpen && (
          <div className="add">
            <label htmlFor="ptitle" className="label">
              Title
            </label>
            <input id="ptitle" className="field" style={{ flex: 'none' }} value={title} onChange={(e) => setTitle(e.target.value)} />
            <label htmlFor="ptext" className="label">
              Text
            </label>
            <textarea id="ptext" className="field" style={{ flex: 'none' }} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="add-row">
              <button className="btn primary" type="button" onClick={savePaste}>
                Save text
              </button>
            </div>
          </div>
        )}
        {error && (
          <p className="error" role="alert" style={{ margin: 0 }}>
            {error}
          </p>
        )}
      </section>

      {docs && docs.length === 0 && <p className="muted">Nothing saved yet. Paste a link above to save your first article.</p>}

      {docs && docs.length > 0 && (
        <ul className="doc-list">
          {docs.map((d) => {
            const pct = d.words ? Math.round((Math.min(d.pos, d.words) / d.words) * 100) : 0;
            return (
              <li key={d.id}>
                <Link href={`/read/${d.id}`}>
                  <span className="doc-title serif">{d.title}</span>
                  <span className="doc-meta">
                    {[d.site, `${Math.max(1, Math.round(d.words / 230))} min`, pct > 0 ? `${pct}% read` : null, d.issues?.length ? 'May be incomplete' : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </Link>
                <button className="icon-btn" aria-label={`Delete ${d.title}`} onClick={() => remove(d)}>
                  <Trash />
                </button>
              </li>
            );
          })}
        </ul>
      )}
        </>
      )}
    </main>
  );
}
