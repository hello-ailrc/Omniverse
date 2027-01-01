'use client';
import type { Settings, ThemeName, UiVersion } from '@/lib/types';

const THEMES: { name: ThemeName; label: string; bg: string; fg: string }[] = [
  { name: 'charcoal', label: 'Charcoal', bg: '#262624', fg: '#ece9e1' },
  { name: 'gold', label: 'Gold', bg: '#1c1b19', fg: '#ddbf73' },
  { name: 'light', label: 'Light', bg: '#faf9f5', fg: '#1f1e1c' },
  { name: 'sepia', label: 'Sepia', bg: '#f3ead7', fg: '#3a2f22' },
];

// Switch between the two interfaces. The library, marks and place in the article are shared.
export function VersionSwitch({ ui, update }: { ui: UiVersion; update: (p: Partial<Settings>) => void }) {
  return (
    <div className="seg" role="group" aria-label="App version">
      {(['v1', 'v2'] as const).map((v) => (
        <button key={v} aria-pressed={ui === v} aria-label={`Version ${v[1]}`} onClick={() => update({ ui: v })}>
          V{v[1]}
        </button>
      ))}
    </div>
  );
}

export default function Appearance({ settings, update }: { settings: Settings; update: (p: Partial<Settings>) => void }) {
  return (
    <div className="sheet" role="dialog" aria-label="Appearance">
      <div className="row">
        <span>App version</span>
        <VersionSwitch ui={settings.ui} update={update} />
      </div>
      <span className="label">Theme</span>
      <div className="row" style={{ justifyContent: 'flex-start' }}>
        {THEMES.map((t) => (
          <button
            key={t.name}
            className="theme-btn"
            aria-pressed={settings.theme === t.name}
            style={{ background: t.bg, color: t.fg }}
            onClick={() => update({ theme: t.name })}
          >
            {t.label}
          </button>
        ))}
        <button
          className="theme-btn"
          aria-pressed={settings.theme === 'custom'}
          style={{ background: settings.customBg, color: settings.customFg }}
          onClick={() => update({ theme: 'custom' })}
        >
          Custom
        </button>
      </div>
      {settings.theme === 'custom' && (
        <div className="row">
          <label htmlFor="cbg">Background</label>
          <input id="cbg" type="color" value={settings.customBg} onChange={(e) => update({ customBg: e.target.value })} />
          <label htmlFor="cfg">Text</label>
          <input id="cfg" type="color" value={settings.customFg} onChange={(e) => update({ customFg: e.target.value })} />
        </div>
      )}
      <div className="row">
        <label htmlFor="acc">Accent and RSVP focus colour</label>
        <input id="acc" type="color" value={settings.accent} onChange={(e) => update({ accent: e.target.value })} />
      </div>
      <div className="slider">
        <label htmlFor="fs" className="top">
          <span>Text size</span>
          <b>{settings.fontSize}px</b>
        </label>
        <input
          id="fs"
          type="range"
          min={15}
          max={28}
          value={settings.fontSize}
          onChange={(e) => update({ fontSize: Number(e.target.value) })}
        />
      </div>
      {settings.ui === 'v2' && (
        <label className="row" style={{ minHeight: 44 }}>
          Pen mode: mark text as soon as you lift the pen
          <input type="checkbox" checked={settings.penMode} onChange={(e) => update({ penMode: e.target.checked })} style={{ width: 22, height: 22, accentColor: 'var(--accent)' }} />
        </label>
      )}
    </div>
  );
}
