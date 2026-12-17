/**
 * Optional Cloudflare Worker: mints short-lived TURN credentials for players behind strict NATs.
 * Secrets (never commit them):  npx wrangler secret put TURN_KEY_ID   /   npx wrangler secret put TURN_KEY_API_TOKEN
 * ALLOWED_ORIGIN in wrangler.toml limits who may ask for credentials.
 */
export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') ?? '';
    const allowed = (env.ALLOWED_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
    if (!allowed.includes(origin)) return new Response('Origin not allowed', { status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return new Response('POST only', { status: 405, headers: cors });

    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 6 * 3600 }),
    });
    if (!r.ok) return new Response('TURN service error', { status: 502, headers: cors });
    return new Response(await r.text(), { headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};
