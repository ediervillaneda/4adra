import { MiddlewareHandler } from 'hono';
import { AppEnv } from '../AppEnv';
import { AuthenticationProvider } from '../../../domain/auth/AuthenticationProvider';
import { SessionCredential } from '../../../domain/auth/SessionCredential';
import { UnauthenticatedException } from '../../../domain/auth/errors';
import { clientIp, consume, RateLimiter } from './rateLimit';

export function authenticateMiddleware(
  provider: AuthenticationProvider,
  anonymous: RateLimiter,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    // Solo los intentos fallidos cuentan por IP: con sesión válida el límite es por usuario.
    const { actor, renewedCredentials } = await provider
      .resolveSession(SessionCredential.fromCookieHeader(c.req.header('cookie')))
      .catch(async (error: unknown) => {
        if (error instanceof UnauthenticatedException) {
          await consume(anonymous, clientIp(c));
        }
        throw error;
      });
    c.set('actor', actor);
    // Si Better Auth extendió la sesión, la cookie renovada debe llegar al navegador.
    for (const setCookie of renewedCredentials) {
      c.header('set-cookie', setCookie, { append: true });
    }
    await next();
  };
}
