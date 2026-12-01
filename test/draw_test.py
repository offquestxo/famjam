"""Drawing pads start blank in every new game: draw in Doodle Duel, end the game, start
another Doodle Duel and check the phone's pad is empty (it used to come back with the
old drawing, because pads were kept by round number).

Start the server first (npm run dev), then: npm run test:draw"""
import asyncio, os, sys
from playwright.async_api import async_playwright

URL = os.environ.get('BASE_URL', 'http://127.0.0.1:8787')
errors, failed = [], []
def check(name, ok, extra=''):
    print(('OK  ' if ok else 'FAIL'), name, extra, flush=True)
    if not ok: failed.append(name)

# Pixels on the pad that differ from its background (the top-left pixel).
INK = """() => { const c = document.querySelector('#padbox canvas'); const x = c.getContext('2d');
  const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2] || d[i + 3] !== d[3]) n++; return n; }"""

async def scribble(page):
    box = await page.locator('#padbox canvas').bounding_box()
    await page.mouse.move(box['x'] + 30, box['y'] + 30); await page.mouse.down()
    for i in range(12): await page.mouse.move(box['x'] + 30 + i * 15, box['y'] + 30 + (i % 4) * 25)
    await page.mouse.up(); await asyncio.sleep(0.2)

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=['--no-sandbox'])
        host = await (await br.new_context(viewport={'width': 1600, 'height': 900})).new_page()
        host.on('pageerror', lambda e: errors.append('HOST: ' + str(e)))
        host.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await host.goto(URL + '/host'); await host.wait_for_selector('.tv-code')
        code = (await host.inner_text('.tv-code')).strip()
        phones = []
        for name in ['Ava', 'Ben']:
            pg = await (await br.new_context(viewport={'width': 390, 'height': 844})).new_page()
            pg.on('pageerror', lambda e, n=name: errors.append(n + ': ' + str(e)))
            await pg.goto(f'{URL}/play?room={code}')
            await pg.wait_for_selector('#name'); await pg.fill('#name', name); await pg.click('#go')
            phones.append(pg)
        a = phones[0]
        await asyncio.sleep(1)

        for game in (1, 2):
            await host.click('[data-tab="Family"]'); await host.click('[data-game="doodle-duel"]')
            await a.wait_for_selector('#padbox canvas', timeout=20000); await asyncio.sleep(0.3)
            ink = await a.evaluate(INK)
            check(f'game {game}: pad starts blank', ink == 0, f'{ink} px')
            await scribble(a)
            ink = await a.evaluate(INK)
            check(f'game {game}: drawing shows on the pad', ink > 50, f'{ink} px')
            await host.click('[data-act="end"]')
            await host.wait_for_selector('#to-lobby', timeout=15000); await host.click('#to-lobby'); await asyncio.sleep(0.8)
        await br.close()
    print('JS errors:', errors or 'none')
    if errors or failed: sys.exit(1)

asyncio.run(main())
