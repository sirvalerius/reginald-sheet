// Telegram webhook for @SirGoodpenny_bot, run as a Cloudflare Worker.
// It answers /levelup (and /start) with a button that opens the sheet mini app.
// The reply goes back inside the webhook response, so the worker never needs the bot token.
// It also keeps the sheet's off-Telegram backups (see backup() below).
// The level itself lives in the sheet's saved state: the button opens the sheet on its level-up prompt.
const SHEET = 'https://sirvalerius.github.io/reginald-sheet/';

const REPLIES = {
  '/levelup': { text: 'Pronto a salire di livello?', button: 'Level up', url: SHEET + '?tgWebAppStartParam=levelup' },
  '/start': { text: 'Scheda di Sir Reginald Goodpenny. Usa /levelup per passare al livello successivo.', button: 'Apri la scheda', url: SHEET },
};

// "/levelup", "/levelup@SirGoodpenny_bot", "/levelup adesso" -> "/levelup"
export const command = text => (text || '').trim().split(/\s+/)[0].split('@')[0].toLowerCase();

export function reply(update) {
  const msg = update && update.message;
  const r = msg && REPLIES[command(msg.text)];
  if (!r) return null;
  // web_app buttons only work in private chats; elsewhere fall back to a plain link
  const button = msg.chat.type === 'private' ? { text: r.button, web_app: { url: r.url } } : { text: r.button, url: 'https://t.me/SirGoodpenny_bot/sheet' + (r.url.includes('levelup') ? '?startapp=levelup' : '') };
  return { method: 'sendMessage', chat_id: msg.chat.id, text: r.text, reply_markup: { inline_keyboard: [[button]] } };
}

// ---- backups in KV, outside the Telegram account. One owner: the only accepted code is the one whose SHA-256 is CODE_HASH.
// PUT /backup saves a state, GET /backup lists the versions, GET /backup/<id> returns one. Nothing is ever deleted or overwritten.
// Ids count down in time, so KV's alphabetical listing gives the newest first.
// ponytail: only the newest 1000 versions are listed; follow the KV cursor if older ones are ever needed
const CORS = { 'access-control-allow-origin': 'https://sirvalerius.github.io', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,PUT', 'access-control-max-age': '86400' };
const json = (x, status = 200) => Response.json(x, { status, headers: { ...CORS, 'cache-control': 'no-store' } });
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

export async function backup(request, env, path) {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const code = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!env.CODE_HASH || await sha(code) !== env.CODE_HASH) return json({ error: 'code' }, 401);
  if (request.method === 'PUT') {
    const text = await request.text();
    let s = null;
    try { s = JSON.parse(text); } catch {}
    if (text.length > 200000 || !s || !(s.t > 0) || !s.d || typeof s.d !== 'object') return json({ error: 'state' }, 400);
    const id = String(1e13 - Date.now()).padStart(13, '0');
    await env.BACKUPS.put('b' + id, text, { metadata: { t: s.t, lvl: s.d.lvl, notes: String(s.d.notes || '').length } });
    return json({ id });
  }
  if (request.method !== 'GET') return json({ error: 'method' }, 405);
  if (path) {
    const text = /^\d{13}$/.test(path) ? await env.BACKUPS.get('b' + path) : null;
    return text ? json(JSON.parse(text)) : json({ error: 'not found' }, 404);
  }
  const { keys } = await env.BACKUPS.list({ prefix: 'b' });
  const days = new Set(); // the newest 20, then the last one of each earlier day
  return json(keys.map(k => ({ id: k.name.slice(1), ...k.metadata })).filter((v, i) => { const d = new Date(v.t).toDateString(), first = !days.has(d); days.add(d); return i < 20 || first; }));
}

export default {
  async fetch(request, env) {
    const m = new URL(request.url).pathname.match(/^\/backup(?:\/(.*))?$/);
    if (m) return backup(request, env, m[1]);
    if (request.method !== 'POST') return new Response('ok');
    let update = null;
    try { update = await request.json(); } catch {}
    const r = reply(update);
    return r ? Response.json(r) : new Response('ok');
  },
};
