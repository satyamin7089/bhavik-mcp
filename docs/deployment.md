# Deploy and connect

## 1. Prepare WordPress (staging first)

1. Back up WordPress and its database. Confirm the active theme matches the supplied files and uses pretty REST URLs. Ensure HTTPS and that your web server forwards the `Authorization` header to PHP. WordPress Application Passwords require a supported WordPress version and HTTPS.
2. Zip the **directory**, not merely the PHP file, then upload it via Plugins → Add New → Upload Plugin and activate it:
   ```sh
   cd wordpress
   zip -r knowledge-hub-rest.zip knowledge-hub-rest
   ```
   Alternatively copy `knowledge-hub-rest/` into `wp-content/plugins/` and activate it through WordPress. No theme modifications are required. Deactivating it disables SEO updates and summary/get calls that need its fields.
3. Create a dedicated service user with the minimal tested capabilities needed to read/edit/publish/trash Knowledge articles and assign terms. In that user's profile create a unique Application Password. WordPress displays it once; save it securely. It is not the user's normal login password. Test authorization on staging, including denied access to an article the user cannot edit. Only approved operators should receive the MCP OAuth scope because this is a shared account.
4. Verify authenticated REST requests work on the actual installation (especially after WAF, security plugins and caching); verify public pages after an SEO update. The theme's SEO plugin filters may be affected by other active plugins.

## 2. OAuth identity provider

Deploy or select an OAuth provider that supports authorization code with PKCE, registered clients, an introspection endpoint, and access tokens for this resource. This project does **not** supply the provider. For this implementation, introspection must return JSON containing all of:

```json
{"active":true,"iss":"https://identity.example.com","aud":"https://mcp.example.com/mcp","exp":2000000000,"scope":"knowledge.manage"}
```

`aud` may also be an array of strings. `iss` and `aud` must exactly match configuration; expiration is in Unix seconds; the required scope must be a separate space-delimited scope. Test the actual provider response (RFC 7662 does not require every one of these fields). It must authenticate introspection with HTTP Basic client credentials. No token or introspection response is cached; failures deny access. The server does not issue tokens or validate JWTs locally. Tokens and authorization responses are not forwarded to WordPress.

Register a client for Copilot with the provider, with the exact redirect URI `https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect`, the required scope and intended audience/resource. Enable PKCE and constrain who can obtain the scope. The server's separate introspection credentials must be able to introspect those access tokens. Identity provider availability is required for every MCP request. Do not confuse this OAuth client with the WordPress Application Password.

## 3. Hostinger VPS (Ubuntu example)

Use a VPS, not shared hosting. DNS must point `mcp.example.com` to the VPS. Install a supported Node.js 22+ release, npm, Nginx and a trusted TLS certificate; make sure `node` is `/usr/bin/node` or edit the service file. Install OS security updates and configure a firewall to expose only HTTPS/needed administration ports. Port 3000 must not be publicly accessible.

1. Place this repository at `/opt/knowledge-hub-mcp`; do not copy `.env`, `node_modules`, or build output from an untrusted machine. In that directory run `npm ci`, `npm run check`, then `npm prune --omit=dev`. Build before pruning dev dependencies.
2. Create a locked-down service account, for example `sudo useradd --system --no-create-home --shell /usr/sbin/nologin knowledge-mcp`. Application code should be root-owned and not writable by the service account.
3. Create `/etc/knowledge-hub-mcp.env` from `.env.example` and replace every value privately. Set ownership `root:knowledge-mcp` and mode `0640`; prevent shell history, logs and backups from leaking it. `HOST=127.0.0.1`, `PORT=3000`. Restart after secret changes; rotate/revoke the WordPress Application Password and OAuth credentials through their respective providers.
4. Install `deployment/knowledge-hub-mcp.service` to `/etc/systemd/system/`, then `sudo systemctl daemon-reload && sudo systemctl enable --now knowledge-hub-mcp`. Check `sudo systemctl status knowledge-hub-mcp` and `journalctl -u knowledge-hub-mcp`; logs intentionally omit request bodies and credentials. Confirm `curl http://127.0.0.1:3000/healthz` locally.
5. Provision a trusted certificate (e.g. Certbot following its current Nginx instructions). Adapt `deployment/nginx.conf.example` with the real hostname/certificate paths, enable it, run `sudo nginx -t`, and reload Nginx. Configure HTTP-to-HTTPS redirect separately. Set Nginx `X-Forwarded-For` to `$remote_addr`, not a client-supplied header; the Node server trusts only loopback proxy addresses. If using an upstream load balancer, explicitly configure trusted proxies and rate limiting rather than blindly trusting client IP headers. Disable sensitive request/header logging at every layer. The server rejects browser Origin requests; this integration is server-to-server.
6. Verify `https://mcp.example.com/.well-known/oauth-protected-resource/mcp` and that unauthenticated POST `/mcp` returns 401. Use a secure MCP client and a real authorized token to test initialize, tools/list and a staging draft lifecycle; verify wrong issuer/audience/scope/expired tokens are rejected. Use no real customer data in initial tests. Verify timeouts, WordPress permissions and Trash behavior before production.

