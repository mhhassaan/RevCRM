import { ExecutionContext } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

/**
 * Rate-limit settings (see README "Security").
 *
 * - Global default (every route): THROTTLE_LIMIT requests per THROTTLE_TTL_MS per client, counted
 *   separately for each route handler (that is how @nestjs/throttler builds its keys).
 * - Strict limits, applied with @LoginThrottle() / @AiThrottle(): THROTTLE_LOGIN_LIMIT (5) and
 *   THROTTLE_AI_LIMIT (10) per minute. Login is limited hard to slow down password guessing; the
 *   AI endpoints cost money (every call hits the paid provider).
 * - The strict limits are read from the environment on every request (not once at import time) so
 *   the throttling e2e spec can start an app with tiny limits while all the other specs run with
 *   huge ones (.env.test), without touching production code paths.
 * - Clients are identified by IP (the library default). That is enough for this local app. Behind
 *   a reverse proxy (or the Next.js rewrite) set TRUST_PROXY so `req.ip` is the real client.
 */
export const STRICT_TTL_MS = 60_000;

export function envInt(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** Brute-force protection for POST /api/auth/login and /api/auth/change-password (default 5 per minute per IP, counted per route). */
export const LoginThrottle = () =>
  Throttle({ default: { limit: () => envInt('THROTTLE_LOGIN_LIMIT', 5), ttl: STRICT_TTL_MS } });

/** Cost protection for the AI endpoints (default 10 per minute per IP). */
export const AiThrottle = () =>
  Throttle({ default: { limit: () => envInt('THROTTLE_AI_LIMIT', 10), ttl: STRICT_TTL_MS } });

/** Message of the 429 response, depending on which route was hit. */
export function throttleMessage(context: ExecutionContext): string {
  const path: string = context.switchToHttp().getRequest().originalUrl ?? '';
  if (path.startsWith('/api/auth/login')) return 'Too many login attempts, try again in a minute';
  if (path.startsWith('/api/auth/change-password')) return 'Too many attempts, try again in a minute';
  if (path.startsWith('/api/ai/')) return 'Too many AI requests, try again in a minute';
  return 'Too many requests, please slow down and try again shortly';
}
