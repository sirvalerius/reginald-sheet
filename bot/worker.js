// Telegram webhook for @SirGoodpenny_bot, run as a Cloudflare Worker.
// It answers /levelup (and /start) with a button that opens the sheet mini app.
// The reply goes back inside the webhook response, so the worker never needs the bot token.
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

export default {
  async fetch(request) {
    if (request.method !== 'POST') return new Response('ok');
    let update = null;
    try { update = await request.json(); } catch {}
    const r = reply(update);
    return r ? Response.json(r) : new Response('ok');
  },
};
