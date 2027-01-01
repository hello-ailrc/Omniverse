import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/source-serif-4';
import '@fontsource-variable/source-serif-4/wght-italic.css';
import '@fontsource-variable/jetbrains-mono';
import 'katex/dist/katex.min.css';
import './globals.css';
import './v2.css';
import SyncBoot from '@/components/SyncBoot';

export const metadata: Metadata = {
  title: 'Reader',
  description: 'Save, read, mark, speed-read and listen.',
  appleWebApp: { capable: true, title: 'Reader', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#262624',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="charcoal">
      <body>
        <SyncBoot />
        {children}
      </body>
    </html>
  );
}
