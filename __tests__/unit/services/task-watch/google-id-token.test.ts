// Checks that the watch only accepts Google ID tokens meant for it, from its scheduler.

import { describe, expect, it } from '@jest/globals';
import { claimsMatch, createGoogleIdTokenVerifier } from '../../../../src/services/task-watch/google-id-token';

const NOW = new Date('2026-12-13T20:00:00.000Z');
const expected = { audience: 'https://motion-mcp-1.us-central1.run.app/watch/new-tasks', invoker: '1234567890' };
const inAnHour = String(Math.floor(NOW.getTime() / 1000) + 3600);
const good = { iss: 'https://accounts.google.com', aud: expected.audience, sub: '1234567890', exp: inAnHour };
const JWT = 'aaa.bbb.ccc';

describe('claimsMatch', () => {
  it('accepts a token from the scheduler for this audience', () => {
    expect(claimsMatch(good, expected, NOW)).toBe(true);
  });

  it('accepts the service account by verified email too', () => {
    const byEmail = { invoker: 'motion-mcp-scheduler@project.iam.gserviceaccount.com', audience: expected.audience };
    const claims = { ...good, sub: '999', email: byEmail.invoker, email_verified: 'true' };
    expect(claimsMatch(claims, byEmail, NOW)).toBe(true);
    expect(claimsMatch({ ...claims, email_verified: 'false' }, byEmail, NOW)).toBe(false);
  });

  it('refuses another audience, another caller, another issuer or an expired token', () => {
    expect(claimsMatch({ ...good, aud: 'https://elsewhere.example' }, expected, NOW)).toBe(false);
    expect(claimsMatch({ ...good, sub: '42' }, expected, NOW)).toBe(false);
    expect(claimsMatch({ ...good, iss: 'https://evil.example' }, expected, NOW)).toBe(false);
    expect(claimsMatch({ ...good, exp: String(Math.floor(NOW.getTime() / 1000) - 1) }, expected, NOW)).toBe(false);
  });
});

describe('createGoogleIdTokenVerifier', () => {
  const verifierAnswering = (status: number, body: unknown, calls: string[] = []) =>
    createGoogleIdTokenVerifier({
      ...expected,
      now: () => NOW,
      fetchImpl: (async (url: string | URL | Request) => {
        calls.push(String(url));
        return new Response(JSON.stringify(body), { status });
      }) as typeof fetch,
    });

  it('asks Google to check the token and then checks the claims', async () => {
    const calls: string[] = [];
    expect(await verifierAnswering(200, good, calls)(JWT)).toBe(true);
    expect(calls[0]).toBe('https://oauth2.googleapis.com/tokeninfo?id_token=aaa.bbb.ccc');
  });

  it('refuses a token Google rejects', async () => {
    expect(await verifierAnswering(400, { error: 'invalid_token' })(JWT)).toBe(false);
  });

  it('never sends something that is not a JWT to Google', async () => {
    const calls: string[] = [];
    expect(await verifierAnswering(200, good, calls)('not-a-jwt')).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
