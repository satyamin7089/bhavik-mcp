import 'dotenv/config';
import { z } from 'zod';

const httpsUrl = z.string().url().refine(v => { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash; }, 'Must be an HTTPS URL without credentials, query or fragment');
const schema = z.object({
  WP_REST_URL: httpsUrl, WP_USERNAME: z.string().min(1).refine(v => !v.includes(':'), 'Username cannot contain a colon'), WP_APPLICATION_PASSWORD: z.string().min(1),
  MCP_RESOURCE_URL: httpsUrl.refine(v => new URL(v).pathname === '/mcp', 'Must use the /mcp path'),
  OAUTH_ISSUER: httpsUrl, OAUTH_INTROSPECTION_URL: httpsUrl, OAUTH_INTROSPECTION_CLIENT_ID: z.string().min(1), OAUTH_INTROSPECTION_CLIENT_SECRET: z.string().min(1),
  OAUTH_AUDIENCE: z.string().min(1), OAUTH_REQUIRED_SCOPE: z.string().min(1).refine(v => !/\s/.test(v), 'Scope must be a single token'),
  HOST: z.string().default('127.0.0.1'), PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(1000).default(60)
});
export type Config = z.infer<typeof schema>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config { return schema.parse(env); }
