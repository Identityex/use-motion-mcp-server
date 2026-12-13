// Checks a Google-signed ID token, such as the one Cloud Scheduler sends when a
// job has an OIDC token set. This lets the scheduler call the watch as its own
// service account, so no shared secret has to be stored in Terraform or in the
// scheduler job.
//
// The token is checked with Google's tokeninfo endpoint, which validates the
// signature and expiry. That costs one request per check, which is fine for a
// job that runs every few minutes. The claims are then held to what we expect:
// Google as issuer, our own URL as audience, and the scheduler's service
// account (by its unique id or its email) as the caller.

type Fetch = typeof fetch;

const TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export interface GoogleIdTokenExpectations {
  /** The audience the caller was told to use, e.g. https://service-url/watch/new-tasks */
  readonly audience: string;
  /** The calling service account: its unique id (the token's sub) or its email. */
  readonly invoker: string;
}

export interface GoogleIdTokenVerifierOptions extends GoogleIdTokenExpectations {
  readonly fetchImpl?: Fetch;
  readonly now?: () => Date;
}

interface TokenInfoClaims {
  readonly iss?: string;
  readonly aud?: string;
  readonly sub?: string;
  readonly email?: string;
  readonly email_verified?: string | boolean;
  readonly exp?: string | number;
}

/** True when the claims Google returned match what we expect. Pure. */
export function claimsMatch(claims: TokenInfoClaims, expected: GoogleIdTokenExpectations, now: Date): boolean {
  if (!claims.iss || !GOOGLE_ISSUERS.has(claims.iss)) return false;
  if (claims.aud !== expected.audience) return false;
  const expiresAt = Number(claims.exp) * 1000;
  if (!Number.isFinite(expiresAt) || expiresAt <= now.getTime()) return false;
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true';
  return claims.sub === expected.invoker || (emailVerified && claims.email === expected.invoker);
}

export type IdTokenVerifier = (token: string) => Promise<boolean>;

export function createGoogleIdTokenVerifier(options: GoogleIdTokenVerifierOptions): IdTokenVerifier {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => new Date());
  return async token => {
    if (!JWT_SHAPE.test(token)) return false;
    const response = await fetchImpl(`${TOKENINFO_URL}?id_token=${encodeURIComponent(token)}`);
    if (!response.ok) return false;
    const claims = (await response.json()) as TokenInfoClaims;
    return claimsMatch(claims, options, now());
  };
}
