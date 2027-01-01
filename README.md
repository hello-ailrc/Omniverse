# Omniverse

A personal read-it-later app: save articles, mark them with a colour code, speed-read with RSVP, and listen.

## Run locally

    npm install
    npm run dev

Then open http://localhost:3000.

## What is in this version

- Save an article by link, with the browser extension, or by pasting text.
- Articles keep their pictures, captions, links, formatting, code, tables, nested lists, footnotes, embeds (as links) and maths.
- A warning when a save looks incomplete, with ways to try again. Reading an article again keeps its marks on the same words.
- Private copies of each page and its pictures, so articles outlive the original site.
- Reader with four themes plus a custom theme, text size, and saved reading position.
- Mark bar (left edge on tablet and laptop, bottom edge on phone): five colours, underline or highlight, reference flag, pen mode, notes, copy, delete.
- Notebook grouped by tag, with one-tap copy of all marks as Markdown.
- Tap a mark for a pop-up: recolour, grow or shrink it word by word, flag, note, copy, delete.
- Highlights section in the library: every mark across all articles, with search and filters, each opening its article at that spot.
- RSVP with a context strip, focus letter, sentence and 10-word seek, speed and words-at-a-time controls, "mark this sentence", and an optional voice that reads along.
- Listening with the device's built-in voices, a Now Reading panel (sentence or RSVP view), sentence and 5-second seek, speed and voice controls.

## Two versions of the interface

Version 1 is the original. Version 2 is quieter: it asks how long you have, suggests one article, and keeps the tools out of sight until you need them. Both use the same library, marks and reading position, so you can switch at any time, even in the middle of an article.

- In version 1: the V1/V2 switch beside "Library", or under Aa while reading.
- In version 2: the switch at the foot of the home screen, or under Aa.

The choice is kept per device. The archive belongs to version 2, and version 1 lists every article. `components/Library.tsx` draws version 1's library, `components/Home.tsx` and `components/ReaderNew.tsx` draw version 2, and `components/Reader.tsx` holds the reading logic they share.

## Sync between devices

Articles, marks, notes, flags and reading position sync through Supabase. Each device keeps a full copy and works offline; changes are sent when it is back online, and the most recent change wins. Appearance settings stay per device.

Setup, once:

1. In Supabase, run `supabase/schema_v2.sql` in the SQL Editor. Run it again after an update that changes it; that is always safe. (`schema.sql` belongs to the first version; its tables are no longer used, and nothing deletes them.)
2. In Supabase, set Authentication > URL Configuration > Site URL to the app's address.
3. In Vercel, add the environment variables `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the anon key also works, as `NEXT_PUBLIC_SUPABASE_ANON_KEY`), then redeploy.
4. In the app, tap Sign in in the library, create an account, confirm the email, and sign in on each device.
5. In Supabase, turn off new sign-ups so nobody else can create an account.

Saving links needs a signed-in user, because the server fetches pages on your behalf. Without the environment variables, a deployed app can only save pasted text; `npm run dev` can save links without an account.

## Browser extension

For Chrome, Edge, Brave and Arc. It saves the page exactly as you see it, including pages you are logged in to.

1. Open `chrome://extensions`, turn on Developer mode, choose Load unpacked, and pick the `extension` folder.
2. Enter your app's address on the page that opens, and allow access to it.
3. Sign in to the app in the same browser.
4. Click the toolbar button, or press Alt+Shift+S, on any article. A tick means saved, `?` means something may be missing, `!` means it was not saved.

## Checks

    npm test
    npm run typecheck

## Not yet built

- RSS, newsletters, PDFs, offline app shell, and the Kokoro voice.

## Where things live

- `lib/store.ts` is the only file that reads or writes saved data on the device, and keeps the outbox of changes to send.
- `lib/sync.ts` sends the outbox to Supabase, brings in changes from other devices, and handles sign-in.
- `supabase/schema_v2.sql` creates the tables, private file storage, per-user access rules and the newest-change-wins rule.
- `lib/text.ts` holds the word and sentence model shared by the reader, RSVP and listening.
- `lib/extract/` turns a page's HTML into article blocks. `sites.ts` holds the rules for particular sites.
- `lib/anchor.ts` finds the place of each mark again after an article is re-read.
- `lib/capture.ts` runs a save from start to finish on the device.
- `app/api/extract/route.ts` fetches a page and extracts it; `app/api/images/route.ts` stores its pictures.
- `lib/server/safeFetch.ts` stops saved links from reaching private addresses.
