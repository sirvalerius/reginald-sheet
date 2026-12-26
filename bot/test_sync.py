# python bot/test_sync.py: the sheet must not lose data. Fake Telegram cloud, one browser context per device. Needs playwright.
import functools, http.server, json, os, threading, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/index.html'
STUB = '''window.Telegram={WebApp:{initData:'x',colorScheme:'dark',ready(){},expand(){},isVersionAtLeast:()=>true,
 enableClosingConfirmation(){},disableClosingConfirmation(){},showConfirm(m,f){window.asked=m;setTimeout(()=>f(window.answer!==false))},
 CloudStorage:Object.fromEntries(['getItem','getItems','setItem','removeItems'].map(m=>[m,(...a)=>{const f=a.pop();window.cloudCall(m,a).then(r=>f(r.e,r.r))}]))}}'''
class Cloud:
    def __init__(s): s.kv, s.down, s.left = {}, False, None  # left = writes allowed before the connection "dies"
    def call(s, m, a):
        if s.down: return {'e': 'down'}
        if m == 'getItem': return {'e': None, 'r': s.kv.get(a[0], '')}
        if m == 'getItems': return {'e': None, 'r': {k: s.kv.get(k, '') for k in a[0]}}
        if s.left is not None:
            if s.left == 0: return {'e': 'dead'}
            s.left -= 1
        assert len(a[1]) <= 4096
        s.kv[a[0]] = a[1]; return {'e': None, 'r': True}
class Off:  # the Cloudflare worker (its own checks are in check.mjs)
    v = []
    def handle(s, r):
        q = r.request; h = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
        def out(x, st=200): r.fulfill(status=st, headers=h, content_type='application/json', body=json.dumps(x))
        if q.method == 'OPTIONS': return out(1)
        if q.headers.get('authorization') != 'Bearer giusto': return out({}, 401)
        if q.method == 'PUT': s.v.insert(0, json.loads(q.post_data)); return out({})
        i = q.url.split('/backup')[1]
        if i: return out(s.v[int(i[1:])])
        out([{'id': str(i), 't': x['t'], 'lvl': x['d'].get('lvl'), 'notes': len(x['d'].get('notes', ''))} for i, x in enumerate(s.v)])
OFF = Off()
def device(b, cloud, local=None, wait='salvato su Telegram'):
    c = b.new_context(); p = c.new_page(); p.errors = []
    p.on('pageerror', lambda e: p.errors.append(str(e)))
    p.on('console', lambda m: p.errors.append(m.text) if 'Assertion' in m.text or 'Uncaught' in m.text else None)
    p.expose_function('cloudCall', cloud.call)
    p.route('https://telegram.org/**', lambda r: r.fulfill(content_type='text/javascript', body=STUB))
    p.route('https://reginald-levelup.alhazredsh.workers.dev/**', OFF.handle)
    if local: p.add_init_script("if(!localStorage.reginald4)localStorage.reginald4=" + json.dumps(json.dumps(local)))
    p.goto(URL); synced(p, wait); return p
def synced(p, text='salvato su Telegram'):
    p.wait_for_function("t=>document.querySelector('#sync').textContent.includes(t)&&!document.querySelector('main').inert", arg=text, timeout=15000)
def put(p, k, v, wait='salvato su Telegram'):
    p.fill(f'[data-k={k}]', v); 
    if wait: synced(p, wait)
get = lambda p, k: p.input_value(f'[data-k={k}]')
hist = lambda p: p.evaluate('hist.map(s=>s.d.notes||"")')
def look(p): p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(700)
T = 1797902611132; LONG = 'Isola di Tol-Ma è bella 🎲 ' * 20
OLD = {'t': T, 'd': {'xp': '2700', 'gp': '117', 'notes': LONG, 'gear': 'Longsword', 'lvl': 5, 'items': '[]'}}
def t_account_lost(b):
    c = Cloud(); a = device(b, c, OLD); assert get(a, 'notes') == LONG
    c.kv.clear(); a.reload(); synced(a); assert get(a, 'notes') == LONG
    n = device(b, c); assert get(n, 'notes') == LONG and n.evaluate('lvl') == 5 and hist(n) is not None; return a, n
def t_old_format(b):
    c = Cloud(); j = json.dumps(OLD, ensure_ascii=False); c.kv = {'n': '1', 'c0': j}
    a = device(b, c); assert get(a, 'notes') == LONG and c.kv['c0'] == j; return a,
def t_two_devices_merge(b):
    c = Cloud(); a = device(b, c, OLD); d = device(b, c)
    c.down = True; put(a, 'gp', '200', 'non raggiungibile'); put(d, 'sp', '9', 'non raggiungibile')
    c.down = False; look(a); synced(a); look(d); synced(d); look(a)
    for p in (a, d): assert (get(p, 'gp'), get(p, 'sp'), get(p, 'notes')) == ('200', '9', LONG)
    return a, d
