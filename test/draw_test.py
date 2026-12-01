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

async def drag(page, x0, y0, x1, y1):
    box = await page.locator('#padbox canvas').bounding_box()
    await page.mouse.move(box['x'] + x0, box['y'] + y0); await page.mouse.down()
    for i in range(1, 9): await page.mouse.move(box['x'] + x0 + (x1 - x0) * i / 8, box['y'] + y0 + (y1 - y0) * i / 8)
    await page.mouse.up(); await asyncio.sleep(0.2)

# Ink on each Doodle Duel drawing on the TV.
TV_INK = """() => [...document.querySelectorAll('canvas.doodle')].map(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })"""

async def kit(a, b, host):
    """Every drawing-kit tool changes the pad, and both drawings reach the TV for the vote."""
    # The pad already has one scribble; draw a second one elsewhere, then undo twice.
    await drag(a, 60, 300, 300, 340); before = await a.evaluate(INK)
    await a.click('[data-undo]'); one = await a.evaluate(INK)
    await a.click('[data-undo]'); ink = await a.evaluate(INK)
    check('undo removes strokes one at a time', before > one > 0 and ink == 0, f'{before} -> {one} -> {ink}')
    await a.click('[data-tool="rect"]'); await drag(a, 40, 40, 200, 160); rect = await a.evaluate(INK)
    check('box tool draws a box', rect > 200, f'{rect} px')
    await a.click('[data-tool="oval"]'); await drag(a, 150, 180, 300, 300); oval = await a.evaluate(INK)
    check('circle tool draws a circle', oval > rect, f'{oval} px')
    await a.click('[data-tool="stk"]')
    check('sticker tray shows 12 stickers', await a.locator('[data-stk]').count() == 12)
    box = await a.locator('#padbox canvas').bounding_box()
    await a.mouse.click(box['x'] + 280, box['y'] + 80); await asyncio.sleep(0.3); stk = await a.evaluate(INK)
    check('sticker stamps on the pad', stk > oval, f'{stk} px')
    await a.click('[data-tool="pen"]')
    await a.evaluate("""() => { const i = document.querySelector('.sw.picker input'); i.value = '#00aa88'; i.dispatchEvent(new Event('input', { bubbles: true })); }""")
    await drag(a, 30, 320, 320, 330)
    teal = await a.evaluate("""() => { const c = document.querySelector('#padbox canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 20 && d[i + 1] > 150 && d[i + 2] > 120 && d[i + 3] > 200) n++; return n; }""")
    check('color picker paints any color', teal > 50, f'{teal} px')
    full = await a.evaluate(INK)
    await a.click('[data-tool="erase"]'); await drag(a, 40, 40, 200, 160); await drag(a, 200, 40, 40, 160)
    erased = await a.evaluate(INK)
    check('eraser removes ink', erased < full, f'{full} -> {erased}')
    await scribble(b)
    await a.click('#ds'); await b.click('#ds')
    await host.wait_for_selector('canvas.doodle', timeout=10000); await asyncio.sleep(0.5)
    tv = await host.evaluate(TV_INK)
    check('both drawings reach the TV as strokes', len(tv) == 2 and all(n > 50 for n in tv), str(tv))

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
            if game == 1: await kit(a, phones[1], host)
            await host.click('[data-act="end"]')
            await host.wait_for_selector('#to-lobby', timeout=15000); await host.click('#to-lobby'); await asyncio.sleep(0.8)
        await br.close()
    print('JS errors:', errors or 'none')
    if errors or failed: sys.exit(1)

asyncio.run(main())
