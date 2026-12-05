import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { convert } from 'html-to-text';
import { WordPressService, WordPressError } from '../services/wordpress-api-service.js';
import { articleFields, id, page, perPage } from '../validation/schemas.js';
import { log } from '../utilities/log.js';

const result = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });
const info = (description: string, inputSchema: any, readOnlyHint = false, destructiveHint = false) => ({ description, inputSchema: z.strictObject(inputSchema), annotations: { readOnlyHint, destructiveHint, openWorldHint: true } });
const fields = (id: number) => `knowledge-hub-mcp/v1/articles/${id}/fields`;
const post = (id: number) => `wp/v2/knowledge/${id}`;
function safe(server: McpServer, name: string, config: any, handler: (args: any) => Promise<unknown>) {
  server.registerTool(name, config, async (args: any) => {
    try { const value = await handler(args); log('info', 'tool_success', { tool: name }); return result(value); }
    catch (e) {
      const err = e instanceof WordPressError ? { code: e.code, status: e.status, message: e.message } : { code: 'operation_failed', message: 'Operation failed. Check server logs and configuration.' };
      log('warn', 'tool_failure', { tool: name, code: err.code });
      return { isError: true, ...result(err) };
    }
  });
}
function extractSummary(data: any, extras: any, maxWords: number): string {
  const content = data?.content?.raw ?? data?.content?.rendered ?? '';
  const values: string[] = [extras?.abk_direct_answer, extras?.abk_why, content].filter((v): v is string => typeof v === 'string');
  for (const key of ['abk_comparison_rows', 'abk_when_rows', 'abk_faqs']) {
    if (Array.isArray(extras?.[key])) for (const row of extras[key]) if (row && typeof row === 'object') for (const value of Object.values(row)) if (typeof value === 'string') values.push(value);
  }
  const text = convert(values.join('\n\n'), { wordwrap: false, selectors: [{ selector: 'a', options: { ignoreHref: true } }, { selector: 'img', format: 'skip' }] }).replace(/\s+/g, ' ').trim();
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) throw new WordPressError(422, 'empty_article', 'No article text is available to summarize.');
  return words.slice(0, maxWords).join(' ') + (words.length > maxWords ? '…' : '');
}
export function registerTools(server: McpServer, wp: WordPressService): void {
  const confirm = z.boolean().optional().describe('Must be true to publish.');
  safe(server, 'create_knowledge_article', info('Create a Knowledge Hub article. Defaults to draft. Use existing media and the three actual taxonomy term IDs; publishing requires confirmation.', { ...articleFields, title: z.string().trim().min(1).max(255), confirm_publish: confirm }), async ({ confirm_publish, ...body }) => {
    if (body.status === 'publish' && confirm_publish !== true) throw new WordPressError(400, 'confirmation_required', 'Set confirm_publish to true to publish.');
    return wp.request('wp/v2/knowledge', { method: 'POST', body: { ...body, status: body.status ?? 'draft' } });
  });
  safe(server, 'update_knowledge_article', info('Update only supplied article properties. Taxonomy arrays replace existing terms. Publishing requires confirmation.', { id, ...articleFields, confirm_publish: confirm }), async ({ id: postId, confirm_publish, ...body }) => {
    if (Object.keys(body).length === 0) throw new WordPressError(400, 'empty_update', 'Provide at least one field.');
    if (body.status === 'publish' && confirm_publish !== true) throw new WordPressError(400, 'confirmation_required', 'Set confirm_publish to true to publish.');
    return wp.request(post(postId), { method: 'POST', body });
  });
  safe(server, 'publish_knowledge_article', info('Publish an existing draft article after explicit user confirmation.', { id, confirm_publish: z.literal(true) }), async ({ id: postId }) => {
    const current: any = await wp.request(post(postId), { query: { context: 'edit' } });
    if (current.data.status !== 'draft') throw new WordPressError(409, 'not_draft', 'Article is not a draft; no publication was performed.');
    return wp.request(post(postId), { method: 'POST', body: { status: 'publish' } });
  });
  safe(server, 'delete_knowledge_article', info('Move an article to WordPress Trash, not permanent deletion. Requires explicit confirmation.', { id, confirm_delete: z.literal(true) }, false, true), async ({ id: postId }) => wp.request(post(postId), { method: 'DELETE' }));
  safe(server, 'get_knowledge_article', info('Retrieve an article with editable fields and theme SEO/structured summary-source fields.', { id }, true), async ({ id: postId }) => {
    const article = await wp.request(post(postId), { query: { context: 'edit' } });
    const custom = await wp.request(fields(postId));
    return { article, custom };
  });
  safe(server, 'search_knowledge_articles', info('Search article title and editor content using WordPress search; not all theme custom fields are indexed. Pagination is explicit.', { search: z.string().trim().min(1).max(200), page, per_page: perPage, status: z.enum(['publish', 'draft', 'pending', 'private', 'future', 'any']).default('publish') }, true), async (a) => wp.request('wp/v2/knowledge', { query: { ...a, context: 'edit' } }));
  safe(server, 'list_draft_articles', info('List draft, pending and scheduled Knowledge Hub articles, paginated; excludes private and trash.', { page, per_page: perPage }, true), async (a) => wp.request('wp/v2/knowledge', { query: { ...a, status: 'draft,pending,future', context: 'edit' } }));
  for (const [name, key, limit] of [['update_meta_title', 'ab_meta_title', 255], ['update_meta_description', 'ab_meta_description', 320]] as const) {
    safe(server, name, info(`Update the theme's ${key} field through the standalone REST bridge.`, { id, value: z.string().max(limit) }), async ({ id: postId, value }) => wp.request(fields(postId), { method: 'POST', body: { [key]: value } }));
  }
  safe(server, 'list_categories', info('List the actual Knowledge Hub taxonomy terms. Topic is the archive category/topic filter; hub and material are also available.', { taxonomy: z.enum(['knowledge_topic', 'knowledge_hub', 'knowledge_material']).default('knowledge_topic'), page, per_page: perPage }, true), async ({ taxonomy, ...params }) => wp.request(`wp/v2/${taxonomy}`, { query: { ...params, hide_empty: 'false' } }));
  safe(server, 'list_tags', info('The supplied theme does not register a Knowledge Hub tag taxonomy. Reports this limitation rather than returning unrelated post tags.', {}, true), async () => { throw new WordPressError(501, 'no_knowledge_tags', 'No Knowledge Hub tag taxonomy is registered in the supplied theme. Use list_categories for topics, hubs or materials.'); });
  safe(server, 'generate_article_summary', info('Create a deterministic extractive summary from editor and selected structured fields; not an AI-generated abstract. Optionally overwrite the visible WordPress excerpt only with explicit confirmation.', { id, max_words: z.number().int().min(20).max(150).default(50), store_in_excerpt: z.boolean().default(false), confirm_overwrite_excerpt: z.boolean().default(false) }), async ({ id: postId, max_words, store_in_excerpt, confirm_overwrite_excerpt }) => {
    if (store_in_excerpt && !confirm_overwrite_excerpt) throw new WordPressError(400, 'confirmation_required', 'Set confirm_overwrite_excerpt to true to replace the visible excerpt.');
    const article: any = await wp.request(post(postId), { query: { context: 'edit' } });
    const custom: any = await wp.request(fields(postId));
    const summary = extractSummary(article.data, custom.data, max_words);
    if (store_in_excerpt) await wp.request(post(postId), { method: 'POST', body: { excerpt: summary } });
    return { summary, method: 'extractive', stored_in: store_in_excerpt ? 'excerpt' : null };
  });
}