def t_blank_device_offline(b):
    c = Cloud(); a = device(b, c, OLD); c.down = True
    n = device(b, c, wait='non raggiungibile'); put(n, 'gp', '5', None); c.down = False; synced(n)
    look(a); assert (get(a, 'gp'), get(a, 'notes'), get(a, 'xp')) == ('5', LONG, '2700'); return a, n
def t_interrupted_write(b):
    out = []
    for left in range(4):
        c = Cloud(); a = device(b, c, {'t': T, 'd': {**OLD['d'], 'notes': 'x' * 9000}}); c.left = left
        put(a, 'gp', '999', 'non raggiungibile'); a.context.close(); c.left = None
        n = device(b, c); assert len(get(n, 'notes')) == 9000 and get(n, 'gp') == '117', left; out.append(n)
    return out
def t_blank_cloud_asks(b):
    c = Cloud(); a = device(b, c, OLD); c2 = Cloud(); n = device(b, c2); put(n, 'notes', 'nuova')
    c.kv.clear(); c.kv.update(c2.kv); look(a); a.wait_for_timeout(1500); synced(a)
    assert 'meno testo' in a.evaluate('window.asked') and get(a, 'notes') == LONG and 'nuova' in hist(a); return a, n
def t_history(b):
    c = Cloud(); a = device(b, c, OLD); put(a, 'notes', ''); assert LONG in hist(a)
    n = device(b, c); assert LONG in hist(n)
    n.click('#bkb'); n.select_option('#bkh', str(hist(n).index(LONG))); n.click('#bkhgo'); n.wait_for_timeout(1200); synced(n)
    assert get(n, 'notes') == LONG
    n.click('#bkb'); n.fill('#bkt', json.dumps({'t': 1, 'd': {'boh': 1}})); n.evaluate('window.alert=m=>window.al=m'); n.click('#bkimp')
    assert 'non valido' in n.evaluate('window.al') and get(n, 'notes') == LONG
    n.fill('#bkt', json.dumps({'t': 1, 'd': {'notes': 'importata', 'gp': '1'}})); n.click('#bkimp'); n.wait_for_timeout(900)
    assert get(n, 'notes') == 'importata' and LONG in hist(n); return a, n
def t_corrupt_local(b):
    c = Cloud(); a = device(b, c, OLD); put(a, 'notes', LONG + 'fine'); c.kv.clear()
    a.evaluate("localStorage.reginald4='{rotto'"); a.reload(); synced(a); assert get(a, 'notes') == LONG; return a,
def t_levelup(b):
    c = Cloud(); a = device(b, c, OLD); a.click('#lub1'); a.click('#luok'); a.wait_for_timeout(1200); synced(a)
    n = device(b, c); assert n.evaluate('lvl') == 6 and get(n, 'notes') == LONG and LONG in hist(n); return a, n
def code(p, c, text): p.click('#bkb'); p.fill('#bkcode', c); p.click('#bkon'); p.wait_for_function("t=>document.querySelector('#bkoff').textContent.includes(t)", arg=text, timeout=5000)
def t_offsite(b):
    OFF.v = []; c = Cloud(); a = device(b, c, OLD); assert not OFF.v
    code(a, 'sbagliato', 'errato'); assert not OFF.v and not a.evaluate("localStorage['reginald4-code']")
    a.click('#bkx'); code(a, 'giusto', 'ultima versione'); assert OFF.v[0]['d']['notes'] == LONG; a.click('#bkx'); synced(a)
    d = device(b, c); d.wait_for_timeout(500); assert d.evaluate('code') == 'giusto'  # second device gets the code by itself
    put(d, 'gp', '321'); d.evaluate('offsite()'); d.wait_for_timeout(500); assert OFF.v[0]['d']['gp'] == '321'
    n = device(b, Cloud()); code(n, 'giusto', 'Attivo')  # new account, blank device, only the code
    n.wait_for_selector('#bkoffl option', state='attached'); i = next(i for i, x in enumerate(OFF.v) if x['d'].get('gp') == '321')
    n.select_option('#bkh', f'off/{i}'); n.click('#bkhgo'); n.wait_for_timeout(1500); synced(n)
    assert (get(n, 'notes'), get(n, 'gp'), n.evaluate('lvl')) == (LONG, '321', 5); return a, d, n
if __name__ == '__main__':
    bad = 0
    with sync_playwright() as p:
        b = p.chromium.launch()
        for n, f in [(n, f) for n, f in globals().items() if n.startswith('t_')]:
            t = time.time()
            try:
                for q in f(b): assert not q.errors, q.errors
                print('ok  ', n, f'{time.time() - t:.1f}s')
            except Exception as e: bad += 1; print('FAIL', n, type(e).__name__, str(e)[:400])
        b.close()
    raise SystemExit(bad)
