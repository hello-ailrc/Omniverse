'use client';
import Home from '@/components/Home';
import Library from '@/components/Library';
import { useSettings } from '@/lib/useSettings';

export default function Page() {
  const [settings, update, ready] = useSettings();
  if (!ready) return <main className="library" aria-busy="true" />;
  return settings.ui === 'v2' ? <Home settings={settings} update={update} /> : <Library update={update} />;
}
