# Prueba la extensión de Chrome con Vitalis (base de prueba server.mjs):
# snippets con /atajo en otra página y clientes "new" del CRM que llegan al registro.
# Uso: cd test && python3 e2e_ext.py   → capturas en test/shots/
import asyncio, re, subprocess, time, json, urllib.request, pathlib, sys, tempfile
from playwright.async_api import async_playwright
# Vitalis escribe todo en minúscula salvo las siglas (27/11/2026): los textos que lee la prueba comparan sin distinguir mayúsculas
class LowStr(str):
    def __contains__(self, x): return str.__contains__(self.lower(), str(x).lower())
    def __eq__(self, x): return isinstance(x, str) and str.__eq__(self.lower(), x.lower())
    def __ne__(self, x): return not self.__eq__(x)
    def __hash__(self): return str.__hash__(self.lower())
    def __getitem__(self, k): return LowStr(str.__getitem__(self, k))
    def strip(self, *a): return LowStr(str.strip(self, *a))
    def replace(self, *a): return LowStr(str.replace(self, *a))
    def lower(self): return str.lower(self)
    def startswith(self, x, *a): return str.startswith(self.lower(), str(x).lower(), *a)
    def endswith(self, x, *a): return str.endswith(self.lower(), str(x).lower(), *a)
    def split(self, *a): return [LowStr(x) for x in str.split(self, *a)]
    def splitlines(self, *a): return [LowStr(x) for x in str.splitlines(self, *a)]
    def count(self, x, *a): return str.count(self.lower(), str(x).lower(), *a)
    def find(self, x, *a): return str.find(self.lower(), str(x).lower(), *a)
    def index(self, x, *a): return str.index(self.lower(), str(x).lower(), *a)
import playwright.async_api as _pw
for _cls in (_pw.Page, _pw.Locator, _pw.Frame, _pw.ElementHandle):
    for _m in ('inner_text', 'text_content', 'input_value', 'inner_html', 'get_attribute', 'all_inner_texts', 'all_text_contents'):
        if hasattr(_cls, _m):
            def _wrap(f):
                async def g(*a, **k):
                    r = await f(*a, **k)
                    return LowStr(r) if isinstance(r, str) else [LowStr(x) for x in r] if isinstance(r, list) else r
                return g
            setattr(_cls, _m, _wrap(getattr(_cls, _m)))
