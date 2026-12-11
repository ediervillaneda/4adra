import { Context, MiddlewareHandler } from 'hono';
import { AppEnv } from '../AppEnv';
import { DomainError } from '../../../domain/errors/DomainError';

/** Debe coincidir con `period` en `ratelimits` de wrangler.jsonc. */
export const RATE_LIMIT_PERIOD_SECONDS = 60;

/** Lo que usamos del binding de Rate Limiting de Workers. */
export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** Límites de ADR-011; las cifras viven en wrangler.jsonc. */
export interface RateLimiters {
  /** Rutas sin sesión, por IP. */
  anonymous: RateLimiter;
  /** Lecturas, por usuario. */
  reads: RateLimiter;
  /** Mutaciones, por usuario. */
  mutations: RateLimiter;
}

class RateLimitedException extends DomainError {
  readonly code = 'RATE_LIMITED';

  constructor() {
    super('Demasiadas solicitudes. Espera un minuto y vuelve a intentarlo.');
  }
}

export async function consume(limiter: RateLimiter, key: string): Promise<void> {
  if (!(await limiter.limit({ key })).success) {
    throw new RateLimitedException();
  }
}

/** En local no hay cabecera de Cloudflare: todas las solicitudes comparten el mismo contador. */
export function clientIp(c: Context<AppEnv>): string {
  return c.req.header('cf-connecting-ip') ?? 'unknown';
}

/**
 * `/api/auth/*`: por IP. La consulta de sesión la hace la PWA continuamente (y varias personas
 * pueden compartir IP), así que cuenta como lectura y no con el límite estricto.
 */
export function authRoutesRateLimit(limiters: RateLimiters): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const limiter = c.req.path.endsWith('/get-session') ? limiters.reads : limiters.anonymous;
    await consume(limiter, clientIp(c));
    await next();
  };
}

export function userRateLimit(limiters: RateLimiters): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const limiter = c.req.method === 'GET' ? limiters.reads : limiters.mutations;
    await consume(limiter, c.get('actor').userId.toString());
    await next();
  };
}
