// node bot/check.mjs — fails if the webhook replies break
import assert from 'node:assert';
import worker, { command, reply } from './worker.js';

assert.equal(command('/levelup'), '/levelup');
assert.equal(command(' /LevelUp@SirGoodpenny_bot adesso'), '/levelup');
assert.equal(reply({ message: { text: 'ciao', chat: { id: 1, type: 'private' } } }), null);
assert.equal(reply({ edited_message: {} }), null);

const post = body => worker.fetch(new Request('https://x/', { method: 'POST', body }));
const up = await (await post(JSON.stringify({ message: { text: '/levelup', chat: { id: 42, type: 'private' } } }))).json();
assert.equal(up.method, 'sendMessage');
assert.equal(up.chat_id, 42);
assert.match(up.reply_markup.inline_keyboard[0][0].web_app.url, /tgWebAppStartParam=levelup$/);
const grp = reply({ message: { text: '/levelup', chat: { id: -5, type: 'group' } } });
assert.equal(grp.reply_markup.inline_keyboard[0][0].url, 'https://t.me/SirGoodpenny_bot/sheet?startapp=levelup');
assert.equal(await (await post('not json')).text(), 'ok');
assert.equal(await (await worker.fetch(new Request('https://x/'))).text(), 'ok');
console.log('ok');
