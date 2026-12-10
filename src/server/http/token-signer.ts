// Stateless signed tokens for the HTTP transport's OAuth layer.
//
// Every value the OAuth flow hands out (client ids, authorization codes,
// access tokens, refresh tokens) is a small JSON payload signed with HMAC-SHA256.
// Nothing is stored server-side, so the server can scale to zero and run on
// several instances (Cloud Run) without a database. Rotating the signing secret
// invalidates everything that was issued with it.

import { createHash, createHmac, timingSafeEqual } from 'crypto';

export type TokenType = 'client' | 'code' | 'access' | 'refresh';

const VERSION = 'v1';

export interface SignedPayload {
  readonly typ: TokenType;
  /** Expiry, seconds since epoch. Omitted for tokens that do not expire (client ids). */
  readonly exp?: number;
  readonly [key: string]: unknown;
}

export interface TokenSigner {
  sign(payload: SignedPayload): string;
  /** Returns the payload when the signature, type and expiry all check out, otherwise undefined. */
  verify<T extends SignedPayload>(token: string, expectedType: TokenType): T | undefined;
}

const base64url = (input: Buffer | string): string => Buffer.from(input).toString('base64url');

export const nowSeconds = (): number => Math.floor(Date.now() / 1000);

/** Constant-time string comparison that does not leak length. */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function sha256Base64url(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

export function createTokenSigner(secret: string, clock: () => number = nowSeconds): TokenSigner {
  if (!secret || secret.length < 32) {
    throw new Error('Token signing secret must be at least 32 characters');
  }

  // Derive one key per token type so a token of one type can never be replayed as another.
  const keyFor = (typ: TokenType): Buffer => createHmac('sha256', secret).update(`motion-mcp:${typ}`).digest();

  const mac = (typ: TokenType, body: string): string =>
    createHmac('sha256', keyFor(typ)).update(`${VERSION}.${body}`).digest('base64url');

  return {
    sign(payload) {
      const body = base64url(JSON.stringify(payload));
      return `${VERSION}.${body}.${mac(payload.typ, body)}`;
    },

    verify<T extends SignedPayload>(token: string, expectedType: TokenType): T | undefined {
      if (typeof token !== 'string' || token.length > 4096) return undefined;
      const parts = token.split('.');
      if (parts.length !== 3 || parts[0] !== VERSION) return undefined;
      const [, body, signature] = parts as [string, string, string];

      if (!safeEqual(signature, mac(expectedType, body))) return undefined;

      let payload: unknown;
      try {
        payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      } catch {
        return undefined;
      }
      if (!payload || typeof payload !== 'object') return undefined;
      const typed = payload as SignedPayload;
      if (typed.typ !== expectedType) return undefined;
      if (typed.exp !== undefined && (typeof typed.exp !== 'number' || typed.exp <= clock())) return undefined;
      return typed as T;
    },
  };
}
