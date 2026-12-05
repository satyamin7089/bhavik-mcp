# Knowledge Hub MCP

TypeScript MCP server and standalone WordPress REST bridge for the **theme checked into this repository**. It manages the `knowledge` post type only; it does not change the theme or access the forms/Zoho plugin. The MCP endpoint uses stateless Streamable HTTP; WordPress is accessed only through its REST API using an Application Password over HTTPS.

## Important deployment prerequisites

- A WordPress site running the supplied theme, pretty REST URLs (`/wp-json/`), HTTPS, and the bridge plugin in `wordpress/knowledge-hub-rest/`.
- Node.js 22+, and an HTTPS reverse proxy.
- **A separate OAuth 2.0 authorization server**, not supplied here. It must support authorization code + PKCE for Copilot and an RFC 7662 introspection endpoint that returns `active`, exact `iss`, `aud`, `exp`, and space-separated `scope`. This server does not implement JWT authentication, an authorization server, or Entra JWT validation. Many providers, including common Entra configurations, do not provide that introspection contract; do not assume Entra SSO will work without a compatible provider or separately designed adapter. No insecure anonymous fallback exists.
- A Microsoft 365 tenant with Copilot, permission to install a declarative agent, and the appropriate admin approval. A successful real integration depends on your identity provider and tenant; neither was available for verification here.

All authorized MCP callers share one WordPress service account and its permissions; there is **no per-user WordPress authorization**. Restrict issuance of the management scope to approved editors. The theme uses WordPress's default post capabilities, so its service account might be able to edit non-Knowledge posts directly through WordPress even though this MCP server only calls Knowledge routes. Consider a custom least-privilege role and test it on staging.

## Contents

- [Data model and theme analysis](docs/data-model.md)
- [MCP tools and WordPress API interactions](docs/api-and-tools.md)
- [Hostinger VPS deployment and Microsoft 365 connection](docs/deployment.md)
- [All configuration variables](.env.example)
- [WordPress bridge](wordpress/knowledge-hub-rest/knowledge-hub-rest.php)

## Install and test

```sh
npm ci
npm run check
cp .env.example .env
chmod 600 .env
# Edit .env privately with the settings in docs/deployment.md.
npm start
```

Use Node.js 22 or later. `npm run check` runs TypeScript compilation and mocked Node tests; it is not a substitute for testing the PHP plugin against a staging WordPress instance and a real identity provider. The server fails closed if configuration is missing. It binds to loopback by default; production traffic must come through a TLS reverse proxy. Do not put credentials in a manifest, source control, shell history, or logs.

The summary tool is deterministic/extractive, not an AI writer. It returns a preview by default; saving requires explicit `store_in_excerpt` and `confirm_overwrite_excerpt` flags. Excerpts appear on the public site. Human review is recommended before any publication or deletion.
