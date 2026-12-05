import type { Config } from '../configuration/config.js';
import { readLimited } from '../utilities/limited-body.js';
export async function introspect(token: string, cfg: Config, requestFetch: typeof fetch = fetch): Promise<boolean> {
  try {
    const basic = Buffer.from(`${encodeURIComponent(cfg.OAUTH_INTROSPECTION_CLIENT_ID)}:${encodeURIComponent(cfg.OAUTH_INTROSPECTION_CLIENT_SECRET)}`).toString('base64');
    const response = await requestFetch(cfg.OAUTH_INTROSPECTION_URL, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { authorization: `Basic ${basic}`, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ token, token_type_hint: 'access_token' })
    });
    if (!response.ok) return false;
    const raw = await readLimited(response, 16384);
    const claims = JSON.parse(raw);
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    return claims.active === true && claims.iss === cfg.OAUTH_ISSUER && aud.includes(cfg.OAUTH_AUDIENCE)
      && typeof claims.exp === 'number' && claims.exp > Date.now() / 1000
      && typeof claims.scope === 'string' && claims.scope.split(/\s+/).includes(cfg.OAUTH_REQUIRED_SCOPE);
  } catch { return false; }
}
