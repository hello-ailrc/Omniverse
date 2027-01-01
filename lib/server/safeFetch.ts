// Fetches pages and pictures from addresses the user supplies, without letting such an
// address (or a redirect from it) reach private machines.
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { BlockList, isIP } from 'node:net';
import { Agent, EnvHttpProxyAgent, fetch as undiciFetch, type Dispatcher } from 'undici';

const blocked = new BlockList();
(
  [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
    ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
    ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
  ] as [string, number][]
).forEach(([a, n]) => blocked.addSubnet(a, n, 'ipv4'));
// Only ordinary public IPv6 (2000::/3) is allowed, less the ranges that wrap or tunnel IPv4.
const publicV6 = new BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');
([['2001::', 32], ['2002::', 16], ['2001:db8::', 32]] as [string, number][]).forEach(([a, n]) => blocked.addSubnet(a, n, 'ipv6'));

export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !blocked.check(ip, 'ipv4');
  if (kind === 6) return publicV6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6');
  return false;
}

export class FetchProblem extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

export function checkUrl(raw: string | URL): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new FetchProblem('That does not look like a web address.', 400);
  }
  const host = u.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  const bad =
    !/^https?:$/.test(u.protocol) ||
    !!u.username || !!u.password ||
    !['', '80', '443'].includes(u.port) ||
    (isIP(host) ? !isPublicAddress(host) : !host.includes('.') || /\.(local|internal|localhost|lan|home|intranet)$/.test(host));
  if (bad) throw new FetchProblem('That address cannot be saved.', 400);
  return u;
}

// The address is checked at the moment of connecting, so a name cannot pass the check
// and then point somewhere else.
const guarded = new Agent({
  connect: {
    timeout: 10_000,
    lookup: (host, options, cb) => {
      dnsLookup(host, { ...options, all: true }, (err, found) => {
        const list = (found as LookupAddress[] | undefined) ?? [];
        if (err) return cb(err, '', 4);
        if (!list.length || list.some((a) => !isPublicAddress(a.address))) return cb(new Error('blocked address'), '', 4);
        if ((options as { all?: boolean }).all) return (cb as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
        cb(null, list[0].address, list[0].family);
      });
    },
  },
});

let dispatcher: Dispatcher | null = null;
function pick(): Dispatcher {
  // Where all traffic must leave through a proxy, that proxy decides what is reachable.
  dispatcher ??= process.env.HTTPS_PROXY || process.env.https_proxy ? new EnvHttpProxyAgent() : guarded;
  return dispatcher;
}

export type Fetched = { url: string; type: string; body: Buffer };

export async function safeFetch(raw: string, opts: { accept: string; maxBytes: number; timeout: number; referer?: string }): Promise<Fetched> {
  let url = checkUrl(raw);
  const signal = AbortSignal.timeout(opts.timeout);
  try {
    for (let hop = 0; hop < 6; hop++) {
      const res = await undiciFetch(url, {
        dispatcher: pick(),
        redirect: 'manual',
        signal,
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; PersonalReader/0.2)',
          accept: opts.accept,
          'accept-language': 'en,*;q=0.5',
          ...(opts.referer ? { referer: opts.referer } : {}),
        },
      });
      const next = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && next) {
        await res.body?.cancel();
        url = checkUrl(new URL(next, url));
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        throw new FetchProblem(
          [401, 402, 403, 429].includes(res.status)
            ? `The site refused the request (${res.status}). Open the page in your browser and save it with the extension.`
            : `The site answered with an error (${res.status}).`,
        );
      }
      const parts: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of res.body ?? []) {
        size += chunk.byteLength;
        if (size > opts.maxBytes) throw new FetchProblem('That page is too large to save.', 413);
        parts.push(chunk);
      }
      return { url: url.href, type: (res.headers.get('content-type') ?? '').toLowerCase(), body: Buffer.concat(parts) };
    }
    throw new FetchProblem('That address redirects too many times.');
  } catch (e) {
    if (e instanceof FetchProblem) throw e;
    throw new FetchProblem(signal.aborted ? 'The site took too long to answer.' : 'The page could not be reached.');
  }
}

// Older pages are not always UTF-8.
export function decodeHtml(body: Buffer, type: string): string {
  const head = body.subarray(0, 2048).toString('latin1');
  const name = type.match(/charset=["']?([\w-]+)/)?.[1] ?? head.match(/<meta[^>]+charset=["']?\s*([\w-]+)/i)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(name).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}
