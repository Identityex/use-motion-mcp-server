import { describe, expect, it } from '@jest/globals';
import { createTokenSigner, safeEqual } from '../../../src/server/http/token-signer';

const SECRET = 'x'.repeat(40);

describe('token signer', () => {
  it('round-trips a payload', () => {
    const signer = createTokenSigner(SECRET);
    const token = signer.sign({ typ: 'access', cid: 'abc', exp: Math.floor(Date.now() / 1000) + 60 });
    expect(signer.verify(token, 'access')).toMatchObject({ typ: 'access', cid: 'abc' });
  });

  it('rejects a token of another type', () => {
    const signer = createTokenSigner(SECRET);
    const token = signer.sign({ typ: 'refresh', cid: 'abc', exp: Math.floor(Date.now() / 1000) + 60 });
    expect(signer.verify(token, 'access')).toBeUndefined();
  });

  it('rejects expired tokens', () => {
    let now = 1000;
    const signer = createTokenSigner(SECRET, () => now);
    const token = signer.sign({ typ: 'access', exp: 1010 });
    expect(signer.verify(token, 'access')).toBeDefined();
    now = 1010;
    expect(signer.verify(token, 'access')).toBeUndefined();
  });

  it('rejects tampered payloads and other secrets', () => {
    const signer = createTokenSigner(SECRET);
    const token = signer.sign({ typ: 'client', ru: ['https://claude.ai/cb'], iat: 1 });
    const [v, , sig] = token.split('.');
    const forged = `${v}.${Buffer.from(JSON.stringify({ typ: 'client', ru: ['https://evil.example/cb'], iat: 1 })).toString('base64url')}.${sig}`;
    expect(signer.verify(forged, 'client')).toBeUndefined();
    expect(createTokenSigner('y'.repeat(40)).verify(token, 'client')).toBeUndefined();
    expect(signer.verify('garbage', 'client')).toBeUndefined();
  });

  it('refuses short secrets', () => {
    expect(() => createTokenSigner('short')).toThrow();
  });

  it('compares strings safely', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
