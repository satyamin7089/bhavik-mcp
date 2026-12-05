# Discovered theme model

Analysis is based on the supplied `bhavik-abir-main` theme, particularly `functions.php`, `archive-knowledge.php`, `single-knowledge.php`, taxonomy templates and `assets/js/knowledge-admin.js`. No separate Knowledge Hub plugin was supplied; the user confirmed the hub is implemented in the theme. Live-site overrides and active SEO plugins have not been inspected.

## Content and taxonomies

`ab_register_content_types()` registers post type `knowledge`, `show_in_rest => true`, archive and rewrite slug `knowledge`, supports `title`, `editor`, `excerpt`, `thumbnail`, `revisions`. No REST base override is supplied, so WordPress defaults to `/wp/v2/knowledge`. `ab_theme_setup` enables post thumbnails. Featured images are standard attachment IDs (`featured_media`); the theme shows them in archive cards and article hero, including caption on the single view. The server assigns existing media IDs only; it does not upload images.

Three public REST-enabled **hierarchical** taxonomies are attached: `knowledge_hub` (hub), `knowledge_material` (material/product type) and `knowledge_topic` (topic/format, labeled Category / topic in archive UI). They default to REST bases of the same names. None is a conventional tag taxonomy. `list_categories` supports all three (defaults to topic); `list_tags` returns an explicit unsupported error rather than unrelated `post_tag` terms. Create/update use term IDs under their real names. Arrays replace previous term assignments.

## Metadata and editorial behavior

The Knowledge metabox saves (in `ab_save_knowledge_meta`):

- `ab_knowledge_url`: custom slug mirrored into `post_name` on editor save. This sync is tied to a nonce-protected admin form, not generic REST updates; this MCP server deliberately does not expose that field.
- `ab_meta_title`, `ab_meta_description`: theme SEO fields. Theme filters them into Yoast, Rank Math, AIOSEO or its own output. The article hero's fallback list separately checks `_yoast_wpseo_metadesc`, `rank_math_description`, `_aioseo_description` and `abk_meta_description`, **not** `ab_meta_description`; changing theme SEO description does not necessarily change the hero deck.
- Rich text `abk_direct_answer`, `abk_why`; repeaters `abk_comparison_rows` (`material`, `best_for`, `consideration`), `abk_when_rows` (`material`, `detail`), `abk_faqs` (`question`, `answer`), `abk_related_links` (`label`, `url`). Repeaters are arrays stored as post meta; `ab_decode_rows` sanitizes admin submissions.
- `abk_heading_direct`, `abk_heading_comparison`, `abk_heading_why`, `abk_heading_when`, `abk_heading_faqs`, `abk_heading_related`; `abk_comparison_header_material`, `abk_comparison_header_best_for`, `abk_comparison_header_consideration`; `abk_cta_kicker`, `abk_cta_title`, `abk_cta_text`, `abk_cta_label`, `abk_cta_url`.
- Optional rich notes `abk_note_direct`, `abk_note_comparison`, `abk_note_why`, `abk_note_article_content`, `abk_note_when`, `abk_note_faqs`, `abk_note_related`, `abk_note_cta`, plus each corresponding `_heading` key.

The theme uses admin-form nonces and `$_POST` to save these fields and does not register them for REST. The standalone plugin exposes only SEO writes and selected structured fields for read/summarization, with `edit_post` capability checks and WordPress sanitizers. It does not invoke the nonce-bound admin save hook or rewrite unrelated metadata. Standard REST editing of `content` affects the block editor content, which the theme places between “Why” and “When”; it does not replace all structured sections. Full structured-section editing is not implemented.

The archive searches/filter taxonomies, displays excerpts and falls back to a direct answer; the single view has its own excerpt/SEO/direct-answer fallback. No dedicated summary field was found. The MCP summary is extractive and optionally stored in the standard excerpt only with explicit confirmation. WordPress REST search normally searches core post content/title, not every structured meta field. Theme activation also seeds selected terms and draft HDPE starters; it enforces 12 results on front-end archive queries. MCP REST pagination is independent of that front-end limit.
