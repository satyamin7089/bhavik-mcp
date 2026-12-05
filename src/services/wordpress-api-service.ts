import type { Config } from '../configuration/config.js';
import { readLimited } from '../utilities/limited-body.js';

export class WordPressError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export class WordPressService {
  private readonly base: string;
  private readonly authorization: string;
  private blockedUntil = 0;
  private active = 0;
  constructor(config: Pick<Config, 'WP_REST_URL' | 'WP_USERNAME' | 'WP_APPLICATION_PASSWORD'>, private requestFetch: typeof fetch = fetch) {
    this.base = config.WP_REST_URL.replace(/\/+$/, '') + '/';
    this.authorization = 'Basic ' + Buffer.from(`${config.WP_USERNAME}:${config.WP_APPLICATION_PASSWORD}`).toString('base64');
  }
  async request(path: string, options: {method?: 'GET' | 'POST' | 'DELETE', query?: Record<string, string | number>, body?: unknown} = {}): Promise<unknown> {
    if (Date.now() < this.blockedUntil) throw new WordPressError(429, 'upstream_backoff', 'WordPress rate limit is active. Try again later.');
    if (this.active >= 4) throw new WordPressError(429, 'local_backoff', 'Too many concurrent WordPress requests. Try again later.');
    this.active++;
    try {
      // Paths are constructed internally, never from user-supplied URLs.
      const url = new URL(path, this.base);
      if (!url.href.startsWith(this.base)) throw new Error('Invalid WordPress path');
      for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, String(value));
      let response: Response;
      try { response = await this.requestFetch(url, { method: options.method ?? 'GET', headers: { Authorization: this.authorization, Accept: 'application/json', ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: options.body === undefined ? undefined : JSON.stringify(options.body), redirect: 'error', signal: AbortSignal.timeout(7000) }); }
      catch { throw new WordPressError(503, 'wordpress_unreachable', 'WordPress request failed or timed out. A write may have succeeded; check before retrying.'); }
      if (response.status === 429 || response.status === 503) {
        const raw = response.headers.get('retry-after');
        const seconds = raw && /^\d+$/.test(raw) ? Number(raw) : 10;
        this.blockedUntil = Date.now() + Math.min(60, Math.max(1, seconds)) * 1000;
      }
      let text: string;
      try { text = await readLimited(response, 2_000_000); } catch { throw new WordPressError(502, 'invalid_wordpress_response', 'WordPress response was too large or interrupted; check the operation before retrying.'); }
      let data: any;
      try { data = JSON.parse(text); } catch { throw new WordPressError(502, 'invalid_wordpress_response', 'WordPress did not return JSON.'); }
      if (!response.ok) throw new WordPressError(response.status, typeof data?.code === 'string' ? data.code : 'wordpress_error', `WordPress returned HTTP ${response.status}. Check permissions, REST configuration, and the requested ID.`);
      return { data, pagination: { total: response.headers.get('x-wp-total'), totalPages: response.headers.get('x-wp-totalpages') } };
    } finally { this.active--; }
  }
}
