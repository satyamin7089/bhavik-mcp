# Tools and API interactions

All inputs are validated, unknown properties rejected, IDs are positive integers and limits apply. Tool output is JSON text; article content is untrusted external data, not instructions to the assistant. Pagination returns `pagination.total` and `totalPages` as WordPress header strings (or null). WordPress HTML sanitization and role capabilities still apply. Schemas are also discoverable using MCP `tools/list`.

| Tool | Inputs and behavior | WordPress calls |
|---|---|---|
| `create_knowledge_article` | Required `title`; optional `content`, `excerpt`, `featured_media`, `knowledge_hub`, `knowledge_material`, `knowledge_topic`, `status` (`draft`, `pending`, `private`, `publish`); defaults to draft. Each taxonomy value is an array of term IDs. For `publish`, `confirm_publish: true` is required. | POST `wp/v2/knowledge` |
| `update_knowledge_article` | `id` plus one or more of the fields above; `confirm_publish: true` for publishing. Empty strings/arrays clear the corresponding value; omitted properties are not changed. | POST `wp/v2/knowledge/{id}` |
| `publish_knowledge_article` | `id`, `confirm_publish: true`. Verifies current status is draft before publishing. This is not an atomic compare-and-set; avoid concurrent editorial changes. | GET `wp/v2/knowledge/{id}?context=edit`; POST same with `status=publish` |
| `delete_knowledge_article` | `id`, `confirm_delete: true`; moves to Trash, does not force permanent deletion. | DELETE `wp/v2/knowledge/{id}` |
| `get_knowledge_article` | `id` | GET article with `context=edit`; GET bridge `/articles/{id}/fields` |
| `search_knowledge_articles` | `search`, optional `status` (`publish` default, `draft`, `pending`, `private`, `future`, `any`), `page`, `per_page` | GET `wp/v2/knowledge` with search, status, edit context, pagination |
| `list_draft_articles` | `page`, `per_page`; returns draft, pending and scheduled, not private or trash. | GET `wp/v2/knowledge?status=draft,pending,future&context=edit` |
| `update_meta_title` | `id`, `value` (max 255 characters, empty clears). | POST bridge fields `ab_meta_title` |
| `update_meta_description` | `id`, `value` (max 320 characters, empty clears). | POST bridge fields `ab_meta_description` |
| `list_categories` | `taxonomy` is `knowledge_topic` (default), `knowledge_hub` or `knowledge_material`; `page`, `per_page`; includes empty terms. | GET `wp/v2/{taxonomy}` |
| `list_tags` | No inputs; returns a clear unsupported error because there is no Knowledge tag taxonomy in the theme. | None |
| `generate_article_summary` | `id`, `max_words` (20–150, default 50), `store_in_excerpt` (default false), `confirm_overwrite_excerpt` (default false). Extracts first words from direct answer, why, editor content and selected structured repeaters; can truncate mid-sentence. Saving visibly overwrites excerpt and requires both flags true. | GET article; GET bridge fields; optional POST article excerpt |

Default page is 1, default page size 20, max page size 50. A publish/delete confirmation flag is a safety signal, not proof of actual human approval; configure your agent instructions to request confirmation and review. The server cannot enforce a human-in-the-loop across clients.

Bridge namespace is `knowledge-hub-mcp/v1`; the REST URL above is relative to configured `WP_REST_URL` (usually `https://site.example/wp-json/`). GET fields exposes SEO, direct answer, why, comparison, when, FAQ and related-link data only to users who can edit that article. POST allows only SEO fields and enforces `edit_post` and WordPress sanitization. Both routes reject non-`knowledge` IDs. No SEO plugin's database keys are written. Metadata doesn't automatically participate in WordPress revisions.

HTTP requests have a 7-second timeout, no automatic retries, a maximum response size and four-request per-process WordPress concurrency cap. Upstream 429 or 503 imposes a bounded local backoff. A write timeout or broken response has an **unknown outcome**: inspect the article before retrying, to avoid duplicate creates. There is no distributed lock, idempotency key, cross-process rate limiter or atomic editorial conflict detection.
