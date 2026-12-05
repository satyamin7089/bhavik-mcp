import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/server/app.js';
import { WordPressService } from '../src/services/wordpress-api-service.js';
import { introspect } from '../src/services/oauth-introspection.js';
import { loadConfig } from '../src/configuration/config.js';
const cfg = loadConfig({ WP_REST_URL:'https://wp.test/wp-json/', WP_USERNAME:'editor', WP_APPLICATION_PASSWORD:'secret', MCP_RESOURCE_URL:'https://mcp.test/mcp', OAUTH_ISSUER:'https://identity.test', OAUTH_INTROSPECTION_URL:'https://identity.test/introspect', OAUTH_INTROSPECTION_CLIENT_ID:'client', OAUTH_INTROSPECTION_CLIENT_SECRET:'secret', OAUTH_AUDIENCE:'https://mcp.test/mcp', OAUTH_REQUIRED_SCOPE:'knowledge.manage' });
const claims = { active:true, iss:cfg.OAUTH_ISSUER, aud:cfg.OAUTH_AUDIENCE, scope:cfg.OAUTH_REQUIRED_SCOPE, exp:Date.now()/1000+120 };
const postRpc = (app: any, body: any) => request(app).post('/mcp').set('Authorization', 'Bearer valid').set('Accept', 'application/json, text/event-stream').send(body);
test('OAuth introspection requires active token, issuer, audience, expiry and scope', async () => {
  const mock = (c: any) => (async () => new Response(JSON.stringify(c), { status:200 })) as typeof fetch;
  assert.equal(await introspect('token', cfg, mock(claims)), true);
  for (const bad of [{active:false}, {iss:'https://other.test'}, {aud:'wrong'}, {scope:'read'}, {exp:1}]) assert.equal(await introspect('token', cfg, mock({...claims, ...bad})), false);
  assert.equal(await introspect('token', cfg, (async () => { throw new Error(); }) as typeof fetch), false);
});
test('authentication, origin protection, metadata and MCP discovery', async () => {
  const app = createApp(cfg, {verify:async token => token === 'valid'});
  assert.equal((await request(app).post('/mcp').send({})).status, 401);
  assert.equal((await request(app).post('/mcp').set('Authorization','Bearer valid').set('Origin','https://evil.test').send({})).status, 403);
  assert.equal((await request(app).get('/.well-known/oauth-protected-resource/mcp')).body.resource, cfg.MCP_RESOURCE_URL);
  const response = await postRpc(app, {jsonrpc:'2.0',id:1,method:'tools/list'});
  assert.equal(response.status, 200);
  const names = response.body.result.tools.map((t: any) => t.name);
  for (const n of ['create_knowledge_article','update_knowledge_article','publish_knowledge_article','delete_knowledge_article','get_knowledge_article','search_knowledge_articles','list_draft_articles','update_meta_title','update_meta_description','list_categories','list_tags','generate_article_summary']) assert.ok(names.includes(n), n);
});
test('article calls send only expected routes and require confirmation for writes', async () => {
  const calls: {url:string, init:RequestInit}[] = [];
  const fake = (async (url: any, init: any) => {
    calls.push({url:String(url),init});
    if (String(url).endsWith('/fields')) return Response.json({abk_direct_answer:'A direct answer.',abk_why:'More details.'});
    return Response.json({id:7,status:'draft',content:{raw:'<p>Article body text.</p>'}});
  }) as typeof fetch;
  const wp = new WordPressService(cfg, fake);
  const app = createApp(cfg,{wp, verify:async () => true});
  let r = await postRpc(app,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'create_knowledge_article',arguments:{title:'A',status:'publish'}}});
  assert.equal(r.body.result.isError, true); assert.equal(calls.length,0);
  r = await postRpc(app,{jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'create_knowledge_article',arguments:{title:'A',knowledge_material:[5]}}});
  assert.equal(r.body.result.isError,undefined); assert.equal(calls[0]?.url,'https://wp.test/wp-json/wp/v2/knowledge');
  assert.deepEqual(JSON.parse(String(calls[0]?.init.body)),{title:'A',knowledge_material:[5],status:'draft'});
  r = await postRpc(app,{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'generate_article_summary',arguments:{id:7,store_in_excerpt:true}}});
  assert.equal(r.body.result.isError,true); assert.equal(calls.length,1);
  r = await postRpc(app,{jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'generate_article_summary',arguments:{id:7}}});
  assert.match(r.body.result.content[0].text,/A direct answer/); assert.equal(calls.length,3);
  r = await postRpc(app,{jsonrpc:'2.0',id:5,method:'tools/call',params:{name:'update_meta_title',arguments:{id:7,value:'SEO'}}});
  assert.equal(JSON.parse(String(calls.at(-1)?.init.body)).ab_meta_title,'SEO');
  r = await postRpc(app,{jsonrpc:'2.0',id:6,method:'tools/call',params:{name:'list_tags',arguments:{}}});
  assert.equal(r.body.result.isError,true);
});
test('WordPress rate limiting triggers backoff and does not retry writes', async () => {
  let calls = 0;
  const wp = new WordPressService(cfg, (async () => {calls++; return Response.json({code:'limited'}, {status:429, headers:{'retry-after':'30'}})}) as typeof fetch);
  await assert.rejects(wp.request('wp/v2/knowledge',{method:'POST',body:{title:'A'}}));
  await assert.rejects(wp.request('wp/v2/knowledge')); assert.equal(calls,1);
});
test('writes are scoped to knowledge endpoints, drafts and trash', async () => {
  const calls: {url:string, init:RequestInit}[] = [];
  let status = 'draft';
  const wp = new WordPressService(cfg,(async (url: any, init: any) => { calls.push({url:String(url),init}); return Response.json({id:4,status}); }) as typeof fetch);
  const app = createApp(cfg,{wp,verify:async () => true});
  const call = (name: string, args: any) => postRpc(app,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}});
  let response = await call('publish_knowledge_article',{id:4,confirm_publish:true});
  assert.equal(response.body.result.isError,undefined); assert.equal(calls.length,2);
  assert.deepEqual(JSON.parse(String(calls[1]?.init.body)),{status:'publish'});
  status='publish'; response = await call('publish_knowledge_article',{id:4,confirm_publish:true});
  assert.equal(response.body.result.isError,true); assert.equal(calls.length,3);
  response = await call('delete_knowledge_article',{id:4,confirm_delete:true});
  assert.equal(calls.at(-1)?.init.method,'DELETE'); assert.equal(calls.at(-1)?.url,'https://wp.test/wp-json/wp/v2/knowledge/4');
  response = await call('create_knowledge_article',{title:'A',tags:[42]});
  assert.equal(response.body.result.isError,true); assert.equal(calls.length,4);
});

test('official MCP client initializes and discovers tools over Streamable HTTP', async () => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const app = createApp(cfg, {verify: async token => token === 'valid'});
  const listener = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => listener.once('listening', resolve));
  const address = listener.address();
  assert.ok(address && typeof address !== 'string');
  const client = new Client({name:'test-client',version:'1.0.0'});
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${address.port}/mcp`), {requestInit: {headers: {authorization:'Bearer valid'}}});
  try { await client.connect(transport); const tools = await client.listTools(); assert.equal(tools.tools.length,12); }
  finally { await client.close(); await new Promise<void>((resolve, reject) => listener.close(err => err ? reject(err) : resolve())); }
});