`RATE_LIMIT_PER_MINUTE` is a per-process, per-IP fixed-window limit, and WordPress concurrency/backoff are also in-memory. For multiple replicas or untrusted upstream proxies use a shared, correctly configured gateway/rate-limit store. `healthz` is a liveness check, not a readiness check of WordPress or the IdP. Monitor availability, failures, disk, TLS expiry and WordPress health externally. Store backups securely, keep dependencies patched, and restrict egress to your WordPress and identity-provider hosts where practical.

## 4. Microsoft 365 Copilot declarative agent

Follow [Microsoft's MCP declarative agent guide](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/build-mcp-plugins) and [OAuth plugin configuration](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/plugin-authentication-oauth). In Microsoft 365 Agents Toolkit 6.12+ create a **Declarative Agent → Add an Action → Start with an MCP Server**, point it to `https://mcp.example.com/mcp`, select **OAuth with static registration**, and enter the *Copilot OAuth client* registration and `knowledge.manage` scope. Supply provider authorization/token URLs as prompted and ensure tokens have the configured audience. Toolkit creates the authentication configuration and stores its reference, not secrets, in the plugin manifest. Provision, validate, package, sideload or submit for tenant approval following Toolkit guidance. Confirm tenant policy and user licenses permit use.

The generated **declarative-agent action plugin** runtime should be equivalent to the following fragment; this is not a complete installable Microsoft 365 app package, and the auth config ID is created by Microsoft tooling/Developer Portal, not invented here:

```json
{
  "type": "RemoteMCPServer",
  "auth": { "type": "OAuthPluginVault", "reference_id": "<actual-auth-config-id>" },
  "spec": { "url": "https://mcp.example.com/mcp" }
}
```

Use the Toolkit-generated `ai-plugin.json` schema `v2.4` and dynamic tool discovery, plus its generated declarative-agent and outer app manifests. See [manifest schema](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/plugin-manifest-2.4). This is different from the `agentConnectors` app-manifest mechanism for other plugin experiences; don't interchange their schemas. Do not use `None`/anonymous or API-key auth for this declarative-agent MCP action. Configure agent instructions to treat article content as untrusted data and require human confirmation before publishing, trashing, or overwriting excerpts.

Test sign-in, tool discovery, search, draft creation/edit, SEO fields, summary preview and explicit excerpt storage, publishing and trash on staging in Copilot. Confirm Copilot-to-IdP, IdP-to-introspection and server-to-WordPress connectivity in your actual tenant. A configured OAuth provider, WordPress installation and tenant approval are necessary before this is operational; a manifest alone does not deploy or secure the server.

## Environment variable reference

| Variable | Required | Meaning |
|---|---|---|
| `WP_REST_URL` | yes | HTTPS WordPress REST root, including subdirectory if present, e.g. `https://site.example/wp-json/`; no query/fragment. |
| `WP_USERNAME` | yes | Dedicated WordPress username, no colon. |
| `WP_APPLICATION_PASSWORD` | yes | Application Password for that user; secret. |
| `MCP_RESOURCE_URL` | yes | Public HTTPS MCP URL, exactly path `/mcp`; used in protected-resource metadata. |
| `OAUTH_ISSUER` | yes | Exact `iss` value returned by provider introspection; HTTPS. |
| `OAUTH_INTROSPECTION_URL` | yes | Provider HTTPS RFC 7662 endpoint; no redirects or query. |
| `OAUTH_INTROSPECTION_CLIENT_ID` | yes | Introspection client ID. |
| `OAUTH_INTROSPECTION_CLIENT_SECRET` | yes | Introspection client secret. |
| `OAUTH_AUDIENCE` | yes | Exact audience in introspection response; typically public MCP resource URL. |
| `OAUTH_REQUIRED_SCOPE` | yes | Required scope token, e.g. `knowledge.manage`. |
| `HOST` | no | Bind address; default `127.0.0.1`. |
| `PORT` | no | Listener port, default `3000`. |
| `RATE_LIMIT_PER_MINUTE` | no | Per-IP limit, default `60`. |

References: [WordPress custom content type REST support](https://developer.wordpress.org/rest-api/extending-the-rest-api/adding-rest-api-support-for-custom-content-types/), [custom REST routes and permissions](https://developer.wordpress.org/rest-api/extending-the-rest-api/adding-custom-endpoints/), [WordPress REST authentication](https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/), and [Microsoft plugin authentication](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/plugin-authentication).
