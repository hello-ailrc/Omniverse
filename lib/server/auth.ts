// Every server route needs a signed-in user, and acts in storage with that user's own rights.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
export const BUCKET = 'library';

export type Caller = { uid: string; client: SupabaseClient } | { uid: null; client: null };

export async function whoIs(req: Request): Promise<Caller | NextResponse> {
  if (!URL_ || !KEY) {
    // On your own machine the app can be tried without an account.
    if (process.env.NODE_ENV !== 'production') return { uid: null, client: null };
    return NextResponse.json({ error: 'Saving links needs Supabase to be set up on this site.' }, { status: 503 });
  }
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (token) {
    const client = createClient(URL_, KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data } = await client.auth.getUser(token);
    if (data.user) return { uid: data.user.id, client };
  }
  return NextResponse.json({ error: 'Sign in first, then save.', code: 'signed-out' }, { status: 401 });
}

export const validId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{6,40}$/.test(id);
