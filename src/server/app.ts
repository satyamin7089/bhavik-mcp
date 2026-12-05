import express from 'express';
import rateLimit from 'express-rate-limit';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Config } from '../configuration/config.js';
import { WordPressService } from '../services/wordpress-api-service.js';
import { introspect } from '../services/oauth-introspection.js';
import { registerTools } from '../tools/register.js';
import { log } from '../utilities/log.js';

export function createApp(cfg: Config, deps: { wp?: WordPressService, verify?: (token: string) => Promise<boolean> } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Exactly one local reverse proxy; deploy with a network boundary that prevents bypass.
  app.set('trust proxy', 'loopback');
  const wp = deps.wp ?? new WordPressService(cfg);
  const verify = deps.verify ?? ((token: string) => introspect(token, cfg));
  const resource = cfg.MCP_RESOURCE_URL;
  const metadata = new URL('/.well-known/oauth-protected-resource' + new URL(resource).pathname, resource).toString();
  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  app.get('/.well-known/oauth-protected-resource/mcp', (_req, res) => res.json({ resource, authorization_servers: [cfg.OAUTH_ISSUER], scopes_supported: [cfg.OAUTH_REQUIRED_SCOPE], bearer_methods_supported: ['header'] }));
  app.use('/mcp', rateLimit({ windowMs: 60000, limit: cfg.RATE_LIMIT_PER_MINUTE, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'rate_limited' } }));
  app.use('/mcp', async (req, res, next) => {
    // No browser CORS access; clients communicate server-to-server.
    if (req.get('origin')) { res.status(403).json({ error: 'origin_not_allowed' }); return; }
    const header = req.get('authorization') ?? '';
    const match = /^Bearer ([\x21-\x7e]{1,4096})$/i.exec(header);
    if (!match || !(await verify(match[1]!))) {
      res.set('WWW-Authenticate', `Bearer resource_metadata="${metadata}"`);
      res.status(401).json({ error: 'invalid_token' }); return;
    }
    next();
  });
  app.post('/mcp', express.json({ limit: '256kb', strict: true }), async (req, res) => {
    const server = new McpServer({ name: 'knowledge-hub-mcp', version: '1.0.0' });
    registerTools(server, wp);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { void transport.close(); void server.close(); });
    try { await server.connect(transport); await transport.handleRequest(req, res, req.body); }
    catch { log('error', 'mcp_request_failed'); if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null }); }
  });
  app.all('/mcp', (_req, res) => { res.set('Allow', 'POST'); res.status(405).json({ error: 'method_not_allowed' }); });
  // Never log raw exceptions, request bodies, credentials or authorization headers.
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    log('warn', 'http_request_rejected', { status: Number(err.status) || 500 });
    res.status(err.status === 413 ? 413 : 400).json({ error: 'invalid_request' });
  });
  return app;
}
