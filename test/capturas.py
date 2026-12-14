# Ayuda para sacar capturas de opciones (no es una prueba). Se usa desde un script corto:
#
#   import asyncio, sys; sys.path.insert(0, '/home/claude/vitalis/test')
#   from capturas import sesion
#   async def main():
#       async with sesion(fake_at='2026-12-04T13:10:00-03:00') as s:
#           J = await s.entrar('Joaquín Or', '4821')
#           await J.evaluate("go('banking')"); await J.wait_for_timeout(600)
#           await s.foto(J, 'A_actual')                       # pantalla entera
#           await J.add_style_tag(content='.bk-r{gap:20px}')  # una variante, sin tocar el código
#           await s.foto(J, 'B_variante', '#bkBody')          # solo una parte
#   asyncio.run(main())
#
# Las fotos quedan en /tmp/capturas/<nombre>.png. Anda con la base de prueba (todos entran con PIN 0000 y
# crean el PIN que se le pasa). No toca la base real ni el CRM.
import asyncio, os, subprocess, time
from contextlib import asynccontextmanager
from pathlib import Path
from playwright.async_api import async_playwright

T = Path(__file__).parent
# que no salgan solos el cierre, el análisis de los lunes ni la previa
INIT = ("try{for(const k of ['cierre','anSent','previa','almCierre'])localStorage.setItem('vitalis.'+k,JSON.stringify('9999-12-31'))}catch(e){}")
LIMPIAR = "modals.slice().forEach(m=>m.close());document.querySelectorAll('#toasts .toast').forEach(t=>t.remove())"


class _S:
    def __init__(self, b, url, out, fake_at, ancho, alto):
        self.b, self.url, self.out, self.fake_at, self.vp = b, url, out, fake_at, {'width': ancho, 'height': alto}

    async def entrar(self, nombre, pin, ancho=None, tema=None):
        c = await self.b.new_context(viewport={'width': ancho or self.vp['width'], 'height': self.vp['height']})
        if self.fake_at: await c.clock.set_system_time(self.fake_at)
        await c.add_init_script(INIT)
        P = await c.new_page(); P.on('pageerror', lambda e: print('ERROR en la página', nombre, e))
        await P.goto(self.url); await P.wait_for_timeout(1500)
        await P.click(f'.person:has-text("{nombre}")'); await P.wait_for_timeout(400)
        await P.keyboard.type('0000'); await P.wait_for_timeout(1800)
        if await P.is_visible('#abox h2'):
            await P.keyboard.type(pin); await P.wait_for_timeout(500); await P.keyboard.type(pin)
        await P.wait_for_timeout(2500)
        if tema: await P.evaluate(f"applyTheme('{tema}')")
        await P.evaluate(LIMPIAR)
        return P

    async def foto(self, P, nombre, selector=None, entera=False):
        await P.evaluate(LIMPIAR); await P.wait_for_timeout(300)
        f = self.out / f'{nombre}.png'
        if selector: await P.locator(selector).first.screenshot(path=f)
        else: await P.screenshot(path=f, full_page=entera)
        print('foto', f)
        return f


@asynccontextmanager
async def sesion(fake_at=None, puerto=54390, ancho=1440, alto=920, salida='/tmp/capturas'):
    out = Path(salida); out.mkdir(parents=True, exist_ok=True)
    env = {**os.environ, **({'VITALIS_FAKE_AT': fake_at} if fake_at else {})}
    srv = subprocess.Popen(['node', 'server.mjs', str(puerto)], cwd=T, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env)
    time.sleep(6)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--headless=new'])
            try: yield _S(b, f'http://localhost:{puerto}/', out, fake_at, ancho, alto)
            finally: await b.close()
    finally:
        srv.terminate()
