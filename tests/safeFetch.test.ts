import { describe, expect, it } from 'vitest';
import { checkUrl, decodeHtml, isPublicAddress } from '@/lib/server/safeFetch';

describe('address checks', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '64:ff9b::a00:1', '2002:7f00:1::', 'nonsense'])('blocks %s', (ip) =>
    expect(isPublicAddress(ip)).toBe(false));
  it.each(['8.8.8.8', '172.32.0.1', '2606:4700::1111'])('allows %s', (ip) => expect(isPublicAddress(ip)).toBe(true));
  it.each(['http://localhost/', 'http://127.1/', 'http://0x7f000001/', 'http://2130706433/', 'http://[::1]/', 'http://[::ffff:7f00:1]/', 'http://db.internal/', 'http://localhost./', 'https://a.com:6379/', 'file:///etc/passwd', 'https://u:p@a.com/', 'nope'])(
    'refuses %s', (u) => expect(() => checkUrl(u)).toThrow());
  it('accepts an ordinary address', () => expect(checkUrl('https://example.com/a?b=1').href).toBe('https://example.com/a?b=1'));
});

it('decodes older character sets', () => {
  expect(decodeHtml(Buffer.from([0x63, 0x61, 0x66, 0xe9]), 'text/html; charset=iso-8859-1')).toBe('café');
  expect(decodeHtml(Buffer.concat([Buffer.from('<meta charset="windows-1252">'), Buffer.from([0x93])]), 'text/html')).toContain('“');
});
