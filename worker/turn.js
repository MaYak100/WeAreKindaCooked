/**
 * The game's only server code, a Cloudflare Worker:
 *   POST /       short-lived TURN credentials for players behind strict NATs
 *   POST /stats  balance statistics: one fight record or connection failure, stored as is in D1 (migrations/)
 * Secrets (never commit them):  npx wrangler secret put TURN_KEY_ID   /   npx wrangler secret put TURN_KEY_API_TOKEN
 * ALLOWED_ORIGIN in wrangler.toml limits which pages may call it. Scripts can fake an Origin: the limits below are what holds.
 */
const MAX_BODY = 64 * 1024;
const KINDS = ['fight', 'netfail'];

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') ?? '';
    const allowed = (env.ALLOWED_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
    if (!allowed.includes(origin)) return new Response('Origin not allowed', { status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return new Response('POST only', { status: 405, headers: cors });
    const path = new URL(req.url).pathname;
    if (path === '/stats') return stats(req, env, cors);
    if (path !== '/' && path !== '/turn') return new Response('Not found', { status: 404, headers: cors });

    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 6 * 3600 }),
    });
    // 401/403: wrong TURN_KEY_API_TOKEN, 404: wrong TURN_KEY_ID. The status says nothing secret.
    if (!r.ok) {
      console.warn('TURN service error', r.status, (await r.text()).slice(0, 200));
      return new Response(`TURN service error ${r.status}`, { status: 502, headers: cors });
    }
    return new Response(await r.text(), { headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};

async function stats(req, env, cors) {
  const no = (status, text) => new Response(text, { status, headers: cors });
  if (!env.DB) return no(503, 'No database');
  if (env.STATS_LIMIT) {
    const { success } = await env.STATS_LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'unknown' });
    if (!success) return no(429, 'Too many records');
  }
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX_BODY) return no(413, 'Too large');
  const text = await req.text();
  if (text.length > MAX_BODY) return no(413, 'Too large');
  let body;
  try { body = JSON.parse(text); } catch { return no(400, 'Not JSON'); }
  if (!body || typeof body !== 'object' || body.v !== 1 || !KINDS.includes(body.kind)) return no(400, 'Unknown record');
  const short = (v) => (typeof v === 'string' ? v.slice(0, 40) : null);
  if (body.kind === 'fight' && !(Array.isArray(body.casts) && Array.isArray(body.dmg) && Array.isArray(body.hp))) return no(400, 'Broken fight');
  // Stored as sent: no IP, no names (the game sends player slots, not nicknames).
  await env.DB.prepare('INSERT INTO records (kind, build, mode, body) VALUES (?, ?, ?, ?)')
    .bind(body.kind, short(body.build), short(body.mode), text).run();
  return no(204, null);
}
