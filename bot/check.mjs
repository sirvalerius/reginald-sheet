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

// backups: wrong code refused, nothing overwritten, newest first
const kv = new Map(), env = { CODE_HASH: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', // SHA-256 of "abc"
  BACKUPS: { put: async (k, v, o) => kv.set(k, { v, m: o.metadata }), get: async k => kv.get(k)?.v ?? null, list: async () => ({ keys: [...kv].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([name, x]) => ({ name, metadata: x.m })) }) } };
const call = (method, path = '', body, code = 'abc', e = env) => worker.fetch(new Request('https://x/backup' + path, { method, body, headers: { authorization: 'Bearer ' + code } }), e);
const st = (t, notes) => JSON.stringify({ t, d: { notes, lvl: 5 } });
assert.equal((await call('PUT', '', st(1, 'a'), 'no')).status, 401);
assert.equal((await call('GET', '', undefined, '')).status, 401);
assert.equal((await call('GET', '', undefined, '', { ...env, CODE_HASH: undefined })).status, 401);
assert.equal((await call('PUT', '', '{"boh":1}')).status, 400);
assert.equal(kv.size, 0);
await call('PUT', '', st(1, 'uno')); await new Promise(r => setTimeout(r, 5)); await call('PUT', '', st(2, 'due è'));
const list = await (await call('GET')).json();
assert.deepEqual(list.map(v => v.t), [2, 1]);
assert.equal((await (await call('GET', '/' + list[1].id)).json()).d.notes, 'uno');
assert.equal((await call('GET', '/0000000000000')).status, 404);
assert.equal((await call('OPTIONS')).headers.get('access-control-allow-origin'), 'https://sirvalerius.github.io');
console.log('ok');
