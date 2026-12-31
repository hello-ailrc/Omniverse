'use client';
// Receives a page from the browser extension, saves it, and reports back.
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import SyncPanel from '@/components/SyncPanel';
import { save, storeImages } from '@/lib/capture';
import { syncNow, useSyncStatus } from '@/lib/sync';
import { useSettings } from '@/lib/useSettings';

type Page = { url: string; html: string };

export default function SavePage() {
  useSettings();
  const { ready, state: sync } = useSyncStatus();
  const [state, setState] = useState<'waiting' | 'saving' | 'done' | 'failed'>('waiting');
  const [message, setMessage] = useState('');
  const [id, setId] = useState('');
  const page = useRef<Page | null>(null);
  const started = useRef(false);

  const go = useCallback(async () => {
    if (!page.current) return;
    setState('saving');
    const reply = (ok: boolean, issues = 0) => window.postMessage({ type: 'omniverse:result', ok, issues }, window.location.origin);
    try {
      const got = await save(page.current);
      setId(got.id);
      setMessage(got.issues.map((i) => i.message).join(' '));
      await storeImages(got.id);
      await syncNow();
      setState('done');
      reply(true, got.issues.length);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'The page could not be saved.');
      setState('failed');
      reply(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return; // wait until the saved sign-in has been read
    const onMessage = (e: MessageEvent) => {
      // Only this very page can hand over an article; the extension posts from inside it.
      if (e.source !== window || e.origin !== window.location.origin || e.data?.type !== 'omniverse:capture') return;
      if (started.current || typeof e.data.url !== 'string' || typeof e.data.html !== 'string') return;
      started.current = true;
      page.current = { url: e.data.url, html: e.data.html };
      window.postMessage({ type: 'omniverse:received' }, window.location.origin);
      void go();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [ready, go]);

  return (
    <main className="library">
      <div className="lib-head">
        <h1>Save</h1>
        <SyncPanel />
      </div>
      <p role="status" style={{ margin: 0 }}>
        {state === 'waiting' && 'Waiting for a page from the browser extension.'}
        {state === 'saving' && 'Saving the page and its pictures.'}
        {state === 'done' && (message ? `Saved, but check it: ${message}` : 'Saved.')}
        {state === 'failed' && message}
      </p>
      {state === 'failed' && sync === 'signed-out' && <p className="muted">Sign in with the button above, then try again.</p>}
      <div className="add-row">
        {state === 'failed' && page.current && (
          <button className="btn primary" onClick={() => void go()}>
            Try again
          </button>
        )}
        {id && (
          <Link className="btn primary" href={`/read/${id}`}>
            Read it
          </Link>
        )}
        <Link className="btn" href="/">
          Library
        </Link>
      </div>
    </main>
  );
}