PORT = 54420
LOCAL = f'http://localhost:{PORT}'
APP = 'https://vitalis.joaquin-or24.workers.dev/'
API = 'https://mock.supabase.test'
EXT = str((pathlib.Path(__file__).parent.parent / 'extension').resolve())
OUT = pathlib.Path(__file__).parent / 'shots'; OUT.mkdir(exist_ok=True)
def sql(q, params=None):
    r = urllib.request.Request(f'{LOCAL}/__sql', data=json.dumps({'sql': q, 'params': params or []}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(r).read())
fails = []
def ok(c, m):
    print(('  ✔ ' if c else '  ✖ ') + m)
    if not c: fails.append(m)

FORM = '''<!doctype html><meta charset="utf-8"><title>Formulario</title><body style="font:16px system-ui;padding:20px">
<input id="i" style="width:600px"><br><br><textarea id="t" rows="6" cols="70"></textarea><br><br>
<div id="ce" contenteditable="true" style="border:1px solid #999;min-height:80px;width:600px;padding:6px"></div>
<input id="pw" type="password"><input id="no" data-vitalis-nosnip><div id="sh"></div>
<script>document.getElementById('sh').attachShadow({mode:'open'}).innerHTML='<input id="si" style="width:400px"><div id="sce" contenteditable="true" style="border:1px solid #999;min-height:40px;width:400px"></div>'</script></body>'''
CRM = '''<!doctype html><meta charset="utf-8"><title>CRM · Clients</title><body style="font:14px system-ui;padding:20px"><h3>Clients</h3><button class="refresh-btn" onclick="window.__clicks=(window.__clicks||0)+1">⟳</button>
<table border="1" cellpadding="6"><thead><tr><th>Client ID</th><th>Full Name</th><th>Country</th><th>Status</th><th>Registration Time</th></tr></thead><tbody>
<tr><td>555001</td><td>Lucía Pérez</td><td>Peru</td><td>New</td><td>17/11/2026 10:02</td></tr>
<tr><td>555002</td><td>Jorge Díaz</td><td>Chile</td><td>New</td><td>17/11/2026 10:40</td></tr>
<tr><td>555003</td><td>Ana Gómez</td><td>Mexico</td><td>No answer</td><td>16/11/2026 18:00</td></tr>
</tbody></table></body>'''
TLFIX = re.sub(r'<button class="refresh-btn"[^>]*>.*?</button>', '<div style="position:fixed;top:0;right:0"><button class="ant-btn" onclick="window.__r=(window.__r||0)+1"><span>Refresh list</span></button></div>', CRM, count=1)
TLNO = re.sub(r'<button class="refresh-btn"[^>]*>.*?</button>', '', CRM, count=1)
TLCRM = re.sub(r'<button class="refresh-btn"[^>]*>.*?</button>', '<button class="ant-btn" onclick="window.__s=(window.__s||0)+1"><span>Search</span></button> <button class="ant-btn" onclick="window.__r=(window.__r||0)+1"><span class="anticon anticon-reload"></span><span>Refresh</span></button>', CRM, count=1)
T24 = '''<!doctype html><meta charset="utf-8"><title>CRM · Bank transactions</title><body style="font:14px system-ui;padding:20px"><h3>Bank transactions</h3><button class="refresh-btn" onclick="window.__clicks=(window.__clicks||0)+1">⟳</button>
<table border="1" cellpadding="6"><thead><tr><th>Status</th><th>Time of FTD</th><th>User ID</th><th>Full Name</th><th>Country</th><th>Amount</th><th>Transaction ID</th><th>Sales Rep</th></tr></thead><tbody>
<tr><td>Approved</td><td>17/11/2026 10:15</td><td>777001</td><td>Carla Núñez</td><td>Peru</td><td>250</td><td>TX777001</td><td>Sofia Arias</td></tr>
<tr><td>Approved</td><td>17/11/2026 11:20</td><td>777002</td><td>Diego Soto</td><td>Chile</td><td>300</td><td>TX777002</td><td>Mateo Herrera</td></tr>
<tr><td>Approved</td><td>17/11/2026 12:05</td><td>777003</td><td>Rosa Paz</td><td>Mexico</td><td>200</td><td>TX777003</td><td>Fulano Externo</td></tr>
<tr><td>Declined</td><td>17/11/2026 12:30</td><td>777004</td><td>Luis Mora</td><td>Peru</td><td>100</td><td>TX777004</td><td>Sofia Arias</td></tr>
<tr><td>Approved</td><td>16/11/2026 15:40</td><td>777005</td><td>Ana Vera</td><td>Chile</td><td>150</td><td>TX777005</td><td>Mauricio Gomez</td></tr>
<tr><td>Approved</td><td>16/11/2026 16:10</td><td>777006</td><td>Pedro Gil</td><td>Peru</td><td>120</td><td>TX777006</td><td></td></tr>
</tbody></table></body>'''

T24_SINREP = '''<!doctype html><meta charset="utf-8"><title>CRM · FTDs</title><body style="font:14px system-ui;padding:20px"><h3>FTDs</h3><button class="refresh-btn">⟳</button>
<table border="1" cellpadding="6"><thead><tr><th>Status</th><th>Time of FTD</th><th>User ID</th><th>Full Name</th><th>Country</th><th>Amount</th><th>Transaction ID</th></tr></thead><tbody>
<tr><td>Success</td><td>17/11/2026 14:15</td><td>777101</td><td>Marta Gil</td><td>Peru</td><td>180</td><td>TX777101</td></tr>
</tbody></table></body>'''

# como el CRM de Novara: encabezado y fila de filtros en una tabla, las filas en otra, y la columna Actions fija aparte
def _nv_row(i, c):
    tds = ''.join(f'<td role="gridcell" aria-colindex="{j+1}">{v}</td>' for j, v in enumerate(['<div class="dx-select-checkbox"></div>'] + c + ['<i class="ic"></i>']))
    return f'<tr class="dx-row dx-data-row" role="row" aria-rowindex="{i+1}">{tds}</tr>'
_NV_H = ['', 'User ID', 'Country', 'Full Name', 'Affiliate', 'User Source', 'Sales Status', 'Last Communication Time', 'Registration Time', 'Last Note', 'Actions']
_NV = [['880101', 'Mexico', 'Rosa Ibarra', '109028', 'App Uno', 'NA - DAY3', '18/11/2026 09:45', '17/11/2026 18:48', 'NA 3.1'],
       ['880102', 'Chile', 'Tomás Vera', '108887', 'Capital Dos', 'NA - DAY2', '18/11/2026 12:33', '17/11/2026 18:35', 'vm 2.3'],
       ['880103', 'Colombia', 'Inés Lara', '97285', 'Capital Dos', 'Hang Up', '18/11/2026 09:46', '17/11/2026 16:32', 'NA 2-2'],
       ['880104', 'Colombia', 'Raúl Peña', '108887', 'App Tres', 'Call Again', '18/11/2026 15:19', '17/11/2026 14:42', 'The number is out of service'],
       ['880105', 'Mexico', 'Eva Ruiz', '109028', 'App Uno', 'No Answer', '', '16/11/2026 18:38', '']]
NOVARA = ('''<!doctype html><meta charset="utf-8"><title>CRM · Clients</title><body style="font:12px system-ui;padding:10px"><button class="refresh-btn">⟳</button>
<div class="dx-datagrid" role="grid"><div class="dx-datagrid-headers"><div class="dx-datagrid-content"><table class="dx-datagrid-table"><tbody>
<tr class="dx-row dx-column-lines dx-header-row" role="row">''' + ''.join(f'<td role="columnheader" aria-colindex="{j+1}">{h}</td>' for j, h in enumerate(_NV_H)) + '''</tr>
<tr class="dx-row dx-column-lines dx-datagrid-filter-row" role="row">''' + ''.join(f'<td role="gridcell" aria-colindex="{j+1}">{v}</td>' for j, v in enumerate(
    ['', '<input placeholder="Search...">', '<input placeholder="Filter..."><select></select>', '<input placeholder="Search...">', '<input placeholder="Filter...">', '<input placeholder="Search...">',
     '<div class="tag">No Answer, ... (8)</div>', '<input placeholder="Search...">', '<div>16/11/2026 - 20/11/2026</div><input type="text">', '<input placeholder="Search...">', ''])) + '''</tr>
</tbody></table></div></div><div class="dx-datagrid-rowsview"><div class="dx-datagrid-content"><table class="dx-datagrid-table"><tbody>''' + ''.join(_nv_row(i, c) for i, c in enumerate(_NV)) + '''
<tr class="dx-row dx-freespace-row"><td colspan="11"></td></tr></tbody></table></div>
<div class="dx-datagrid-content dx-datagrid-content-fixed"><table class="dx-datagrid-table"><tbody>''' + ''.join('<tr class="dx-row dx-data-row"><td colspan="10" class="dx-pointer-events-none"></td><td><i class="ic"></i></td></tr>' for _ in _NV) + '''</tbody></table></div></div></div></body>''')

async def main():
    srv = subprocess.Popen(['node', 'server.mjs', str(PORT)], cwd=pathlib.Path(__file__).parent, stdout=open('/tmp/srv_ext.log','w'), stderr=subprocess.STDOUT); time.sleep(5)
    errs = []
    try:
        async with async_playwright() as p:
            ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', headless=False,
                viewport={'width': 1366, 'height': 860},
                args=['--headless=new', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--disable-features=DisableLoadExtensionCommandLineSwitch'])
            await ctx.add_init_script("try{localStorage.setItem('vitalis.anSent',JSON.stringify('9999-12-31'));localStorage.setItem('vitalis.previa',JSON.stringify('9999-12-31'))}catch(e){}") # el análisis de los lunes no sale solo en las pruebas
            async def to_local(route, path):
                req = route.request
                r = await route.fetch(url=LOCAL + path, method=req.method, headers=req.headers, post_data=req.post_data_buffer)
                await route.fulfill(response=r)
            async def app(route):
                path = route.request.url[len(APP) - 1:].split('#')[0] or '/'
                if path.startswith('/config.js'):
                    return await route.fulfill(status=200, content_type='text/javascript', body=f"window.VITALIS_CONFIG={{url:'{API}',key:'test-anon-key'}};")
                if path.split('?')[0] in ('/', '/index.html'):
                    r = await route.fetch(url=LOCAL + '/')
                    html = re.sub(r'<script id="cfg">[\s\S]*?</script>', f"<script id=\"cfg\">window.VITALIS_CONFIG={{url:'{API}',key:'test-anon-key'}};</script>", await r.text())
                    return await route.fulfill(status=200, content_type='text/html', body=html)
                await to_local(route, path)
            await ctx.route(APP + '**', app)
            await ctx.route(API + '/**', lambda route: to_local(route, route.request.url[len(API):]))
            await ctx.route('https://example.test/**', lambda r: r.fulfill(status=200, content_type='text/html', body=FORM))
            await ctx.route('https://cc-dal01.voiso.com/**', lambda r: r.fulfill(status=200, content_type='text/html', body='<html><body><h1>Agent Workspace</h1></body></html>'))
            await ctx.route('https://crmnovaramarkets.com/**', lambda r: r.fulfill(status=200, content_type='text/html', body=CRM))
            await ctx.route('https://crmtrade24seven.com/**', lambda r: r.fulfill(status=200, content_type='text/html', body=T24))
            await ctx.route('https://ant-crm.crmnovaramarkets.com/**', lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><meta charset="utf-8"><title>CRM</title><body><div class="hdr"><div><h2>Fabio Prueba</h2><div>ID 712345</div></div></div><p>Server: Stock</p></body>'))
            await ctx.route('https://crmnovaramarkets.com/novara', lambda r: r.fulfill(status=200, content_type='text/html', body=NOVARA))
            _t = lambda hs, rows: '<!doctype html><meta charset="utf-8"><title>CRM</title><body><table class="ant-table"><thead><tr>' + ''.join(f'<th>{h}</th>' for h in hs) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join(f'<td>{v}</td>' for v in r) + '</tr>' for r in rows) + '</tbody></table></body>'
            DOS = _t(['User ID', 'Full Name', 'Status', 'Sales Status', 'Registration Time'], [['880201', 'Ana Dos', 'Full Registration', 'New', '17/11/2026 10:00'], ['880202', 'Beto Dos', 'Full Registration', 'Hablando', '17/11/2026 10:05'], ['880203', 'Caro Dos', 'Partial Registration', 'Nuevo', '17/11/2026 10:09']])
            TRX = _t(['User ID', 'Full Name', 'Status', 'Amount'], [['880301', 'Dani Tres', 'Success', '250'], ['880302', 'Eli Tres', 'TimeOut', '250'], ['880303', 'Fede Tres', 'Failure', '300'], ['880304', 'Gabi Tres', 'Approved', '300']])
            await ctx.route('https://crmnovaramarkets.com/novara-dos', lambda r: r.fulfill(status=200, content_type='text/html', body=DOS))
            await ctx.route('https://crmnovaramarkets.com/novara-trx', lambda r: r.fulfill(status=200, content_type='text/html', body=TRX))
            await ctx.route('https://crmnovaramarkets.com/tl', lambda r: r.fulfill(status=200, content_type='text/html', body=TLCRM))
            await ctx.route('https://crmnovaramarkets.com/tlfix', lambda r: r.fulfill(status=200, content_type='text/html', body=TLFIX))
            await ctx.route('https://crmnovaramarkets.com/tlno', lambda r: r.fulfill(status=200, content_type='text/html', body=TLNO))
            await ctx.route('https://crmtrade24seven.com/sinrep', lambda r: r.fulfill(status=200, content_type='text/html', body=T24_SINREP))
            sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
            ok('chrome-extension://' in sw.url, 'la extensión cargó')

            A = await ctx.new_page()
            A.on('pageerror', lambda e: errs.append('A ' + str(e)))
            await A.goto(APP); await A.wait_for_timeout(1500)
            await A.click('.person:has-text("Sofía Ar")'); await A.keyboard.type('0000'); await A.wait_for_timeout(1500)
            await A.keyboard.type('1357'); await A.wait_for_timeout(300); await A.keyboard.type('1357'); await A.wait_for_timeout(2500)
            ok(await A.evaluate('ready'), 'Sofía entra a Vitalis')
            sql("""insert into public.snippets (team_id,user_id,shortcut,title,body) select team_id,id,'kyc','KYC',E'Hola!\\nNecesito tu documento.\\nSaludos, {yo}' from public.profiles where name='Sofía Ar';
                   insert into public.snippets (team_id,user_id,shortcut,body) select team_id,id,'dep','Tu depósito de {cursor} USD ya está acreditado.' from public.profiles where name='Sofía Ar';
                   insert into public.snippets (team_id,user_id,shortcut,body) select team_id,id,'dep2','Segundo depósito recibido.' from public.profiles where name='Sofía Ar';""")
            await A.reload(); await A.wait_for_timeout(3000)
            ok(await A.evaluate('extOn()'), 'Vitalis ve la extensión conectada')
            st = await sw.evaluate("chrome.storage.local.get(['snips','me'])")
            ok(len(st.get('snips', [])) == 3 and st.get('me') == 'Sofía Ar', f"la extensión recibió los snippets ({len(st.get('snips', []))}) y el nombre")

            # snippets en otra página
            F = await ctx.new_page()
            await F.goto('https://example.test/form'); await F.wait_for_timeout(800)
            await F.click('#i'); await F.keyboard.type('Hola /kyc', delay=30); await F.wait_for_timeout(300)
            v = await F.input_value('#i')
            ok(v.startswith('Hola Hola!') and 'Sofía Ar' in v, f'input: /kyc se expande ({v!r})')
            await F.click('#t'); await F.keyboard.type('/kyc', delay=30); await F.wait_for_timeout(300)
            v = await F.input_value('#t')
            ok(v == 'Hola!\nNecesito tu documento.\nSaludos, Sofía Ar', f'textarea: respeta los renglones ({v!r})')
            await F.fill('#t', ''); await F.click('#t'); await F.keyboard.type('/dep', delay=30); await F.wait_for_timeout(300)
            ok(await F.input_value('#t') == '/dep', 'si otro atajo empieza igual (/dep2) espera')
            await F.keyboard.press('Space'); await F.keyboard.type('250', delay=20); await F.wait_for_timeout(200)
            v = await F.input_value('#t')
            ok(v == 'Tu depósito de 250 USD ya está acreditado.', f'con espacio se completa y el cursor queda en {{cursor}} ({v!r})')
            await F.fill('#t', ''); await F.click('#t'); await F.keyboard.type('/dep2', delay=30); await F.wait_for_timeout(300)
            ok(await F.input_value('#t') == 'Segundo depósito recibido.', '/dep2 se expande solo')
            await F.click('#ce'); await F.keyboard.type('Buenas /kyc', delay=30); await F.wait_for_timeout(400)
            t = await F.inner_text('#ce')
            ok('Necesito tu documento.' in t and '/kyc' not in t, f'contenteditable: se expande ({t!r})')
            await F.click('#pw'); await F.keyboard.type('/kyc', delay=20); await F.wait_for_timeout(200)
            ok(await F.input_value('#pw') == '/kyc', 'en contraseñas no se expande')
            await F.click('#no'); await F.keyboard.type('/kyc', delay=20); await F.wait_for_timeout(200)
            ok(await F.input_value('#no') == '/kyc', 'en campos marcados data-vitalis-nosnip no se expande')
            await F.click('#i'); await F.fill('#i', ''); await F.keyboard.type('http://x.com/kyc', delay=10); await F.wait_for_timeout(200)
            ok(await F.input_value('#i') == 'http://x.com/kyc', 'en una dirección (x.com/kyc) no se expande')
            await F.click('#si'); await F.keyboard.type('/dep2', delay=30); await F.wait_for_timeout(300)
            ok(await F.input_value('#si') == 'Segundo depósito recibido.', 'adentro de un shadow DOM (input) también')
            await F.click('#sce'); await F.keyboard.type('Ok /dep2', delay=30); await F.wait_for_timeout(300)
            ok('Segundo depósito recibido.' in await F.inner_text('#sce') and '/dep2' not in await F.inner_text('#sce'), 'y en un editor adentro de un shadow DOM')
            # la extensión se actualiza con la página abierta: la copia nueva toma el lugar, sin duplicar
            await sw.evaluate("chrome.tabs.query({url:'https://example.test/*'}).then(([t])=>chrome.scripting.executeScript({target:{tabId:t.id,allFrames:true},files:['snip.js']}))"); await F.wait_for_timeout(300)
            await F.fill('#i', ''); await F.click('#i'); await F.keyboard.type('/dep2', delay=30); await F.wait_for_timeout(300)
            ok(await F.input_value('#i') == 'Segundo depósito recibido.', f'después de reinyectar se expande una sola vez ({await F.input_value("#i")!r})')
            # clic derecho → Snippets de Vitalis: pega en el campo donde estás
            await sw.evaluate('snipMenu()'); await F.wait_for_timeout(500)
            await F.fill('#t', 'Hola '); await F.click('#t'); await F.keyboard.press('End')
            await sw.evaluate("chrome.tabs.query({url:'https://example.test/*'}).then(([t])=>chrome.scripting.executeScript({target:{tabId:t.id},func:pasteSnip,args:['desde el menú {cursor}listo']}))"); await F.wait_for_timeout(300)
            ok(await F.input_value('#t') == 'Hola desde el menú listo', f'el menú del clic derecho pega el snippet ({await F.input_value("#t")!r})')
            await F.click('#si'); await F.fill('#si', '')
            await sw.evaluate("chrome.tabs.query({url:'https://example.test/*'}).then(([t])=>chrome.scripting.executeScript({target:{tabId:t.id},func:pasteSnip,args:['en sombra']}))"); await F.wait_for_timeout(300)
            ok(await F.input_value('#si') == 'en sombra', 'y también adentro de un shadow DOM')
            await F.screenshot(path=OUT / 'x1_snippets_en_pagina.png')

            # clientes new del CRM → registro de Vitalis
            C = await ctx.new_page()
            await C.goto('https://crmnovaramarkets.com/clients'); await C.wait_for_timeout(3500)
            await C.screenshot(path=OUT / 'x2_crm.png')
            rows = sql("select client_id, name, source, (select name from public.profiles where id=user_id) who from public.leads order by client_id")
            ok([(r['client_id'], r['name']) for r in rows] == [('555001', None), ('555002', None)] and all(r['who'] == 'Sofía Ar' and r['source'] == 'crm' for r in rows), f'los 2 clientes en new llegaron al registro, sin nombre ({rows})')
            await C.reload(); await C.wait_for_timeout(2500)
            ok(sql("select count(*)::int c from public.leads")[0]['c'] == 2, 'recargar el CRM no los duplica')
            q = await sw.evaluate("chrome.storage.local.get('leadQ')")
            ok(len(q.get('leadQ', [])) == 0, 'la cola de la extensión quedó vacía')
            # con Vitalis cerrado quedan en cola y entran al abrirlo
            await A.close()
            await C.evaluate("""() => { const tb = document.querySelector('tbody'); tb.insertAdjacentHTML('beforeend', '<tr><td>555004</td><td>Pedro Ruiz</td><td>Peru</td><td>New</td><td>17/11/2026 12:00</td></tr>'); }""")
            await C.wait_for_timeout(2500)
            q = await sw.evaluate("chrome.storage.local.get('leadQ')")
            ok(len(q.get('leadQ', [])) == 1, 'con Vitalis cerrado, el cliente nuevo queda en cola')
            A2 = await ctx.new_page(); await A2.goto(APP); await A2.wait_for_timeout(4000)
            ok(sql("select count(*)::int c from public.leads where client_id='555004'")[0]['c'] == 1, 'al abrir Vitalis entra el de la cola')
            await A2.evaluate("go('clientes')"); await A2.wait_for_timeout(600)
            await A2.screenshot(path=OUT / 'x3_clientes_desde_crm.png')
            # todos los clientes que se ven (no solo los new) llegan al registro de clientes, con su status
            await A2.wait_for_timeout(1500)
            rows = sql("select client_id, status, status_group g, reg, brand from public.crm_clients order by client_id")
            ok([(x['client_id'], x['g']) for x in rows][:3] == [('555001', 'new'), ('555002', 'new'), ('555004', 'new')] and rows[0]['reg'] == '2026-11-17 10:02' and rows[0]['brand'] == 'Novara Markets', f'los news que se ven llegan con status, registro y marca; un No answer no entra ({rows})')
            ok(any(x['client_id'] == '555004' for x in rows), 'también los que esperaron en cola con Vitalis cerrado')
            q = await sw.evaluate("chrome.storage.local.get('crmQ')")
            ok(len(q.get('crmQ', [])) == 0, 'la cola de clientes vistos quedó vacía')
            await C.evaluate("()=>{const td=[...document.querySelectorAll('td')].find(t=>t.textContent==='No answer');td.textContent='NA-2'}"); await C.wait_for_timeout(3000)
            ok(sql("select count(*)::int c from public.crm_clients where client_id='555003'")[0]['c'] == 0, 'otro status del CRM sigue sin entrar: solo news y FTDs')
            # la lista de Novara (NA, Call Again y Hang Up), con fila de filtros, filas en otra tabla y la columna Actions fija
            Nv = await ctx.new_page(); await Nv.goto('https://crmnovaramarkets.com/novara'); await Nv.wait_for_timeout(4000)
            rows = sql("select client_id from public.crm_clients where client_id like '8801%' order by client_id")
            ok(len(rows) == 0, f'la lista de Novara (NA, Call Again, Hang Up) se lee pero no entra nadie: solo news y FTDs ({rows})')
            ok(sql("select count(*)::int c from public.crm_clients where status ilike '%no answer, %' or client_id ilike 'search%'")[0]['c'] == 0, 'la fila de filtros no es un cliente')
            nvp = Nv.locator('#ftd-crm-button')
            ok(await nvp.locator('.vv').inner_text() == json.loads((pathlib.Path(EXT) / 'manifest.json').read_text())['version_name'], 'el panel del CRM muestra la versión de la extensión')
            ok('5 leads a la vista' in await nvp.locator('#wst').inner_text() and await nvp.locator('[data-diag]').count() == 0, 'y cuántos clientes ve, sin pedir diagnóstico')
            # se guarda al costado: una pestañita con el logo pegada al borde derecho, que se despliega hacia la izquierda (el dueño, 18/12/2026)
            w0 = (await nvp.bounding_box())['width']
            await nvp.locator('#min').click(); await Nv.wait_for_timeout(300)
            bb = await nvp.bounding_box(); vw = await Nv.evaluate('document.documentElement.clientWidth')
            ok(bb['width'] < 70 and abs(bb['x'] + bb['width'] - vw) <= 1 and not await nvp.locator('#wst').is_visible() and await sw.evaluate("chrome.storage.local.get('crmMin').then(s=>s.crmMin===true)"), f'el panel del CRM se guarda al borde derecho y no tapa la lista ({bb["width"]:.0f} px de {w0:.0f}, queda guardado)')
            await Nv.screenshot(path=OUT / 'x2c_panel_guardado.png')
            await nvp.locator('.box').click(); await Nv.wait_for_timeout(400)
            bb = await nvp.bounding_box()
            ok(bb['width'] >= 270 and await nvp.locator('#wst').is_visible() and await sw.evaluate("chrome.storage.local.get('crmMin').then(s=>s.crmMin===false)"), f'con un toque se despliega de nuevo ({bb["width"]:.0f} px)')
            await Nv.screenshot(path=OUT / 'x2d_panel_abierto.png')
            await Nv.screenshot(path=OUT / 'x2b_crm_novara.png')
            # el cliente abierto en el CRM (su ficha) queda como "cliente actual" en Vitalis
            Cu = await ctx.new_page(); await Cu.goto('https://ant-crm.crmnovaramarkets.com/user/712345?authToken=x'); await Cu.wait_for_timeout(2500)
            cur = await A2.evaluate("curCl&&[curCl.id,curCl.name,curCl.src]")
            ok(cur == ['712345', '', 'crm'], f'el cliente abierto en el CRM es el cliente actual de Vitalis ({cur})')
            await Cu.wait_for_function("(document.getElementById('vitalis-dock')||{shadowRoot:{textContent:''}}).shadowRoot.textContent.includes('712345')", timeout=6000)
            ok(True, 'y en el CRM, la mini ficha de Vitalis lo muestra')
            await Cu.close()
            # o la ficha abierta como panel arriba de la lista (el número en otro elemento y un ícono al lado)
            await Nv.bring_to_front()
            await Nv.evaluate("()=>{const d=document.createElement('div');d.id='drw';d.innerHTML='<div class=hd><div><span class=dot></span> Ana Panel</div><div class=sub>ID <span>70370</span><i class=ic></i></div></div><p>Server: Stock</p>';document.body.appendChild(d)}"); await Nv.wait_for_timeout(2500)
            cur = await A2.evaluate("curCl&&[curCl.id,curCl.name]")
            ok(cur == ['70370', ''], f'también la ficha abierta como panel arriba de la lista del CRM ({cur})')
            # cada toque en Omega, Gizat, Voiso o VoiceSpin (17/12/2026) es una llamada a ese cliente (el interno después del guión no se guarda)
            await Nv.evaluate("()=>{const d=document.getElementById('drw');d.insertAdjacentHTML('beforeend','<div class=btns><button class=vb>☎ Omega - 9944418</button><button class=vb>☎ Gizat - 1371</button><button class=vb>☎ Voiso LATAM - 3262</button><button class=vb>☎ VoiceSpin - 5521</button><button class=vb>☎ Voice Spin LATAM - 77</button><a href=\"#\">+57312547XXXX</a></div>')}")
            await A2.evaluate("setCurrent('555002','Otro','lista')"); await A2.wait_for_timeout(300)
            await Nv.locator('#vitalis-dock #dmin').click(); await Nv.wait_for_timeout(200) # la mini ficha tapa esa parte de esta página de prueba: la minimizo
            await Nv.click('text=Omega - 9944418'); await Nv.click('text=Omega - 9944418'); await Nv.click('text=Gizat - 1371'); await Nv.click('text=VoiceSpin - 5521'); await Nv.click('text=+57312547XXXX'); await Nv.wait_for_timeout(3000)
            cl = sql("select client_id, line from public.calls where client_id='70370' order by line")
            ok(await A2.evaluate("curCl&&curCl.id") == '70370', 'a quien llamás queda como cliente actual')
            ok([(x['client_id'], x['line']) for x in cl] == [('70370', 'gizat'), ('70370', 'omega'), ('70370', 'voicespin')], f'los toques en Omega, Gizat y VoiceSpin llegan como llamadas a 70370 (el doble toque cuenta uno; el teléfono no) ({cl})')
            ok(not sql("select 1 from public.calls where client_id like '%9944418%' or client_id like '%1371%' or client_id like '%5521%'"), 'sin el interno del agente')
            await Nv.wait_for_timeout(5500); await Nv.click('text=Voice Spin LATAM - 77'); await Nv.wait_for_timeout(2500) # pasados los 7 s, otra llamada por la misma línea
            ok(sql("select count(*)::int n from public.calls where client_id='70370' and line='voicespin'")[0]['n'] == 2, 'el botón escrito "Voice Spin LATAM" también es VoiceSpin')
            await Nv.evaluate("document.getElementById('drw').remove()"); await Nv.wait_for_timeout(800)
            # la ficha como en el CRM de verdad (nombre, "ID 68636", Server, teléfono tapado, Omega/Gizat/Voiso, país...). La dirección quedó
            # vieja (?userId= de hace rato) y hay una ficha vieja fuera de la pantalla, primera en la página: gana la que se ve, y Vitalis cambia solo
            await A2.evaluate("go('inicio')"); await Nv.bring_to_front()
            await Nv.evaluate("""()=>{history.replaceState(null,'',location.pathname+'?userId=51234');
              window.__mk=(id,name)=>'<div class=hd><div class=nm><span class=dot></span><span>'+name+'</span></div><div class=uid><span class=tag>ID '+id+'</span><span class=cp></span></div></div><div class=row><span>Server:</span><span></span></div><div class=row>+57312*****</div><div class=calls><button>☎ Omega - 9944418</button><button>☎ Gizat - 1371</button><button>☎ Voiso LATAM - 3262</button></div><div>Colombia</div><div>Spanish; Castilian</div><div>Apx Time 09:43 (UTC -5)</div><div>Source: trade ai</div><div>Novara Markets</div><div>INDIVIDUAL</div>';
              const old=document.createElement('div');old.id='oldDrw';old.style.cssText='position:fixed;top:0;left:100%;width:320px';old.innerHTML=__mk('60001','Vieja Ficha');document.body.prepend(old);
              const d=document.createElement('div');d.id='fic';d.innerHTML=__mk('68636','Lucio Diaz');document.body.prepend(d)}"""); await Nv.wait_for_timeout(1800)
            cur = await A2.evaluate("curCl&&[curCl.id,curCl.name,curCl.src]")
            ok(cur == ['68636', '', 'crm'], f'la ficha a la vista del CRM es el cliente actual, aunque la dirección haya quedado vieja y haya otra ficha escondida ({cur})')
            ok(await A2.evaluate("cur") != 'cliente' and await A2.locator('#nbCli').inner_text() == '68636' and await A2.locator('#v-cliente').count() == 0, 'Vitalis lo toma como cliente actual sin cambiar de sección (sin sección Cliente desde el 26/11)')
            await Nv.wait_for_function("(document.getElementById('vitalis-dock')||{shadowRoot:{textContent:''}}).shadowRoot.textContent.includes('68636')", timeout=6000)
            ok(True, 'y la mini ficha del CRM lo muestra')
            t0 = await Nv.evaluate("performance.now()")
            await Nv.evaluate("document.getElementById('fic').innerHTML=__mk('68700','Marta Gomez')")
            await A2.wait_for_function("curCl&&curCl.id==='68700'", timeout=4000)
            dt = await Nv.evaluate("performance.now()") - t0
            ok(await A2.evaluate("[curCl.id,document.getElementById('nbCli').textContent]") == ['68700', '68700'], 'al abrir otro cliente en el CRM, Vitalis cambia solo, sin refrescar')
            ok(dt < 2500, f'enseguida ({dt:.0f} ms)')
            # la mini ficha de Vitalis en el CRM (abajo a la izquierda): el cliente actual en corto, el siguiente de la Cola y el turno
            await Nv.locator('#vitalis-dock #pill').click(); await Nv.wait_for_timeout(200)
            sql("insert into public.client_keywords (team_id,client_id,kw) select team_id,'68700','Montevideo' from public.profiles where name='Sofía Ar'")
            sql("insert into public.client_comments (team_id,client_id,body,created_by) select team_id,'68700','Dijo que cobra el viernes',id from public.profiles where name='Sofía Ar'")
            sql("""insert into public.crm_clients (team_id,brand,client_id,name,country,reg,status,status_group,crm_agent) select team_id,'Novara Markets','68700','Marta Gomez','Mexico','2026-11-17 10:00','New','new','Sofía Ar' from public.profiles where name='Sofía Ar'""")
            sql("""with p as (insert into public.processors (team_id,name,countries) select team_id,'PagoMX',array['México'] from public.profiles where name='Sofía Ar' returning id,team_id)
                   insert into public.methods (processor_id,team_id,name,kind,country,note) select p.id,p.team_id,'OXXO','efectivo','México','Paga en cualquier OXXO con el código' from p""")
            sql("update public.crm_clients set aff='88843', camp='Finvera AI' where client_id='68700'")
            await A2.evaluate("Promise.all([kwLoad(true),bkLoad(true),crmLoad(true)]).then(()=>{fichaCache.clear();dockSync()})"); await Nv.wait_for_timeout(2500)
            DKT = "(document.getElementById('vitalis-dock')||{shadowRoot:{textContent:''}}).shadowRoot.textContent"
            # de la de prueba a la oficial (15/12/2026): agrandar la ficha y apagar Almendra desde el ícono
            bw = "document.getElementById('vitalis-dock').shadowRoot.getElementById('box').getBoundingClientRect().width"
            w0 = await Nv.evaluate(bw); await Nv.locator('#vitalis-dock #dbig').click(); await Nv.wait_for_timeout(300); w1 = await Nv.evaluate(bw)
            ok(w1 > w0 + 150 and await Nv.locator('#vitalis-dock #dbig').inner_text() == 'achicar', f'la mini ficha se agranda con un botón ({w0} → {w1})')
            await Nv.screenshot(path=OUT / 'ext_dock_grande.png'); await Nv.locator('#vitalis-dock #dbig').click(); await Nv.wait_for_timeout(300); await Nv.screenshot(path=OUT / 'ext_dock_normal.png'); await Nv.locator('#vitalis-dock #dbig').click(); await Nv.wait_for_timeout(300)
            await Nv.locator('#vitalis-dock #dbig').click(); await Nv.wait_for_timeout(200)
            await sw.evaluate("chrome.storage.local.set({almOn:false})")
            almc = lambda k: "window.postMessage({type:'ftd-agenda-social',v:1,card:{k:'%s',kind:'so',title:'Almendra · mal codificado',id:'lead 99',kw:'x',btns:[['close','Ok',1]]}},'*')" % k
            await A2.evaluate(almc('alm:cl:99')); await Nv.wait_for_timeout(1200)
            ok(not any(x['k'] == 'alm:cl:99' for x in await sw.evaluate('liveNow()')), 'Almendra apagada desde el ícono: sus tarjetas no salen')
            await sw.evaluate("chrome.storage.local.set({almOn:true})")
            await A2.evaluate(almc('alm:cl:98')); await Nv.wait_for_timeout(1200)
            ok(any(x['k'] == 'alm:cl:98' for x in await sw.evaluate('liveNow()')), 'y prendida, sí')
            await sw.evaluate("dismiss('alm:cl:98')")
            t = await Nv.evaluate(DKT)
            ok('68700' in t and 'Marta Gomez' not in t and 'Montevideo' not in t and 'cobra el viernes' not in t and 'New: llamalo ya' in t and 'Comentario' not in t and 'Depósito' not in t, f'la mini ficha muestra al cliente y su status, sin palabra clave, comentarios, comentario para el CRM ni depósito (el dueño, 27/11/2026) ({t[:300]!r})')
            ok('campaña' in t.lower() and 'afiliador' in t.lower() and '88843' in t and 'Finvera AI' in t and 'México' in t and 'Todavía no sabemos' in t, f'y su campaña: afiliador · campaña · país, sin mínimo ni anuncio todavía ({t[:300]!r})')
            await Nv.locator('#vitalis-dock [data-ce]').click(); await Nv.wait_for_timeout(300)
            await Nv.locator('#vitalis-dock #cmin').fill('250 USD'); await Nv.locator('#vitalis-dock #cad').fill('Invertí con IA desde 250 USD')
            await Nv.locator('#vitalis-dock [data-cs]').click(); await Nv.wait_for_timeout(2500)
            r = sql("select min_amount, ad_text from public.campaign_info where aff='88843' and camp='Finvera AI' and country='México'")
            ok(len(r) == 1 and r[0]['min_amount'] == '250 USD' and r[0]['ad_text'] == 'Invertí con IA desde 250 USD', f'el monto mínimo y el anuncio se escriben desde la mini ficha y quedan en campaign_info ({r})')
            t = await Nv.evaluate(DKT)
            ok('mínimo 250 usd' in t.lower() and 'Invertí con IA' in t and 'editar' in t.lower(), f'y se ven en la mini ficha ({t[:300]!r})')
            await Nv.screenshot(path=OUT / 'x3d_mini_ficha_campana.png')
            # las guías del knowledgebase de su país, en la mini ficha (1/12/2026: la guía donde se trabaja)
            sql("""insert into public.kb_articles (team_id,title,body,published,bk) select team_id,'Cómo pagar en OXXO','<p>paso a paso</p>',true,'[{"t":"metodo","n":"OXXO","c":"México"}]'::jsonb from public.profiles where name='Sofía Ar'""")
            await A2.evaluate("kbLoad(true).then(()=>{fichaCache.clear();dockSync()})"); await Nv.wait_for_timeout(2500)
            t = await Nv.evaluate(DKT)
            ok('guías de México' in t and 'Cómo pagar en OXXO' in t, f'la mini ficha muestra las guías del knowledgebase del país del cliente ({t[-200:]!r})')
            await Nv.locator('#vitalis-dock [data-a=kb]').first.click(); await Nv.wait_for_timeout(1500)
            ok(await A2.evaluate("cur==='kb'"), 'tocar la guía la abre en Vitalis')
            await A2.evaluate("go('home')")
            nx = await Nv.locator('#vitalis-dock #nx').inner_text()
            ok('Siguiente' in nx and '555004' in nx and 'En New: llamalo ya' in nx and 'Copiar ID' in nx, f'abajo, el siguiente new con su porqué ({nx!r})')
            # la entrada se marcó sola con la primera llamada (los toques de antes): la mini ficha ya ofrece los descansos
            ok(await A2.evaluate("(()=>{const t=turnos[todayS()];return !!(t&&t.in&&!t.out)})()"), 'la entrada se marcó sola con la primera llamada en el CRM')
            await Nv.wait_for_timeout(500)
            ok(await Nv.locator('#vitalis-dock [data-t]').count() == 3, 'con la entrada marcada: Baño, 10 min y 30 min')
            await Nv.screenshot(path=OUT / 'x3b_mini_ficha.png')
            await Nv.locator('#vitalis-dock [data-t=bano]').click(); await Nv.wait_for_timeout(1800)
            ok(await A2.evaluate("(b=>b&&b.k===0)(breakAbierto(openTurno()))") and 'Baño' in await Nv.locator('#vitalis-dock #tu').inner_text() and 'Volví' in await Nv.locator('#vitalis-dock #tu').inner_text(), 'Baño desde el CRM: Vitalis lo marca y la ficha cuenta el tiempo')
            await Nv.locator('#vitalis-dock [data-t=vuelta]').click(); await Nv.wait_for_timeout(1800)
            ok(await A2.evaluate("!breakAbierto(openTurno())") and await Nv.locator('#vitalis-dock [data-t]').count() == 3, 'y Volví lo cierra')
            await ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin='https://crmnovaramarkets.com')
            await Nv.bring_to_front()
            await Nv.locator('#vitalis-dock [data-cp]').click(); await Nv.wait_for_timeout(400)
            ok(await Nv.evaluate("navigator.clipboard.readText()") == '555004', 'Copiar ID copia el del siguiente')
            # se minimiza (en todas las pestañas) y lo escrito no se pierde
            await Nv.locator('#vitalis-dock #dmin').click(); await Nv.wait_for_timeout(300)
            ok(await Nv.locator('#vitalis-dock #pill').is_visible() and not await Nv.locator('#vitalis-dock #box').is_visible() and '68700' in await Nv.locator('#vitalis-dock #pill').inner_text(), 'se minimiza a una pastilla con el cliente')
            await Nv.screenshot(path=OUT / 'x3c_mini_ficha_min.png')
            await Nv.locator('#vitalis-dock #pill').click(); await Nv.wait_for_timeout(300)
            # Vitalis tapado: la mini ficha no muestra datos del cliente
            await A2.evaluate("lockNow()"); await Nv.wait_for_timeout(1500)
            t = await Nv.evaluate(DKT)
            ok('tapado' in t and 'Finvera' not in t and '68700' not in t, 'con Vitalis tapado, la mini ficha no muestra al cliente')
            await A2.evaluate("unlock()"); await Nv.wait_for_timeout(1500)
            ok('Finvera' in await Nv.evaluate(DKT), 'y vuelve al destaparlo')
            await A2.evaluate("crmLoad(true)"); await A2.evaluate("go('inicio')")
            await Nv.locator('#vitalis-dock #dmin').click(); await Nv.wait_for_timeout(200)
            # la ficha como en el CRM real: un componente <client-card> con shadow DOM, en un cajón que entra de costado (sin cambios en la página
            # al terminar de llegar), con el texto con sangría y el ícono de Material escrito como texto ("radio_button_checked")
            await Nv.evaluate('''()=>{const ov=document.createElement('div');ov.className='cdk-overlay-container';ov.id='drw2';ov.style.cssText='position:fixed;top:0;left:120%;width:460px;height:100%;background:#fff;z-index:5';
              const cc=document.createElement('client-card');ov.appendChild(cc);const sr=cc.attachShadow({mode:'open'});const ind='\\n'+' '.repeat(30);
              sr.innerHTML=`<mat-card-header><div class=inner-container><app-title><h1><span class=app-title-content-wrap><app-title-content><app-online-indicator><i class=material-icons>radio_button_checked</i></app-online-indicator><span class=user-name-group><span class=user-name>${ind}María Del Carmen Soto Ramos${ind}</span></span></app-title-content></span></h1><app-title-sub-content class=app-title-sub-content><span class=user-id> ID 70759 </span></app-title-sub-content></app-title></div></mat-card-header>
                <p>Server: Stock</p><div><app-button class=voip-button><button class=mdc-button><span class=mdc-button__label><span><span>Omega - 9944418</span></span></span></button></app-button> <app-button class=voip-button><button class=mdc-button><span class=mdc-button__label><span><span>Gizat - 1371</span></span></span></button></app-button> <app-button class=voip-button><button class=mdc-button><span class=mdc-button__label><span><span>Voiso LATAM - 3262</span></span></span></button></app-button></div>`;
              document.body.appendChild(ov);setTimeout(()=>{ov.style.left='auto';ov.style.right='0'},1500)}''')
            await Nv.wait_for_timeout(5000)
            ok(await A2.evaluate("curCl&&curCl.id") == '70759', f'la ficha del CRM real (adentro de un componente con shadow DOM, en un cajón que entra de costado): la toma ({await A2.evaluate("curCl&&curCl.id")})')
            ok('70759' in await Nv.evaluate(DKT), 'y la mini ficha muestra a ese cliente')
            ok(await A2.evaluate("curCl&&curCl.name") == '', f'sin el nombre (no se guardan nombres de clientes) ({await A2.evaluate("curCl&&curCl.name")!r})')
            # el orden de llamada (14/12/2026): Omega, Omega, Voiso, Gizat. Solo el que toca, con un borde finito; se apaga desde el ícono (lineOrder)
            LOJ = "()=>[...document.querySelector('#drw2 client-card').shadowRoot.querySelectorAll('button')].map(b=>b.style.outline?1:0)"
            ok(await Nv.evaluate(LOJ) == [1, 0, 0], f'sin llamadas, solo Omega tiene el borde ({await Nv.evaluate(LOJ)})')
            await sw.evaluate("chrome.storage.local.get('commsSeen').then(r=>{const c=r.commsSeen||{};c['70759']={at:Date.now(),c:[['2026-11-02 10:00','omega',30,'','c'],['2026-11-02 11:00','omega',30,'','c'],['2026-11-03 10:00','voiso',30,'','c'],['2026-11-04 10:00','gizat',30,'','c']]};return chrome.storage.local.set({commsSeen:c})})"); await Nv.wait_for_timeout(2600)
            ok(await Nv.evaluate(LOJ) == [1, 0, 0], f'las llamadas viejas del historial (de cualquier agente) no cuentan: arranca en Omega ({await Nv.evaluate(LOJ)})')
            await sw.evaluate("chrome.storage.local.set({lineOrder:false})"); await Nv.wait_for_timeout(600)
            ok(await Nv.evaluate(LOJ) == [0, 0, 0], f'apagado desde el ícono, los botones quedan como en el CRM ({await Nv.evaluate(LOJ)})')
            await sw.evaluate("chrome.storage.local.set({lineOrder:true})"); await Nv.wait_for_timeout(600)
            ok(await Nv.evaluate(LOJ) == [1, 0, 0], 'y al prenderlo vuelve')
            await Nv.locator('#drw2 client-card button >> nth=0').click(); await Nv.wait_for_timeout(2500)
            ok(sql("select count(*)::int n from public.calls where client_id='70759' and line='omega'")[0]['n'] == 1, 'el toque en Omega adentro de la ficha cuenta la llamada')
            ok(await Nv.evaluate(LOJ) == [1, 0, 0], f'después de la 1ª, la 2ª también es Omega ({await Nv.evaluate(LOJ)})')
            await Nv.locator('#drw2 client-card button >> nth=0').click(); await Nv.wait_for_timeout(800)
            ok(await Nv.evaluate(LOJ) == [0, 0, 1], f'después de dos Omega, toca Voiso ({await Nv.evaluate(LOJ)})')
            await Nv.wait_for_timeout(1000); await Nv.locator('#drw2 client-card button >> nth=2').click(); await Nv.wait_for_timeout(800)
            ok(await Nv.evaluate(LOJ) == [0, 1, 0], f'después de Voiso, toca Gizat ({await Nv.evaluate(LOJ)})')
            await Nv.wait_for_timeout(1000); await Nv.locator('#drw2 client-card button >> nth=1').click(); await Nv.wait_for_timeout(800)
            ok(await Nv.evaluate(LOJ) == [0, 0, 0], f'después de Gizat, ninguno ({await Nv.evaluate(LOJ)})')
            lt = await sw.evaluate("chrome.storage.local.get('lineTaps').then(r=>(r.lineTaps||{})['70759']||[])")
            ok(len(lt) == 4, f'los toques quedan guardados para las otras pestañas y al recargar ({len(lt)})')
            # pasar al cliente siguiente con las flechas del cajón: cambia solo lo de adentro del componente
            await Nv.evaluate('''()=>{const sr=document.querySelector('#drw2 client-card').shadowRoot;sr.querySelector('.user-id').textContent=' ID 70760 ';sr.querySelector('.user-name').textContent='Pedro Siguiente'}''')
            await A2.wait_for_function("curCl&&curCl.id==='70760'", timeout=4000)
            ok(await A2.evaluate("curCl.id") == '70760', 'al pasar al cliente siguiente adentro del cajón, cambia enseguida')
            # el historial de llamadas de la ficha: una tabla con "Omega" en una celda no es un botón para llamar
            await Nv.evaluate('''()=>{const g=document.createElement('div');g.id='hist';g.setAttribute('role','grid');g.innerHTML='<div role=row><div role=gridcell class=ag-cell><span class=ag-cell-value>Omega</span></div><div role=gridcell class=ag-cell><span class=ag-cell-value>00:01:10</span></div></div>';document.getElementById('drw2').appendChild(g)}''')
            await Nv.click('#hist .ag-cell-value >> text=Omega'); await Nv.wait_for_timeout(2500)
            ok(sql("select count(*)::int n from public.calls where line='omega' and client_id in ('70759','70760')")[0]['n'] == 1, 'tocar una fila del historial de llamadas no cuenta como llamada')
            # el historial de llamadas de la ficha dice la duración real de cada llamada (el dueño, 30/11/2026: "que todo salga del CRM"): la extensión la lee y la pega al toque
            await Nv.evaluate('''()=>{const g=document.getElementById('hist');const d=new Date(),p=n=>String(n).padStart(2,'0'),dt=`${p(d.getDate())}/${p(d.getMonth()+1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
              const row=(who,ln,dur,res)=>`<div role=row><div role=gridcell class=ag-cell>Phone</div><div role=gridcell class=ag-cell>${who}</div><div role=gridcell class=ag-cell>ManualCall</div><div role=gridcell class=ag-cell>${dt}</div><div role=gridcell class=ag-cell>${ln}</div><div role=gridcell class=ag-cell>Actual Call Duration: ${dur} ${res}</div></div>`;
              g.insertAdjacentHTML('beforeend',row('Sofia Ar','Voiso','00:00:25','Hang Up')+row('Sofia Ar','Omega','00:03:10','Hang Up')+row('Sofia Ar','Voice Spin','00:00:40','No Answer')+row('Mateo He','Gizat','00:09:00','Hang Up'))}''')
            await Nv.wait_for_timeout(4000)
            cl = sql("select line, dur, res from public.calls where client_id='70760' order by line")
            ok([(x['line'], x['dur'], x['res']) for x in cl] == [('omega', 190, 'Hang Up'), ('voicespin', 40, 'No Answer'), ('voiso', 25, 'Hang Up')], f'las llamadas del historial de la ficha entran con su duración real (solo las de Sofía; la de Mateo no) ({cl})')
            ok(sql("select dur from public.calls where client_id='70759' and line='omega'")[0]['dur'] is None, 'el toque de antes, sin fila del historial, sigue sin duración')
            # Almendra lee la ficha (14/12/2026): el status interno (NA - DAY4), el KYC y las llamadas de Communications de cualquier agente, sin nombres
            await Nv.evaluate('''()=>{const sr=document.querySelector('#drw2 client-card').shadowRoot;const d=document.createElement('div');d.className='si';
              d.innerHTML='<div class=fld><label>Internal Sales Status</label><select><option>New</option><option selected>NA - DAY4</option><option>Call Again</option></select></div><div class=kv><span>KYC Status:</span><span class=badge>No Kyc</span></div>';sr.appendChild(d)}''')
            await A2.wait_for_function("curCl&&curCl.info&&curCl.info.st==='NA - DAY4'", timeout=8000)
            fi = await A2.evaluate("JSON.stringify(curCl.info)")
            ok('"kyc":"No Kyc"' in fi and fi.count('"c"]') >= 3 and 'Mateo' not in fi and 'Sofia' not in fi, f'Almendra recibe el status, el KYC y las llamadas de Communications (de todos, sin nombres) ({fi[:300]})')
            # solo avisa lo mal codificado (el dueño, 15/12/2026): DAY4 con llamadas solo de hoy puede tener páginas sin ver: no se avisa
            ok(await A2.evaluate("almFichaVer(curCl.info,curCl.id).length===0"), 'Almendra no avisa lo que no puede asegurar (pudo faltar una página)')
            await Nv.wait_for_timeout(2500)
            ok(await Nv.locator('#ftd-agenda-overlay .card[data-k^="alm:cl:"]').count() == 0, 'sin nada mal codificado, no hay mensaje en el CRM')
            v = await A2.evaluate("""()=>{const d=n=>addDays(todayS(),-n)+' 10:0'+n,c=n=>[d(n),'omega',5,'no answer','c'];
              const atr=almFichaVer({st:'NA - DAY1',cm:[c(3),c(2),c(1)]},'1'),bien=almFichaVer({st:'NA - DAY3',cm:[c(3),c(2),c(1)]},'1'),
                ade=almFichaVer({st:'NA - DAY5',cm:[c(2),c(1)]},'1'),sinDay=almFichaVer({st:'Call Again',cm:[c(3),c(2),c(1)]},'1'),
                noa=almFichaVer({st:'No Answer',cm:[c(3),c(2),c(1)]},'1'),na2=almFichaVer({st:'NA-2',cm:[c(2),c(1)]},'1'),na5=almFichaVer({st:'NA-5',cm:[c(7),c(6),c(5),c(4),c(3),c(2),c(1)]},'1');
              return JSON.stringify({a:atr.map(x=>x.k+x.n),b:bien.length,e:ade.length,s:sinDay.length,t:atr[0]&&atr[0].t,noa:noa.map(x=>x.t),na2:na2.length,na5:na5.length})}""")
            ok('"a":["atras3"]' in v and '"b":0' in v and '"e":0' in v and '"s":0' in v and 'estar en NA-3' in v and '"na2":0' in v and '"na5":0' in v and 'No Answer\\": tendría que estar en NA-3' in v, f'llamado 3 días y en NA - DAY1: mal codificado; lo que cuadra o no se puede saber, nada ({v})')
            await A2.evaluate("""()=>{const d=n=>addDays(todayS(),-n)+' 10:0'+n,c=n=>[d(n),'omega',5,'no answer','c'];almFichaCrm({id:curCl.id,info:{st:'NA - DAY1',cm:[c(3),c(2),c(1)]}})}""")
            await Nv.wait_for_timeout(2500)
            ok(await Nv.locator('#ftd-agenda-overlay .card[data-k^="alm:cl:"]').count() == 1, 'Almendra lo dice como mensaje en el CRM')
            await A2.evaluate("postTop({type:'ftd-agenda-social-close',v:1,k:'alm:cl:'+curCl.id})"); await Nv.wait_for_timeout(800)
            # la campaña desde la ficha del CRM (el dueño, 30/11/2026): afiliador · campaña · país como etiqueta y valor adentro del componente
            await Nv.evaluate('''()=>{const sr=document.querySelector('#drw2 client-card').shadowRoot;const d=document.createElement('div');d.className='fi-info';
              d.innerHTML='<div class=kv><span class=lbl>Affiliate</span><span class=val>100414</span></div><div class=kv><span class=lbl>Campaign</span><span class=val>Lusida Phianzaduria</span></div><div class=kv><span class=lbl>Country</span><span class=val>Mexico</span></div>';sr.appendChild(d)}''')
            await A2.wait_for_function("curCl&&curCl.info&&curCl.info.aff==='100414'", timeout=6000)
            ok(await A2.evaluate("JSON.stringify({aff:curCl.info.aff,camp:curCl.info.camp,country:curCl.info.country})") == '{"aff":"100414","camp":"Lusida Phianzaduria","country":"Mexico"}', f'Vitalis recibe afiliador · campaña · país leídos de la ficha ({await A2.evaluate("JSON.stringify(curCl.info)")})')
            await Nv.wait_for_timeout(1500)
            dkt = await Nv.evaluate(DKT)
            ok('100414' in dkt and 'Lusida Phianzaduria' in dkt and 'status' not in dkt.lower().split('campaña')[0], f'la mini ficha muestra esa campaña aunque Vitalis no conozca al cliente, y ya no dice el status ({dkt[:200]!r})')
            ok('baño' in dkt and 'Baño' not in dkt, 'baño en minúscula')
            # agendar desde la mini ficha: Vitalis abre el modal de agendar en dos toques
            await Nv.locator('#vitalis-dock [data-a=agendar]').dispatch_event('click'); await Nv.wait_for_timeout(1500)
            ok(await A2.evaluate("!!document.querySelector('.mbox') && document.querySelector('.mbox').textContent.includes('70760')"), 'el botón agendar de la mini ficha abre en Vitalis el modal de agendar de ese cliente')
            await A2.keyboard.press('Escape'); await A2.wait_for_timeout(300); await Nv.bring_to_front() # agendar trajo al frente a Vitalis; el CRM vuelve adelante
            await Nv.evaluate("document.getElementById('drw2').remove()")
            # el ID en una tabla de datos ("ID" en una celda y el número en la de al lado) y el "ID" puesto por el estilo
            await Nv.evaluate("document.getElementById('fic').innerHTML='<table class=desc><tr><th>Name</th><td>Rosa Prueba</td></tr><tr><th>ID</th><td>68801</td><th>Server</th><td>Stock</td></tr></table><div class=calls><button>Omega - 9944418</button></div>'")
            await A2.wait_for_function("curCl&&curCl.id==='68801'", timeout=4000)
            ok(True, 'el ID en una tabla de datos de la ficha')
            await Nv.evaluate("document.getElementById('fic').innerHTML='<style>.uidb::before{content:\"ID \"}</style><div class=hd><b>Pedro Prueba</b><div class=uidb>68902</div></div><div class=calls><button>Gizat - 1371</button></div>'")
            await A2.wait_for_function("curCl&&curCl.id==='68902'", timeout=4000)
            ok(await A2.evaluate("curCl.id") == '68902', 'y el "ID" puesto por el estilo')
            # la campaña de la lista (el dueño, 2/12/2026: "dentro de las pestañas dice Affiliate y User Source"): la ficha no la dice; la fila de la lista sí
            await Nv.evaluate("()=>{const t=document.createElement('table');t.id='riList';t.innerHTML='<thead><tr><th>User ID</th><th>Country</th><th>Full Name</th><th>Affiliate</th><th>User Source</th></tr></thead><tbody><tr><td>68990</td><td>Chile</td><td>Viviana Prueba</td><td>95841</td><td>Kumbre Prentumbre</td></tr><tr><td>68991</td><td>Mexico</td><td>Rolando Prueba</td><td>108148</td><td>Trade ai</td></tr></tbody>';document.body.appendChild(t)}")
            await Nv.wait_for_timeout(2500)
            fic_old = await Nv.evaluate("document.getElementById('fic').innerHTML")
            await Nv.evaluate("document.getElementById('fic').innerHTML='<div class=hd><b>Viviana Prueba</b><div>ID 68990</div></div><div class=calls><button>Omega - 9944418</button></div>'")
            try:
                await A2.wait_for_function("curCl&&curCl.id==='68990'&&curCl.info&&curCl.info.camp==='Kumbre Prentumbre'", timeout=8000)
            except Exception:
                pass
            ok(await A2.evaluate("JSON.stringify(curCl&&curCl.info)") == '{"aff":"95841","camp":"Kumbre Prentumbre","country":"Chile"}', f'la ficha no dice la campaña: la toma de la fila de la lista (Affiliate y User Source) ({await A2.evaluate("JSON.stringify(curCl&&curCl.info)")})')
            await Nv.wait_for_timeout(1500)
            ok('Kumbre Prentumbre' in await Nv.evaluate(DKT), 'y la mini ficha la muestra')
            await Nv.evaluate("document.getElementById('riList').remove()")
            await Nv.evaluate("h=>{document.getElementById('fic').innerHTML=h}", fic_old)
            await A2.wait_for_function("curCl&&curCl.id==='68902'", timeout=6000)
            # se cierra la ficha: no vuelve a la vieja escondida ni al de la dirección vieja
            await Nv.evaluate("document.getElementById('fic').remove()"); await Nv.wait_for_timeout(2200)
            ok(await A2.evaluate("curCl.id") == '68902', f'al cerrar la ficha queda el último (no la vieja escondida ni el de la dirección vieja) ({await A2.evaluate("curCl.id")})')
            # sin encontrar el ID de una ficha con botones: el CRM ofrece copiar un diagnóstico sin datos del cliente
            await Nv.evaluate("()=>{const d=document.createElement('div');d.id='fic';d.innerHTML='<div class=hd><b>Juan Raro</b><div>Ref 12</div></div><div class=calls><button>Voiso LATAM - 3262</button></div>';document.body.prepend(d)}"); await Nv.wait_for_timeout(4500)
            pill = await Nv.evaluate("(document.getElementById('vitalis-cur-pill')||{shadowRoot:{textContent:''}}).shadowRoot.textContent")
            ok('no encuentro el ID' in pill and 'Copiar diagnóstico' in pill, f'si no encuentra el ID de la ficha, ofrece copiar un diagnóstico ({pill!r})')
            try:
                await ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin='https://crmnovaramarkets.com')
                await Nv.evaluate("document.getElementById('vitalis-cur-pill').shadowRoot.querySelector('button').click()"); await Nv.wait_for_timeout(500)
                dg = await Nv.evaluate("navigator.clipboard.readText()")
            except Exception as e:
                dg = f'ERR {e}'
            ok('Voiso' in dg and 'calls' in dg and 'Juan' not in dg and 'Raro' not in dg and 'xxxx' in dg, f'el diagnóstico tiene la forma de la ficha y ningún dato del cliente ({dg[:160]!r})')
            await Nv.evaluate("()=>{document.getElementById('fic').remove();document.getElementById('oldDrw').remove();history.replaceState(null,'',location.pathname);document.getElementById('vitalis-cur-pill')&&document.getElementById('vitalis-cur-pill').remove()}"); await Nv.wait_for_timeout(800)
            # una pestaña con "Status" (el de registro) y "Sales Status": vale el de venta; el CRM en español es el mismo status.
            # Una tabla de transacciones (Success, TimeOut…) no es una lista de clientes: no entra nadie ni pide diagnóstico
            Nd = await ctx.new_page(); await Nd.goto('https://crmnovaramarkets.com/novara-dos'); Nt = await ctx.new_page(); await Nt.goto('https://crmnovaramarkets.com/novara-trx')
            await Nd.wait_for_timeout(4500)
            st = {x['client_id']: x['status'] for x in sql("select client_id, status from public.crm_clients where client_id like '8802%' or client_id like '8803%'")}
            ok(st == {'880201': 'New', '880202': 'Talking', '880203': 'New'}, f'con "Status" de registro y "Sales Status", vale el de venta, y "Hablando"/"Nuevo" son Talking/New ({st})')
            # aunque no cambien, los que se ven se vuelven a mandar (al recargar, y cada 20 min): así Vitalis sabe que se siguen viendo
            sql("update public.crm_clients set last_seen = now() - interval '3 hours' where client_id like '8802%'")
            await Nd.reload(); await Nd.wait_for_timeout(4500)
            fr = sql("select count(*)::int c from public.crm_clients where client_id like '8802%' and last_seen > now() - interval '1 minute'")[0]['c']
            ok(fr == 3, f'los que se ven se vuelven a mandar aunque no cambien: last_seen al día ({fr} de 3)')
            ok(await Nt.locator('#ftd-crm-button').count() == 0, 'la tabla de transacciones no es una lista de clientes (ni pide diagnóstico)')
            await Nd.close(); await Nt.close()
            # al actualizar la extensión, la copia nueva entra en la pestaña abierta y la vieja se apaga (sin recargar el CRM)
            await sw.evaluate("chrome.tabs.query({url:'https://crmnovaramarkets.com/novara'}).then(([t])=>chrome.scripting.executeScript({target:{tabId:t.id,allFrames:true},files:['crm.js']}))"); await Nv.wait_for_timeout(1500)
            ok(await Nv.locator('#ftd-crm-button').count() == 1, 'al actualizar, la copia nueva reemplaza a la vieja: un solo panel')
            await Nv.evaluate("()=>{const td=[...document.querySelectorAll('.dx-data-row td')].find(t=>t.textContent==='NA - DAY2');td.textContent='New'}"); await Nv.wait_for_timeout(3000)
            ok(sql("select status_group g from public.crm_clients where client_id='880102'")[0]['g'] == 'new', 'y sigue mandando lo que ve (un New que aparece entra)')
            # si la tabla cambia y no leo las filas, el panel ofrece copiar un diagnóstico sin datos de clientes
            await Nv.evaluate("()=>document.querySelectorAll('.dx-datagrid-rowsview .dx-data-row').forEach(r=>{r.querySelectorAll('td').forEach(c=>c.removeAttribute('role'));r.insertAdjacentHTML('beforeend','<td>a</td><td>b</td><td>c</td>')})"); await Nv.wait_for_timeout(1500)
            ok(await nvp.locator('[data-diag]').count() == 1 and 'no leo las filas' in await nvp.locator('#wids').inner_text(), 'si la tabla cambia y no leo las filas, el panel ofrece copiar un diagnóstico')
            await Nv.screenshot(path=OUT / 'x2d_crm_diagnostico.png')
            await Nv.close()
            # se actualiza solo la pestaña que elegís; esa avisa de los new y Vitalis abre la ficha cuando volvés
            await sw.evaluate("chrome.storage.local.set({stationHours:{days:[0,1,2,3,4,5,6],from:0,to:1440}})")  # en la prueba, horario (fuera de horario no se actualiza)
            cpn = C.locator('#ftd-crm-button')
            ok('Actualizar esta pestaña' in await cpn.locator('#wbtn').inner_text(), 'ninguna pestaña se actualiza sola hasta que elegís una')
            await cpn.locator('#wbtn').click(); await C.wait_for_timeout(1500)
            ok('se actualiza sola' in (await cpn.locator('#wst').inner_text()).lower() and 'Dejar de actualizar' in await cpn.locator('#wbtn').inner_text(), 'la elegida se actualiza sola')
            await A2.evaluate('document.hasFocus=()=>false')
            await C.evaluate("""() => { document.querySelector('tbody').insertAdjacentHTML('beforeend', '<tr><td>555006</td><td>Rita Nueva</td><td>Chile</td><td>New</td><td>17/11/2026 13:00</td></tr>'); }""")
            await C.wait_for_timeout(3500)
            await A2.evaluate("document.hasFocus=()=>true;dispatchEvent(new Event('focus'))"); await A2.wait_for_timeout(3000)
            fi = await A2.inner_text('#toasts') if await A2.locator('#toasts .toast').count() else ''
            ok(await A2.evaluate("curCl&&curCl.id") == '555006' and 'Entró un new' in fi and '555006' in fi and 'Rita Nueva' not in fi, f'al volver a Vitalis, el new avisa con el ID y queda como cliente actual ({fi[:120]!r})')
            await A2.screenshot(path=OUT / 'x11_aviso_new.png')
            await A2.evaluate("closeToast('ficha')"); await A2.wait_for_timeout(300)
            await A2.evaluate("(()=>{const h=document.getElementById('ftd-agenda-overlay');if(h)h.remove()})()")
            # un Talking que desaparece de la lista que se actualiza: en Vitalis deja de ser new
            await C.evaluate("() => { document.querySelector('tbody').insertAdjacentHTML('afterbegin', '<tr id=tk><td>555007</td><td>Tito Habla</td><td>Peru</td><td>Talking</td><td>17/11/2026 13:10</td></tr>'); }")
            await C.wait_for_timeout(3000)
            ok(sql("select status from public.crm_clients where client_id='555007'")[0]['status'] == 'Talking', 'el Talking llega al registro')
            await C.evaluate("document.getElementById('tk').remove()"); await C.wait_for_timeout(3000)
            ok(sql("select left_new_at from public.crm_clients where client_id='555007'")[0]['left_new_at'] is None, 'recién desaparecido, todavía no (puede ser la lista recargando)')
            await C.wait_for_timeout(11000); await C.evaluate("document.querySelector('h3').textContent='Clients '"); await C.wait_for_timeout(3000)
            ok(sql("select left_new_at from public.crm_clients where client_id='555007'")[0]['left_new_at'] is not None, 'a los 12 s sin aparecer, sale de Talking en Vitalis')
            await A2.evaluate('crmLoad(true)'); await A2.wait_for_timeout(1500)
            ok(await A2.evaluate("!newsOf(null).some(r=>inNew(r)&&r.id==='555007')"), 'y ya no está entre los new')
            await cpn.locator('#wbtn').click(); await C.wait_for_timeout(1000)
            ok(await sw.evaluate("chrome.storage.local.get('watches').then(s=>Object.keys(s.watches||{}).length)") == 0, '"Dejar de actualizar" la libera')
            # aviso de prueba (tarjeta en la pestaña)
            await A2.evaluate("go('config')"); await A2.wait_for_timeout(400)
            await A2.click('[data-act=probarAviso]'); await A2.wait_for_timeout(2500)
            await A2.screenshot(path=OUT / 'x4_aviso.png')
            ok(await A2.evaluate("!!document.getElementById('ftd-agenda-overlay')"), 'el aviso de prueba muestra la tarjeta')
            await A2.evaluate("(()=>{const h=document.getElementById('ftd-agenda-overlay');if(h)h.remove()})()")

            # el team leader pasa las ventas de toda la mesa desde el CRM de Trade24Seven
            await A2.evaluate('sb.auth.signOut()'); await A2.wait_for_timeout(500)
            await A2.reload(); await A2.wait_for_timeout(1800)
            await A2.click('.person:has-text("Matias Me")'); await A2.keyboard.type('0000'); await A2.wait_for_timeout(1500)
            await A2.keyboard.type('2468'); await A2.wait_for_timeout(300); await A2.keyboard.type('2468'); await A2.wait_for_timeout(3000)
            ok(await A2.evaluate("ready&&profile.role==='leader'"), 'entra el team leader')

            st = await sw.evaluate("chrome.storage.local.get('desk')")
            ok(st.get('desk', {}).get('role') == 'leader' and len(st['desk'].get('members', [])) == 13, 'la extensión sabe que es team leader y conoce la mesa')
            G = await ctx.new_page()
            await G.goto('https://crmtrade24seven.com/#/bank-transactions'); await G.wait_for_timeout(3000)
            ok(await G.locator('#vitalis-dock').count() == 0, 'el team leader no tiene la mini ficha (no gestiona clientes)')
            panel = G.locator('#ftd-crm-button')
            r = sql("select client_id, brand, (select name from public.profiles where id=user_id) who from public.sales where client_id like '7770%' order by client_id")
            ok([(x['client_id'], x['who']) for x in r] == [('777001', 'Sofía Ar'), ('777002', 'Mateo He')], f'con la columna Sales Rep se pasan solas, cada una a su vendedor de la mesa, sin tocar nada ({r})')
            fl = sql("select client_id, rep from public.floor_sales where client_id like '7770%' order by client_id")
            ok([(x['client_id'], x['rep']) for x in fl] == [('777003', 'Fulano Externo'), ('777005', 'Mauricio Gomez')], f'los que no son de la mesa van al piso (y Mauricio Gomez no es Mauricio Mo) ({fl})')
            fm = sql("select name from public.profiles where former and name in ('Fulano Externo','Mauricio Gomez')")
            ok(not fm and await A2.locator('#toasts [data-key=formers]').count() == 0, f'y no se crean desvinculados (solo la mesa cuenta para la mesa, 1/12/2026) ({fm})')
            ok(not await panel.locator('#whoRow').is_visible(), 'con Sales Rep no hay "De" para elegir')
            t = await panel.locator('.box').inner_text()
            ok('Se pasan solas' in t and 'Sales Rep' in t and 'desvinculados' in t, f'el panel lo dice ({t!r})')
            ok('Asignar 1 venta sin vendedor' in await panel.locator('#go').inner_text(), 'la que no es de nadie de la mesa queda para asignar')
            await G.screenshot(path=OUT / 'x5_crm_leader.png')
            ok(sql("select count(*)::int c from public.sales where client_id='777004'")[0]['c'] == 0, 'las rechazadas no pasan')
            # "Asignar": va a Vitalis y ahí se elige a quién
            await panel.locator('#go').click(); await G.wait_for_timeout(2500)
            await A2.bring_to_front(); await A2.wait_for_timeout(300)
            ok(await A2.locator('#toasts [data-key=asignar]').count() == 1, 'en Vitalis queda para asignar')
            matias = sql("select id from public.profiles where name='Matias Me'")[0]['id']
            await A2.click('#toasts [data-key=asignar] .btn'); await A2.wait_for_timeout(400)
            await A2.select_option('.mbox [data-an="0"]', matias); await A2.click('.mbox .mf .pri'); await A2.wait_for_timeout(1500)
            r = sql("select (select name from public.profiles where id=user_id) who from public.sales where client_id='777006'")
            ok(len(r) == 1 and r[0]['who'] == 'Matias Me', f'la que no tiene vendedor se asigna a mano desde Vitalis ({r})')
            # una tabla sin columna de vendedor: "De" aparece y por defecto es "Yo"
            G2 = await ctx.new_page()
            await G2.goto('https://crmtrade24seven.com/sinrep'); await G2.wait_for_timeout(3500)
            p2 = G2.locator('#ftd-crm-button')
            ok(await p2.locator('#whoRow').is_visible() and await p2.locator('#who').input_value() == matias, 'sin columna de vendedor: "De" con "Yo" por defecto')
            ok(sql("select count(*)::int c from public.sales where client_id='777101'")[0]['c'] == 0, 'y no se pasan solas')
            await p2.locator('#go').click(); await G2.wait_for_timeout(3000)
            r = sql("select (select name from public.profiles where id=user_id) who from public.sales where client_id='777101'")
            ok(len(r) == 1 and r[0]['who'] == 'Matias Me', f'el botón las pasa a quien está en "De" ({r})')
            await G2.close()

            # social: aviso en la pestaña activa y la respuesta vuelve a Vitalis
            await F.bring_to_front(); await F.wait_for_timeout(500)
            await A2.evaluate('document.hasFocus=()=>false') # en headless todas las pestañas tienen foco: simulo que Vitalis quedó atrás
            sql("insert into public.pings (team_id,from_id,to_id,kind) select p.team_id, p.id, (select id from public.profiles where name='Matias Me'), 'd10' from public.profiles p where p.name='Joaquín Or'")
            await A2.evaluate('socialPoll()'); await F.wait_for_timeout(2500)
            card = F.locator('#ftd-agenda-overlay .card.social')
            ok(await card.count() == 1, 'el pedido social aparece como tarjeta en la pestaña donde estás')
            await F.screenshot(path=OUT / 'x7_social_tarjeta.png')
            await card.locator('[data-a="r:si"]').click(); await F.wait_for_timeout(3000)
            r = sql("select reply, (select name from public.profiles where id=reply_by) who from public.pings where kind='d10'")
            ok(r and r[0]['reply'] == 'si' and r[0]['who'] == 'Matias Me', f'contestar desde la tarjeta responde en Vitalis ({r})')

            # chat: el mensaje aparece como tarjeta en la pestaña activa y "Abrir chat" lleva a Vitalis
            sql("insert into public.messages (chat_id, user_id, body) select c.id, p.id, 'Matias, ¿me pasás el link del CRM?' from public.chats c, public.profiles p where c.kind='team' and p.name='Joaquín Or'")
            await F.bring_to_front(); await A2.evaluate("go('inicio')"); await F.wait_for_timeout(300)
            await A2.evaluate('catchUp(true)'); await F.wait_for_timeout(2500)
            card = F.locator('#ftd-agenda-overlay .card.social:has-text("link del CRM")')
            ok(await card.count() == 1 and 'Toda la mesa' in await card.inner_text(), 'un mensaje del chat aparece como tarjeta donde estés')
            ok('info' in (await card.get_attribute('class')), 'el chat va como normal (celeste)')
            sql("insert into public.messages (chat_id, user_id, body) select c.id, p.id, 'Es urgente' from public.chats c, public.profiles p where c.kind='team' and p.name='Joaquín Or'")
            await A2.evaluate('catchUp(true)'); await F.wait_for_timeout(2500)
            cards = F.locator('#ftd-agenda-overlay .card.social:has-text("Toda la mesa")')
            ok(await cards.count() == 1 and 'Es urgente' in await cards.inner_text(), 'otro mensaje del mismo chat actualiza la misma tarjeta (no se apilan)')
            # un new que Vitalis vio por la estación: la misma tarjeta de cliente nuevo que la de la pestaña vigilada
            await A2.evaluate("extSocial({k:'crm:id:990077',v:'990077',lvl:'imp',title:'Cliente nuevo en el CRM',id:'990077',kw:'Por la estación',meta:'Chile · entró 10:00',btns:[['crm','Ver en el CRM',1],['close','Ok']]})"); await F.wait_for_timeout(1500)
            nc = F.locator('#ftd-agenda-overlay .card.crm:has-text("990077")')
            ok(await nc.count() == 1 and 'Ver en el CRM' in await nc.inner_text(), 'un new que Vitalis vio por la estación llega como tarjeta de cliente nuevo')
            await F.screenshot(path=OUT / 'x7b_new_estacion.png')
            await nc.locator('.x').click(); await F.wait_for_timeout(700)
            await F.screenshot(path=OUT / 'x8_chat_tarjeta.png')
            await cards.locator('[data-a=open]').click(); await F.wait_for_timeout(2500)
            ok(await A2.evaluate("cur") == 'chat' and 'Es urgente' in await A2.inner_text('#chMsgs'), '"Abrir chat" abre Vitalis en ese chat')
            # tarea nueva: tarjeta en la pestaña activa y "Ya la hice" la marca en Vitalis
            sql("insert into public.tasks (team_id, created_by, what, campaigns, status) select team_id, id, 'Repasar', array['Google ES'], 'No answer' from public.profiles where name='Sofía Ar'")
            sql("insert into public.task_people (task_id, user_id) select t.id, p.id from public.tasks t, public.profiles p where p.name='Matias Me'")
            await F.bring_to_front(); await A2.evaluate("go('inicio')")
            await A2.evaluate('catchUp(true)'); await F.wait_for_timeout(2500)
            card = F.locator('#ftd-agenda-overlay .card.social:has-text("Tarea nueva")')
            ok(await card.count() == 1 and 'Google ES' in await card.inner_text(), 'una tarea nueva aparece como tarjeta donde estés')
            ok('imp' in (await card.get_attribute('class')), 'la tarea va como importante (naranja)')
            await F.screenshot(path=OUT / 'x9_tarea_tarjeta.png')
            await card.locator('[data-a="r:done"]').click(); await F.wait_for_timeout(2500)
            ok(sql("select done_at is not null d from public.task_people")[0]['d'], '"Ya la hice" desde la tarjeta la marca hecha en Vitalis')
            # en Voiso (el softphone) no aparece la tarjeta: espera a la próxima pestaña
            Vo = await ctx.new_page(); await Vo.goto('https://cc-dal01.voiso.com/agent_workspace'); await Vo.wait_for_timeout(800)
            await Vo.bring_to_front(); await Vo.wait_for_timeout(300)
            sql("insert into public.messages (chat_id, user_id, body) select c.id, p.id, 'no podrías tener campañas' from public.chats c, public.profiles p where c.kind='team' and p.name='Joaquín Or'")
            await A2.evaluate('catchUp(true)'); await Vo.wait_for_timeout(2500)
            ok(not await Vo.evaluate("!!document.getElementById('ftd-agenda-overlay')"), 'en Voiso no aparece la tarjeta')
            await Vo.screenshot(path=OUT / 'x10_voiso_sin_tarjeta.png')
            await F.bring_to_front(); await F.wait_for_timeout(1500)
            ok(await F.locator('#ftd-agenda-overlay .card.social:has-text("campañas")').count() == 1, 'y aparece al pasar a otra pestaña')
            await Vo.close()

            # los avisos quedan hasta que los cierres: sincronizar con Vitalis no los saca; los mensajes del chat sí se van solos
            sql("insert into public.tasks (team_id, created_by, what, campaigns, status) select team_id, id, 'Llamar news', array['Meta CL'], 'New' from public.profiles where name='Sofía Ar'")
            sql("insert into public.task_people (task_id, user_id) select t.id, p.id from public.tasks t, public.profiles p where p.name='Matias Me' and t.what='Llamar news'")
            await A2.evaluate('catchUp(true)'); await F.wait_for_timeout(2500)
            tcard = F.locator('#ftd-agenda-overlay .card.social:has-text("Meta CL")')
            ok(await tcard.count() == 1, 'otra tarea: su tarjeta aparece')
            await sw.evaluate("alertCard({k:'crm:t1',kind:'crm',title:'Cliente nuevo en el CRM',id:'990001',kw:'Prueba Nueva',meta:'Chile',btns:[['crm','Ver en el CRM',1],['close','Ok']]},null)")
            await A2.evaluate("extSig='';syncExt()"); await F.wait_for_timeout(1500)
            await A2.evaluate("extSig='';syncExt()"); await F.wait_for_timeout(1500)
            ok(await tcard.count() == 1 and await F.locator('#ftd-agenda-overlay .card.crm:has-text("990001")').count() == 1, 'sincronizar con Vitalis no saca las tarjetas de tareas ni de clientes nuevos')
            await F.mouse.move(20, 700) # con el mouse encima la tarjeta espera
            await F.wait_for_timeout(7500)
            ok(await F.locator('#ftd-agenda-overlay .card.social:has-text("campañas")').count() == 0, 'el mensaje del chat se va solo a los segundos')
            ok(await tcard.count() == 1 and await F.locator('#ftd-agenda-overlay .card.crm:has-text("990001")').count() == 1, 'la tarea y el cliente nuevo siguen ahí hasta que los cierres')
            F2 = await ctx.new_page(); await F2.goto('https://example.test/otra'); await F2.bring_to_front(); await F2.wait_for_timeout(1500)
            nl = await sw.evaluate("liveNow().then(l=>l.length)")
            ok(nl >= 2 and await F2.locator('#ftd-agenda-overlay .card').count() == nl and await F2.locator('#ftd-agenda-overlay .card:has-text("campañas")').count() == 0, f'y te siguen a la pestaña que abras, sin el mensaje del chat ({nl})')
            for _ in range(nl):
                await F2.locator('#ftd-agenda-overlay .card .x').first.click(); await F2.wait_for_timeout(700)
            ok(await sw.evaluate("liveNow().then(l=>l.length)") == 0, 'al cerrarlas, no queda ninguna pendiente')
            await F2.close(); await F.bring_to_front(); await F.wait_for_timeout(600)
            ok(await F.locator('#ftd-agenda-overlay .card').count() == 0, 'y se van también de las otras pestañas')
            # mis avisos del team leader (17/12/2026): cada new, a los cuántos minutos el sin gestionar, FTDs/agendas/descansos, no molestar
            tl = await sw.evaluate("""(async()=>{await chrome.storage.local.remove('tlDone');const N=(id,min,o)=>({id,agent:'Sofía',country:'Chile',min,talking:false,wait:min>=5,hold:false,...(o||{})});
              const keys=async()=>(await liveNow()).map(x=>x.k).filter(k=>k.startsWith('crm:tl')).sort();
              await tlCards({tl:1,news:[N('770001',3),N('770002',1,{hold:true})],av:{nw:0,min:3,snd:0,nq:''},ev:[]});const a=await keys();
              await tlCards({tl:1,news:[N('770003',1)],av:{nw:1,min:0,snd:0,nq:''},ev:[{k:'ftd:9',kind:'ftd',t:'Sofía · Chile · new'},{k:'rest:u:1',kind:'rest',t:'Sofía: 12 min en un descanso de 10 min'}]});const b=await keys();
              await tlCards({tl:1,news:[],av:{nw:1,min:0,snd:0,nq:''},ev:[{k:'ftd:9',kind:'ftd',t:'x'}]});const c=await keys();
              await tlCards({tl:1,news:[N('770004',1)],av:{nw:1,min:2,snd:1,nq:'00:00-23:59'},ev:[{k:'ftd:10',kind:'ftd',t:'y'}]});const d=await keys();
              for(const k of d)await dismiss(k);await chrome.storage.local.remove('tlDone');return {a,b,c,d}})()""")
            ok(tl['a'] == ['crm:tl:770001'], f'a los minutos que eligió (3), sin el que su agente tiene otro en Talking ({tl["a"]})')
            ok('crm:tlnw:770003' in tl['b'] and 'crm:tlev:ftd:9' in tl['b'] and 'crm:tlev:rest:u:1' in tl['b'] and 'crm:tl:770001' not in tl['b'], f'cada new, el FTD y el descanso pasado; con "nunca", el sin gestionar se va ({tl["b"]})')
            ok('crm:tlev:rest:u:1' not in tl['c'] and 'crm:tlev:ftd:9' in tl['c'], f'el descanso se va solo cuando vuelve; el FTD queda hasta que lo cierre ({tl["c"]})')
            ok('crm:tlnw:770004' not in tl['d'] and 'crm:tlev:ftd:10' not in tl['d'], f'en no molestar no llega nada ({tl["d"]})')
            # tres tandas de clientes a la vez (una lista grande, o dos pestañas): no se pisan en la cola
            await sw.evaluate("Promise.all([0,1,2].map(b=>crmSeen(Array.from({length:120},(_,i)=>({id:String(661000+b*1000+i),brand:'Novara Markets',name:'Tanda '+b,status:'New',reg:'2026-11-18 10:00'})))))")
            await F.wait_for_timeout(4000)
            ok(sql("select count(*)::int c from public.crm_clients where client_id between '661000' and '663999' and name is null")[0]['c'] == 360, 'tres tandas de clientes al mismo tiempo llegan enteras (360)')

            # una sola pestaña del CRM se actualiza: la que elegís; mientras exista, ninguna otra la reemplaza (para un agente)
            asAgent = "chrome.storage.local.get('desk').then(s=>chrome.storage.local.set({desk:{...(s.desk||{}),role:'agent'}}))"
            await sw.evaluate(asAgent)
            Wp = await ctx.new_page()
            await Wp.goto('https://crmnovaramarkets.com/clients'); await Wp.wait_for_timeout(2500)
            Wp2 = await ctx.new_page()
            await Wp2.goto('https://crmnovaramarkets.com/clients?b'); await Wp2.wait_for_timeout(2500)
            wpn, wpn2 = Wp.locator('#ftd-crm-button'), Wp2.locator('#ftd-crm-button')
            await sw.evaluate(asAgent); await wpn.locator('#wbtn').click(); await Wp.wait_for_timeout(1500)
            t2 = await wpn2.locator('#wst').inner_text()
            ok('otra pestaña' in t2 and 'Ir a esa' in await wpn2.locator('#wbtn').inner_text(), f'la otra pestaña dice que ya se actualiza otra ({t2!r})')
            await sw.evaluate(asAgent)
            ok((await sw.evaluate(f"chrome.tabs.query({{url:'https://crmnovaramarkets.com/clients?b'}}).then(([t])=>watchStart(t))")).get('busy'), 'y no se puede elegir mientras la primera exista')
            await sw.evaluate("chrome.storage.local.set({stationHours:{days:[0,1,2,3,4,5,6],from:0,to:1440}})")  # en la prueba, horario
            await Wp.evaluate('window.__clicks=0'); await Wp2.evaluate('window.__clicks=0')
            await F.bring_to_front(); await F.wait_for_timeout(22000)  # el clic en el botón cuenta como uso: la primera vuelta se saltea
            ok(await Wp.evaluate('window.__clicks||0') >= 1, 'la elegida se actualiza sola (toca el botón de actualizar del CRM)')
            ok(await Wp2.evaluate('window.__clicks||0') == 0, 'la otra no se recarga: queda para sumar clientes')
            # fuera de horario no toca el CRM (7/12/2026: apretaba "Search" cada 10 s de noche y el fin de semana)
            await sw.evaluate("chrome.storage.local.set({stationHours:{days:[],from:0,to:0}})"); await Wp.evaluate('window.__clicks=0')
            await F.wait_for_timeout(13000)
            ok(await Wp.evaluate('window.__clicks||0') == 0, 'fuera de horario, la pestaña que se actualiza sola queda quieta: no toca el CRM')
            # "Hoy trabajo" (12/12/2026): un sábado que a alguien le toca trabajar, en el horario de siempre, el panel lo ofrece y vale solo ese día
            await sw.evaluate("chrome.storage.local.set({stationHours:{days:[],from:0,to:1440},workDay:''})"); await F.wait_for_timeout(800)
            wt = await Wp.locator('#wst').text_content()
            ok('no es día hábil' in wt and await Wp.locator('#wst [data-work]').count() == 1, f'un día que no es hábil, en horario, ofrece "Hoy trabajo" ({wt[:70]!r})')
            await Wp.evaluate('window.__clicks=0'); await F.wait_for_timeout(13000)
            ok(await Wp.evaluate('window.__clicks||0') == 0, 'y mientras nadie lo marca, sigue quieta')
            await Wp.locator('#wst [data-work]').dispatch_event('click'); await F.wait_for_timeout(24000)
            wt = await Wp.locator('#wst').text_content()
            ok(await Wp.evaluate('window.__clicks||0') >= 1 and 'se actualiza sola' in wt and await Wp.locator('#wst [data-work]').count() == 0, f'con "Hoy trabajo" vuelve a actualizarse sola ({wt[:50]!r})')
            await sw.evaluate("chrome.storage.local.set({workDay:'2000-01-01'})"); await F.wait_for_timeout(800); await Wp.evaluate('window.__clicks=0'); await F.wait_for_timeout(13000)
            ok(await Wp.evaluate('window.__clicks||0') == 0 and await Wp.locator('#wst [data-work]').count() == 1, 'vale solo ese día: al otro día vuelve a quedar quieta')
            await sw.evaluate("chrome.storage.local.remove('workDay')")
            await sw.evaluate(asAgent)  # la app vuelve a mandar el rol cada minuto: se repone el de la prueba
            # 17/12/2026 (el dueño: "que Vitalis funcione desde 8:30 a 00:30"; antes, del 16/12, de la primera llamada de la mesa a 30 min después de la última):
            # sin stationHours y con Vitalis al día (desk.calls), la extensión anda todos los días de 8:30 a 00:30, haya llamadas o no
            async def setc(ago):  # la base de prueba manda: Vitalis vuelve a pedir las llamadas de hoy a la base
                sql("delete from public.calls where client_id = '999001'")
                if ago is not None: sql(f"insert into public.calls (team_id, user_id, client_id, line, at) select team_id, id, '999001', 'omega', now() - interval '{ago} milliseconds' from public.profiles where id = $1", [await A2.evaluate('me')])
                await A2.evaluate("(async()=>{callsFullAt=0;await callsCatch();extSig='';syncExt()})()"); await A2.wait_for_timeout(400)
            sql("update public.calls set at = at - interval '2 days' where client_id <> '999001'")  # las llamadas de hoy de la corrida, a un lado
            await sw.evaluate("chrome.storage.local.remove('stationHours')")
            jor = await sw.evaluate("jornadaOn()")
            await setc(None); await sw.evaluate(asAgent); await Wp.evaluate('window.__clicks=0'); await F.wait_for_timeout(13000)
            wt = await Wp.locator('#wst').text_content()
            nc = await Wp.evaluate('window.__clicks||0')
            ok(await sw.evaluate("chrome.storage.local.get('desk').then(s=>'calls' in s.desk&&s.desk.calls===null)") and ((nc >= 1 and 'se actualiza sola' in wt) if jor else (nc == 0 and '8:30' in wt)), f'sin llamadas de la mesa, de 8:30 a 00:30 se actualiza igual (y fuera, quieta hasta las 8:30) (jornada={jor}, {nc} toques, {wt[:70]!r})')
            ok(await sw.evaluate("(()=>{const D=(d,h,m)=>new Date(2026,11,d,h,m),c={first:+D(19,10,0),last:+D(19,10,5)};return [jornadaOn(D(17,8,29)),jornadaOn(D(17,8,30)),jornadaOn(D(18,23,59)),jornadaOn(D(19,0,29)),jornadaOn(D(19,0,30)),jornadaOn(D(19,11,0)),jornadaOn(D(19,11,0),c),jornadaOn(D(19,11,0),null,'2026-12-19')].join()})()") == 'false,true,true,true,false,false,true,true', 'la jornada: de 8:30 a 00:30 (la de 0:00 a 0:30 es del día anterior); sábado y domingo solo con llamadas de la mesa o "hoy trabajo"')
            ok(await sw.evaluate("(()=>{const D=(d,h,m)=>new Date(2026,11,d,h,m),c={first:+D(17,10,0),last:+D(17,10,5)},o={off:['2026-12-17']},j={jornada:{from:360,to:1080}};return [jornadaOn(D(17,9,0),null,'',o),jornadaOn(D(17,9,0),c,'',o),jornadaOn(D(18,0,10),null,'',o),jornadaOn(D(18,9,0),null,'',o),jornadaOn(D(17,7,0)),jornadaOn(D(17,7,0),null,'',j),jornadaOn(D(17,18,0),null,'',j),jornadaOn(D(17,9,0),null,'',{jornada:{from:5,to:5}})].join()})()") == 'false,true,false,true,false,true,false,true', 'si Vitalis manda feriados (desk.off) valen como fin de semana, y si manda otro horario (desk.jornada) se usa ese; sin nada, 8:30 a 00:30')
            ok(await sw.evaluate("[seenWait(null),seenWait({n:1}),seenWait({n:2}),seenWait({n:6})].join()") == '0,30000,60000,300000', 'si la base falla, la espera para reintentar se duplica de 30 s a 5 min')
            wid = await sw.evaluate("allW().then(a=>+Object.keys(a)[0])")  # Chrome se reabre: la pestaña del agente vuelve con otro número y se sigue con esa
            await sw.evaluate(f"moveW({wid},987654).then(()=>allW()).then(a=>tickOne(Object.values(a)[0]))"); await F.wait_for_timeout(600)
            wid2 = await sw.evaluate("allW().then(a=>Object.keys(a).map(Number))")
            ok(wid2 == [wid], f'al reabrir Chrome (la pestaña con otro número) la del agente se sigue actualizando, sin elegirla de nuevo ({wid} → {wid2})')
            await setc(31 * 60000); await sw.evaluate(asAgent); await F.wait_for_timeout(800); await Wp.evaluate('window.__clicks=0'); await F.wait_for_timeout(13000)
            ok((await Wp.evaluate('window.__clicks||0') >= 1) == await sw.evaluate('stHours()'), '30 min sin llamadas ya no la apaga')
            sql("delete from public.calls where client_id = '999001'"); sql("update public.calls set at = at + interval '2 days'")  # como estaba
            await A2.evaluate("(async()=>{callsFullAt=0;await callsCatch();extSig='';syncExt()})()"); await sw.evaluate(asAgent)
            await sw.evaluate("chrome.storage.local.set({stationHours:{days:[0,1,2,3,4,5,6],from:0,to:1440}})")
            ws = await sw.evaluate("chrome.storage.local.get('watches').then(s=>Object.keys(s.watches||{}).length)")
            ok(ws == 1, f'una sola pestaña vigilada ({ws})')
            # la pestaña que se actualiza sola para los news también manda el cliente abierto (el agente abre la ficha desde ahí; 1.28.0, como en la prueba)
            await A2.evaluate("setCurrent('555001','Antes','lista')"); await A2.wait_for_timeout(300)
            panel = "(id)=>{const d=document.createElement('div');d.innerHTML='<div class=hd><div>Cli '+id+'</div><div class=sub>ID <span>'+id+'</span></div></div>';document.body.appendChild(d)}"
            await Wp.bring_to_front(); await Wp.evaluate(panel, '71111'); await Wp.wait_for_timeout(2500)
            ok(await A2.evaluate("curCl&&curCl.id") == '71111', 'la pestaña de los news del agente también cambia el cliente actual')
            await Wp2.bring_to_front(); await Wp2.evaluate(panel, '72222'); await Wp2.wait_for_timeout(2500)
            ok(await A2.evaluate("curCl&&curCl.id") == '72222', 'otra pestaña del CRM sí lo cambia')
            ok(await sw.evaluate("chrome.storage.local.get('watches').then(s=>Object.values(s.watches)[0].tabId).then(id=>chrome.tabs.get(id)).then(t=>t.autoDiscardable===false)"), 'y Chrome no la duerme')
            await Wp.screenshot(path=OUT / 'x10_crm_sola.png'); await Wp2.screenshot(path=OUT / 'x10b_crm_otra.png')
            await Wp.close(); await F.wait_for_timeout(1500)
            ok('Actualizar esta pestaña' in await wpn2.locator('#wbtn').inner_text(), 'al cerrar la elegida, la otra se puede elegir')
            await Wp2.close(); await F.wait_for_timeout(500)
            # el team leader puede tener varias pestañas actualizándose (sin avisos de new)
            desk0 = await sw.evaluate("chrome.storage.local.get('desk').then(s=>s.desk||null)")
            await sw.evaluate("chrome.storage.local.get('desk').then(s=>chrome.storage.local.set({desk:{...(s.desk||{}),role:'leader'}}))")
            L1 = await ctx.new_page(); await L1.goto('https://crmnovaramarkets.com/clients?l1'); await L1.wait_for_timeout(2500)
            L2 = await ctx.new_page(); await L2.goto('https://crmnovaramarkets.com/clients?l2'); await L2.wait_for_timeout(2500)
            await L1.locator('#ftd-crm-button #wbtn').click(); await L1.wait_for_timeout(1200)
            ok('también' in await L2.locator('#ftd-crm-button #wbtn').inner_text(), 'team leader: la otra pestaña ofrece actualizarse también')
            await L2.locator('#ftd-crm-button #wbtn').click(); await L2.wait_for_timeout(1200)
            ws = await sw.evaluate("chrome.storage.local.get('watches').then(s=>Object.keys(s.watches||{}).length)")
            ok(ws == 2 and '2 pestañas' in await L1.locator('#ftd-crm-button #wst').inner_text(), f'y quedan las dos actualizándose ({ws})')
            await L1.close(); await L2.close(); await F.wait_for_timeout(800)
            # el CRM del team leader se actualiza con "Refresh": nunca toca "Search" (el de un agente, sí)
            TLp = await ctx.new_page(); await TLp.goto('https://crmnovaramarkets.com/tl'); await TLp.wait_for_timeout(2500)
            send = "chrome.tabs.query({url:'https://crmnovaramarkets.com/tl'}).then(([t])=>chrome.tabs.sendMessage(t.id,{type:'crm-refresh'}))"
            r1 = await sw.evaluate(send); await TLp.wait_for_timeout(500)
            ok(r1.get('clicked') == 'Refresh' and await TLp.evaluate('[window.__r||0, window.__s||0]') == [1, 0], f'team leader: toca Refresh, nunca Search ({r1})')
            # 16/12/2026 ("se está actualizando entera, como si estuviera apretando F5"): un Refresh en una barra fija también se encuentra,
            # y sin botón la página no se recarga
            TLf = await ctx.new_page(); await TLf.goto('https://crmnovaramarkets.com/tlfix'); await TLf.wait_for_timeout(2500)
            rf = await sw.evaluate(send.replace("/tl'", "/tlfix'")); await TLf.wait_for_timeout(500)
            ok(rf.get('clicked') == 'Refresh list' and await TLf.evaluate('window.__r||0') == 1, f'team leader: encuentra Refresh aunque la barra sea fija ({rf})')
            await TLf.close()
            TLn = await ctx.new_page(); await TLn.goto('https://crmnovaramarkets.com/tlno'); await TLn.wait_for_timeout(2500)
            await TLn.evaluate('window.__mark=1')
            rn = await sw.evaluate(send.replace("/tl'", "/tlno'"))
            await sw.evaluate("chrome.tabs.query({url:'https://crmnovaramarkets.com/tlno'}).then(([t])=>tickOne({tabId:t.id}))"); await TLn.wait_for_timeout(1500)
            ok(rn.get('none') and await TLn.evaluate('window.__mark||0') == 1, f'team leader sin botón: no recarga la página ({rn})')
            await TLn.close()
            await sw.evaluate(asAgent); await TLp.wait_for_timeout(1500)  # que el CRM se entere del rol (con 800 ms a veces no llegaba)
            r2 = await sw.evaluate(send); await TLp.wait_for_timeout(500)
            ok(r2.get('clicked') == 'Search' and await TLp.evaluate('[window.__r||0, window.__s||0]') == [1, 1], f'un agente sigue tocando Search ({r2})')
            await TLp.close()
            await sw.evaluate(f"chrome.storage.local.set({{desk:{json.dumps(desk0)}}})")

            # la extensión despierta a Vitalis en segundo plano para ponerse al día
            await A2.evaluate("window.__ticks=0;addEventListener('message',e=>{if(e.data&&e.data.type==='ftd-agenda-tick')window.__ticks++})")
            await sw.evaluate('tickVitalis()'); await A2.wait_for_timeout(800)
            ok(await A2.evaluate('window.__ticks') >= 1, 'la extensión despierta a Vitalis cada 30 s')
            ok(await sw.evaluate("chrome.alarms.get('vt').then(a=>!!a&&a.periodInMinutes===0.5)"), 'con una alarma de 30 s')

            # la estación: el Chrome del team leader con dos pestañas propias del CRM: News (New y Talking) y Transactions
            ST = NOVARA.replace('<button class="refresh-btn">', '<button class="refresh-btn" onclick="window.__clicks=(window.__clicks||0)+1">', 1).replace('NA - DAY3', 'New').replace('NA - DAY2', 'New').replace('Hang Up', 'Talking').replace('Call Again', 'New').replace('No Answer', 'New')
            await ctx.route('https://crmnovaramarkets.com/st/**', lambda r: r.fulfill(status=200, content_type='text/html', body=ST))
            await ctx.route('https://crmnovaramarkets.com/st/login', lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><meta charset="utf-8"><title>CRM · Login</title><body><form><input type="password" name="pw"><button>Login</button></form></body>'))
            await sw.evaluate("chrome.storage.local.get('desk').then(s=>chrome.storage.local.set({desk:{...(s.desk||{}),role:'agent'}}))")
            Sc = await ctx.new_page(); await Sc.goto('https://crmnovaramarkets.com/st/news'); await Sc.wait_for_timeout(2500)
            await sw.evaluate("chrome.storage.local.get('desk').then(s=>chrome.storage.local.set({desk:{...(s.desk||{}),role:'agent'}}))"); await Sc.wait_for_timeout(600)  # (la pestaña de Vitalis del team leader lo vuelve a escribir cada tanto)
            ok(await Sc.locator('#ftd-crm-button #sStation').is_hidden(), 'un agente no ve la estación en el panel')
            await sw.evaluate("chrome.storage.local.get('desk').then(s=>chrome.storage.local.set({desk:{...(s.desk||{}),role:'leader'}}))")
            await sw.evaluate("chrome.storage.local.set({stationHours:{days:[0,1,2,3,4,5,6],from:0,to:1440}})")  # en la prueba siempre es horario
            await Sc.wait_for_timeout(800)
            ok(await Sc.locator('#ftd-crm-button #stv').is_visible(), 'el team leader elige en el panel qué vista es esta pestaña')
            opts = await Sc.locator('#ftd-crm-button #stv option').all_inner_texts()
            ok(len(opts) == 4 and any(o.startswith('News') for o in opts) and any(o.startswith('Transactions') for o in opts) and any(o.startswith('Leads') for o in opts), f'tres vistas: News, Transactions y Leads ({opts})')
            await Sc.locator('#ftd-crm-button #stv').select_option('news'); await Sc.wait_for_timeout(1800)
            st = await sw.evaluate("chrome.storage.local.get('station').then(s=>s.station)")
            tid = st['views']['news']['tabId']
            ok(await sw.evaluate(f"chrome.tabs.get({tid}).then(t=>[t.pinned,t.autoDiscardable])") == [True, False], 'queda como la de News, fijada y sin que Chrome la duerma')
            ok('la pestaña de News' in await Sc.locator('#ftd-crm-button #stst').inner_text() and await Sc.locator('#ftd-crm-button #sWatch').is_hidden(), 'el panel lo dice y no ofrece "Actualizar esta pestaña"')
            await A2.bring_to_front(); await A2.wait_for_timeout(600)
            await sw.evaluate("stRun('news',{nextAt:0}).then(()=>stTick())"); await Sc.wait_for_timeout(3500)
            ok(await Sc.evaluate('window.__clicks||0') >= 1, 'la estación la actualiza sola (toca su botón ⟳)')
            run = await sw.evaluate("chrome.storage.session.get('stRuns').then(s=>s.stRuns.news)")
            ok(run.get('n') == 5 and run.get('lastOk') and run.get('statuses', {}).get('Talking') == 1 and not run.get('problem'), f'y cuenta lo que vio: 5 news con su status ({run.get("n")}, {run.get("statuses")}, {run.get("problem")!r})')
            # el latido llega a la base por la pestaña de Vitalis (el team leader)
            await A2.evaluate('stSent=0'); await sw.evaluate('stFlush()'); await A2.wait_for_timeout(2500)
            r = sql("select vista, n, off_pct, problem, last_ok is not null ok from public.station_state")
            ok([(x['vista'], x['n'], x['off_pct'], x['problem'], x['ok']) for x in r] == [('news', 5, 0, '', True)], f'la base sabe cómo está cada vista ({r})')
            # si la cierran, vuelve sola (fijada, en segundo plano, con la misma dirección)
            await Sc.close(); await A2.wait_for_timeout(500)
            await sw.evaluate('stTick()'); await A2.wait_for_timeout(2500)
            st2 = await sw.evaluate("chrome.storage.local.get('station').then(s=>s.station.views.news)")
            t2 = await sw.evaluate(f"chrome.tabs.get({st2['tabId']}).then(t=>({{pinned:t.pinned,active:t.active,url:t.url}})).catch(()=>null)")
            ok(st2['tabId'] != tid and t2 and t2['pinned'] and not t2['active'] and t2['url'].endswith('/st/news'), f'si se cierra, se vuelve a abrir sola ({t2})')
            # Chrome se reabre: la pestaña fijada vuelve con otro número. La estación sigue con esa, no abre otra (18/12/2026)
            await sw.evaluate("stUpd(s=>({...s,views:{...s.views,news:{...s.views.news,tabId:987654}}})).then(()=>stRun('news',{reopenAt:0})).then(()=>stTick())"); await A2.wait_for_timeout(1500)
            st3 = await sw.evaluate("chrome.storage.local.get('station').then(s=>s.station.views.news)")
            n3 = await sw.evaluate("chrome.tabs.query({url:'https://crmnovaramarkets.com/st/news'}).then(t=>t.length)")
            ok(st3['tabId'] == st2['tabId'] and n3 == 1, f'al reabrir Chrome (la pestaña con otro número) la estación sigue con la misma, sin abrir otra ({st3["tabId"]} / {st2["tabId"]}, {n3} abiertas)')
            ok(await sw.evaluate("adoptTab('https://crmnovaramarkets.com/st/news',true)") is None, 'una pestaña que ya es de la estación no se adopta de nuevo')
            # fuera de horario no toca el CRM: ni la actualiza ni la vuelve a abrir
            await sw.evaluate("chrome.storage.local.set({stationHours:{days:[],from:0,to:0}})")
            await sw.evaluate(f"chrome.tabs.remove({st2['tabId']})"); await A2.wait_for_timeout(500)
            await sw.evaluate("stRun('news',{reopenAt:0}).then(()=>stTick())"); await A2.wait_for_timeout(1500)
            n_open = await sw.evaluate("chrome.tabs.query({url:'https://crmnovaramarkets.com/st/*'}).then(t=>t.length)")
            ok(n_open == 0, 'fuera de horario no la vuelve a abrir')
            await sw.evaluate("chrome.storage.local.set({stationHours:{days:[0,1,2,3,4,5,6],from:0,to:1440}})")
            # sin sesión del CRM: la vista lo dice, la base lo guarda y Vitalis le avisa al team leader
            Lg = await ctx.new_page(); await Lg.goto('https://crmnovaramarkets.com/st/login'); await Lg.wait_for_timeout(1500)
            await sw.evaluate("chrome.tabs.query({url:'https://crmnovaramarkets.com/st/login'}).then(([t])=>stationSet(t,'trx'))"); await Lg.wait_for_timeout(2500)
            for _ in range(12):  # si justo había una vuelta de la estación en curso, la de esta vista entra en la siguiente
                run = await sw.evaluate("chrome.storage.session.get('stRuns').then(s=>s.stRuns.trx||{})")
                if run.get('problem'): break
                await Lg.wait_for_timeout(1000)
            ok(run.get('problem') == 'login', f'una vista sin sesión del CRM queda marcada ({run.get("problem")})')
            await sw.evaluate("stTick()"); await A2.wait_for_timeout(2500)  # vuelve a abrir la de News
            await A2.evaluate('stSent=0'); await sw.evaluate('stFlush()'); await A2.wait_for_timeout(2500)
            r = {x['vista']: x['problem'] for x in sql("select vista, problem from public.station_state")}
            ok(r.get('trx') == 'login' and 'news' in r, f'la base guarda el problema de esa vista ({r})')
            await A2.evaluate("Object.assign(ST_HOURS,{days:[0,1,2,3,4,5,6],from:0,to:1440});if(teamInfo)Object.assign(teamInfo,{hours_from:0,hours_to:1440})")  # en la prueba siempre es horario (también en Vitalis)
            await A2.evaluate("stationCheck()"); await A2.wait_for_timeout(1200)
            tt = await A2.locator('#toasts .toast.alert').all_inner_texts()
            ok(any('sin sesión del crm' in t.lower() for t in tt), f'Vitalis le avisa al team leader ({tt})')
            await A2.evaluate("go('equipo')"); await A2.wait_for_timeout(1500)
            eq = await A2.inner_text('#eqStation')
            ok('Estación' in eq and 'Sin sesión del CRM' in eq and 'Al día' in eq and 'News' in eq and 'Transactions' in eq and 'Clientes' not in eq and 'Cola' not in eq, f'en Equipo, la estación vista por vista: News y Transactions ({eq[:200]!r})')
            await A2.locator('#eqStation').screenshot(path=OUT / 'x8_estacion_equipo.png')
            await Lg.close()
            # la de News con otros status (perdió el filtro): la base lo marca y Vitalis avisa
            await sw.evaluate("chrome.tabs.query({url:'https://crmnovaramarkets.com/st/news'}).then(([t])=>chrome.tabs.remove(t.id))"); await A2.wait_for_timeout(300)
            OLD = NOVARA.replace('<button class="refresh-btn">', '<button class="refresh-btn" onclick="window.__clicks=(window.__clicks||0)+1">', 1)
            await ctx.route('https://crmnovaramarkets.com/st/news', lambda r: r.fulfill(status=200, content_type='text/html', body=OLD))
            await sw.evaluate("stRun('news',{reopenAt:0,nextAt:0}).then(()=>stTick())"); await A2.wait_for_timeout(3000)
            await sw.evaluate("stRun('news',{nextAt:0}).then(()=>stTick())"); await A2.wait_for_timeout(3500)
            await A2.evaluate('stSent=0'); await sw.evaluate('stFlush()'); await A2.wait_for_timeout(2500)
            r = {x['vista']: (x['problem'], x['off_pct']) for x in sql("select vista, problem, off_pct from public.station_state")}
            ok(r.get('news') == ('filtro', 100), f'la de News llena de otros status: perdió el filtro ({r})')
            await A2.evaluate("calls=[{cid:1,uid:me,id:'1',brand:'Novara',line:'Omega',at:Date.now()-60000,dur:null,res:''}];callsDay=todayS()")  # la mesa está llamando: la estación avisa
            await A2.evaluate("stWarn={};stationCheck()"); await A2.wait_for_timeout(1500)
            tt = await A2.locator('#toasts .toast').all_inner_texts()
            ok(any('filtro' in t.lower() for t in tt), f'Vitalis le avisa al team leader ({[t[:80] for t in tt]})')
            await A2.evaluate("go('equipo')"); await A2.wait_for_timeout(1200)
            eq = await A2.inner_text('#eqStation')
            ok('Perdió el filtro' in eq, f'en Equipo lo dice ({eq[:220]!r})')
            await A2.locator('#eqStation').screenshot(path=OUT / 'x8b_estacion_news.png')
            # leads exactos (el dueño, 9/12/2026): la pestaña de Leads recorre la lista entera (solo lee y pasa de página) y la base queda como el CRM
            import datetime as _dt
            _now = _dt.datetime.now(); _cut = (_now - _dt.timedelta(days=7)).strftime('%Y-%m-01'); _stop = (_dt.datetime.strptime(_cut, '%Y-%m-%d') - _dt.timedelta(days=1)).strftime('%Y-%m-%d')
            _AG = ['Sofia Ar', 'Mateo He', 'Arlette Ga', 'Dahiana Le', 'Matias Me']; _STS = ['No Answer', 'Call Again', 'Talking', 'NA - DAY2', 'Not Interested']
            _L = [[str(990100 + i), ['Chile', 'Colombia', 'Mexico'][i % 3], 'Cliente ' + str(i), '108887', 'Google ES', _STS[i % 5], _AG[i % 5], (_now - _dt.timedelta(days=2 * i)).strftime('%d/%m/%Y') + ' 10:%02d' % (59 - i)] for i in range(23)]
            _exp = [r for r in _L if _dt.datetime.strptime(r[7][:10], '%d/%m/%Y').strftime('%Y-%m-%d') >= _stop]
            LEADS = ('<!doctype html><meta charset="utf-8"><title>CRM · Clients</title><body style="font:12px system-ui;padding:10px"><button class="refresh-btn" onclick="window.__clicks=(window.__clicks||0)+1;go(1)">⟳</button>'
              '<div class="dx-datagrid" role="grid"><div class="dx-datagrid-headers"><table class="dx-datagrid-table"><tbody><tr class="dx-row dx-header-row" role="row">'
              + ''.join(f'<td role="columnheader" aria-colindex="{j+1}">{h}</td>' for j, h in enumerate(['', 'User ID', 'Country', 'Full Name', 'Affiliate', 'User Source', 'Sales Status', 'Sales Rep', 'Registration Time']))
              + '</tr></tbody></table></div><div class="dx-datagrid-rowsview"><table class="dx-datagrid-table"><tbody id="rows"></tbody></table></div>'
              '<div class="dx-pager"><div class="dx-pages"><div class="dx-info" id="info"></div><div id="prev" class="dx-navigate-button dx-prev-button" role="button" aria-label="Previous page" style="display:inline-block;width:20px;height:20px">‹</div><span id="nums"></span>'
              '<div id="next" class="dx-navigate-button dx-next-button" role="button" aria-label="Next page" style="display:inline-block;width:20px;height:20px">›</div></div></div></div>'
              '<script>const D=' + json.dumps(_L) + ',SZ=10,N=Math.ceil(D.length/SZ);let pg=1;window.__pg=[];'
              'function draw(){document.getElementById("rows").innerHTML=D.slice((pg-1)*SZ,pg*SZ).map((c,i)=>`<tr class="dx-row dx-data-row" role="row" aria-rowindex="${i+1}">`+[""].concat(c).map((v,j)=>`<td role="gridcell" aria-colindex="${j+1}">${v}</td>`).join("")+"</tr>").join("");'
              'document.getElementById("info").textContent=`Page ${pg} of ${N} (${D.length} items)`;document.getElementById("prev").classList.toggle("dx-button-disable",pg<=1);document.getElementById("next").classList.toggle("dx-button-disable",pg>=N);'
              'document.getElementById("nums").innerHTML=Array.from({length:N},(_,i)=>`<div class="dx-page${i+1===pg?" dx-selection":""}" role="button" aria-label="Page ${i+1}" style="display:inline-block;padding:2px 6px">${i+1}</div>`).join("")}'
              'function go(p){if(p<1||p>N)return;window.__pg.push(p);setTimeout(()=>{pg=p;draw()},400)}'
              'document.addEventListener("click",e=>{const b=e.target.closest(".dx-navigate-button,.dx-page");if(!b||b.classList.contains("dx-button-disable"))return;go(b.id==="next"?pg+1:b.id==="prev"?pg-1:+b.textContent)});draw()</script></body>')
            await ctx.route('https://crmnovaramarkets.com/st/leads', lambda r: r.fulfill(status=200, content_type='text/html', body=LEADS))
            Sl = await ctx.new_page(); await Sl.goto('https://crmnovaramarkets.com/st/leads'); await Sl.wait_for_timeout(2500)
            await Sl.evaluate("window.__pg=[];window.__clicks=0")
            await Sl.locator('#ftd-crm-button #stv').select_option('leads'); await A2.bring_to_front(); await A2.wait_for_timeout(1200)  # (con la pestaña a la vista y recién tocada no la mueve: paso a otra)
            ok('Leads' in await Sl.locator('#ftd-crm-button #stst').inner_text(), 'el team leader marca la pestaña de Leads')
            for _ in range(60):
                await A2.wait_for_timeout(1000)
                run = await sw.evaluate("chrome.storage.session.get('stRuns').then(s=>s.stRuns.leads||{})")
                if run.get('swOk') or run.get('swProb'): break
            await A2.wait_for_timeout(4000)
            pgs = await Sl.evaluate('window.__pg')
            ok(await Sl.evaluate('window.__clicks||0') >= 1, 'antes de recorrerla, la actualiza (⟳) para tener lo último')
            sti = (await Sl.locator('#ftd-crm-button #stids').inner_text()).lower()
            ok('todos los status' in sti and f'última lectura: {len(_exp)} lead' in sti, f'el panel dice cómo tiene que quedar y cuánto leyó ({sti[-90:]!r})')
            ok(run.get('swN') == len(_exp) and not run.get('swProb') and run.get('swPages', 0) >= 2, f'recorre la lista página por página y corta al llegar a los de antes del mes ({run.get("swN")} de {len(_exp)}, páginas {run.get("swPages")}, {run.get("swProb")!r}, clics {pgs})')
            ok(pgs == sorted(pgs[:-1]) + [1] and len(pgs) == len(set(pgs[:-1])) + 1, f'un clic por página, sin saltearse ninguna, y vuelve a la primera ({pgs})')
            await A2.wait_for_timeout(6000)
            r = sql("select client_id, crm_agent, country, reg, left_new_at is not null salio, status_group from public.crm_clients where client_id like '9901__' order by client_id")
            G = {x['client_id']: x for x in r}
            notnew = [x for x in _exp if x[5] != 'Talking']
            ok(sorted(x['client_id'] for x in r if x['salio']) == sorted(x[0] for x in notnew) and not G.get('990102', {}).get('salio') and G['990100']['crm_agent'] == 'Sofia Ar' and G['990100']['salio'] and G['990101']['country'] == 'Colombia' and G['990104']['crm_agent'] == 'Matias Me', f'llega a la base por Vitalis: cada lead con el agente que dice el CRM, como "dejó de ser new"; al que sigue en Talking no lo toca ({[(x["client_id"], x["salio"]) for x in r]})')
            ok(not any(x.get('name') for x in sql("select name from public.crm_clients where client_id like '9901__'")), 'sin nombres de clientes')
            st = sql("select at is not null ok, from_day, n, total, pages, problem from public.crm_roster_state")
            ok(len(st) == 1 and st[0]['ok'] and st[0]['from_day'] == _cut and st[0]['total'] == 23 and st[0]['problem'] == '', f'y queda anotada la lectura: desde qué día es exacta ({st})')
            # un lead que ya no está en la lista (lo pasaron a otra mesa): a la segunda lectura no se cuenta más
            sql("insert into public.crm_clients (team_id, brand, client_id, reg, status, status_group, crm_agent, left_new_at, first_seen) select team_id, 'Novara Markets', '990199', reg, 'New', 'new', 'Sofia Ar', now(), now() - interval '2 hours' from public.crm_clients where client_id = '990100'")
            for i in range(2):
                await sw.evaluate("stRun('leads',{swPrep:Date.now()-9000,swTry:0,swBusy:0,swAt:0,swFullAt:0,swOk:0}).then(()=>stTick())")
                for _ in range(40):
                    await A2.wait_for_timeout(1000)
                    if (await sw.evaluate("chrome.storage.session.get('stRuns').then(s=>s.stRuns.leads||{})")).get('swOk'): break
                await A2.wait_for_timeout(5000)
            g = sql("select gone_at is not null ido, ros_miss from public.crm_clients where client_id = '990199'")[0]
            ok(g['ido'], f'el que falta dos lecturas seguidas ya no es de la mesa ({g})')
            await A2.evaluate("crmLoad(true)"); await A2.wait_for_timeout(1500)
            ok(await A2.evaluate("!crm.rows.has(ckey('Novara Markets','990199'))&&crm.rows.has(ckey('Novara Markets','990100'))&&!!crm.ros&&rosOn(todayS())"), 'en Vitalis ese lead ya no cuenta, y desde ese día los leads son de quien los tiene en el CRM')
            ok(await A2.evaluate("(()=>{const r=crm.rows.get(ckey('Novara Markets','990100'));return convOwner(r)===agentUid('Sofia Ar')&&!!convOwner(r)})()"), 'el lead es del agente que dice el CRM ahora')
            await A2.evaluate('stSent=0'); await sw.evaluate('stFlush()'); await A2.wait_for_timeout(2500)
            await A2.evaluate("go('equipo')"); await A2.wait_for_timeout(1500)
            eq = await A2.inner_text('#eqStation')
            ok('Leads' in eq and 'Leads exactos desde' in eq, f'en Equipo, la vista de Leads y desde cuándo son exactos ({eq[-260:]!r})')
            await A2.locator('#eqStation').screenshot(path=OUT / 'x8c_estacion_leads.png')
            # sin la columna Sales Rep no se puede contar: lo dice
            await Sl.evaluate("()=>{[...document.querySelectorAll('[role=columnheader]')].find(h=>h.textContent==='Sales Rep').textContent='Otra'}"); await A2.wait_for_timeout(31000)  # (la estación lee como mucho cada 30 s si nadie la actualiza)
            await Sl.evaluate("go(1)"); await A2.wait_for_timeout(5000)
            run = await sw.evaluate("chrome.storage.session.get('stRuns').then(s=>s.stRuns.leads||{})")
            ok(run.get('problem') == 'columnas' and 'faltan columnas' in (await Sl.locator('#ftd-crm-button #stids').inner_text()).lower(), f'sin Sales Rep la vista queda marcada y el panel lo dice ({run.get("problem")!r})')
            await Sl.close()
            sql("delete from public.crm_clients where client_id like '9901__'"); sql("delete from public.crm_roster_state"); await A2.evaluate("crm.ros=null")
            # apagarla desde el ícono: las pestañas quedan comunes y la base se vacía
            await A2.evaluate('stSent=0'); await sw.evaluate('stationOff()'); await A2.wait_for_timeout(2500)
            ok(sql("select count(*)::int c from public.station_state")[0]['c'] == 0, 'al apagarla, la base queda sin estación')
            pin = await sw.evaluate("chrome.tabs.query({url:'https://crmnovaramarkets.com/st/*'}).then(ts=>ts.map(t=>t.pinned))")
            ok(not any(pin), f'y sus pestañas quedan como pestañas comunes ({pin})')
            await sw.evaluate("chrome.storage.local.remove('stationHours')")
            await sw.evaluate(f"chrome.storage.local.set({{desk:{json.dumps(desk0)}}})")
            # privacidad: la extensión le dice a Vitalis hace cuánto no se toca la compu
            ms = await sw.evaluate('idleMs()')
            ok(isinstance(ms, (int, float)) and 0 <= ms < 120e3, f'la extensión mide hace cuánto no se usa la compu ({ms})')
            await ctx.close()
    finally:
        srv.terminate()
    print('\nerrores de la página:', errs or 'ninguno')
    print(f'\n{len(fails)} FALLAS' if fails else '\nTodo OK')
    sys.exit(1 if fails or errs else 0)
asyncio.run(main())
