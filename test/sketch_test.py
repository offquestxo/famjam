"""Sketch & Guess and Bible Sketch on a real TV and 3 phones (Phase 6): the drawer picks 1 of 3
words, the drawing streams live to the TV and to the guessers' phones (undo too), small typos
count and a near miss says "So close!", the TV can hide a drawing, Bible Sketch uses parchment and
Kids pick from 4 options.

Start the server first (npm run dev), then: npm run test:sketch"""
import asyncio, os, sys
from playwright.async_api import async_playwright

URL = os.environ.get('BASE_URL', 'http://127.0.0.1:8787')
OUT = os.path.join(os.path.dirname(__file__), 'shots'); os.makedirs(OUT, exist_ok=True)
errors, failed = [], []
def check(name, ok, extra=''):
    print(('OK  ' if ok else 'FAIL'), name, extra, flush=True)
    if not ok: failed.append(name)

INK = """sel => { const c = document.querySelector(sel); if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }"""

async def drag(page, x0, y0, x1, y1):
    box = await page.locator('#padbox canvas').bounding_box()
    await page.mouse.move(box['x'] + x0, box['y'] + y0); await page.mouse.down()
    for i in range(1, 11): await page.mouse.move(box['x'] + x0 + (x1 - x0) * i / 10, box['y'] + y0 + (y1 - y0) * i / 10)
    await page.mouse.up(); await asyncio.sleep(0.5)

async def wait_for(pred, secs=20):
    for _ in range(int(secs * 10)):
        r = await pred()
        if r: return r
        await asyncio.sleep(0.1)
    return None

async def roles(phones):
    out = {}
    for name, pg in phones.items():
        if await pg.locator('[data-pick]').count(): out['picker'] = name
        if await pg.locator('#padbox canvas').count(): out['drawer'] = name
    return out

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=['--no-sandbox'])
        host = await (await br.new_context(viewport={'width': 1600, 'height': 900})).new_page()
        host.on('pageerror', lambda e: errors.append('HOST: ' + str(e)))
        host.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await host.goto(URL + '/host'); await host.wait_for_selector('.tv-code')
        code = (await host.inner_text('.tv-code')).strip()
        phones = {}
        for name, age in [('Ava', 'adult'), ('Ben', 'teen'), ('Kit', 'kid')]:
            pg = await (await br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)).new_page()
            pg.on('pageerror', lambda e, n=name: errors.append(n + ': ' + str(e)))
            pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
            await pg.goto(f'{URL}/play?room={code}')
            await pg.wait_for_selector('#name'); await pg.fill('#name', name)
            await pg.click(f'[data-age="{age}"]'); await pg.click('#go')
            phones[name] = pg
        await asyncio.sleep(1)

        # ---------- Sketch & Guess ----------
        await host.click('[data-tab="Family"]'); await host.click('[data-game="sketch-guess"]')
        r = await wait_for(lambda: roles(phones))
        picker = r and r.get('picker')
        check('the drawer chooses from 3 words', picker and await phones[picker].locator('[data-pick]').count() == 3, str(picker))
        tiers = await phones[picker].locator('[data-pick] .pill').all_inner_texts()
        # Family sample words have no difficulty tags yet (untagged = Medium), so check the labels, not the mix.
        import re
        check('offers show difficulty and pay', len(tiers) == 3 and all(re.match(r'(Easy ×1|Medium ×1\.5|Hard ×2)$', t) for t in tiers), str(tiers))
        others = [n for n in phones if n != picker]
        waiting = await phones[others[0]].inner_text('.body')
        check('guessers see who is choosing', 'is choosing a word' in waiting)
        await phones[picker].click('[data-pick="2"]')
        d = phones[picker]
        await d.wait_for_selector('#padbox canvas')
        word = (await d.inner_text('h2')).strip()
        guessers = [phones[n] for n in others if n != 'Kit'] + ([phones['Kit']] if 'Kit' in others else [])
        g = guessers[0]
        await g.wait_for_selector('#watchbox canvas', timeout=5000)
        await drag(d, 40, 40, 300, 280)
        tv_ink = await host.evaluate(INK, '#cbox canvas'); g_ink = await g.evaluate(INK, '#watchbox canvas')
        check('the drawing streams live to the TV and the guessers\' phones', tv_ink > 100 and g_ink > 100, f'TV {tv_ink}, phone {g_ink}')
        await d.click('[data-undo]'); await asyncio.sleep(0.6)
        tv_ink = await host.evaluate(INK, '#cbox canvas'); g_ink = await g.evaluate(INK, '#watchbox canvas')
        check('undo reaches the TV and phones', tv_ink == 0 and g_ink == 0, f'TV {tv_ink}, phone {g_ink}')
        await d.click('[data-tool="stk"]'); box = await d.locator('#padbox canvas').bounding_box()
        await d.mouse.click(box['x'] + 150, box['y'] + 150); await asyncio.sleep(0.6)
        check('a sticker shows on the TV', await host.evaluate(INK, '#cbox canvas') > 100)
        await host.screenshot(path=f'{OUT}/sketch_tv_draw.png'); await g.screenshot(path=f'{OUT}/sketch_phone_guess.png')

        n = len(word); allow = 0 if n <= 3 else 1 if n <= 7 else 2
        if ' ' not in word and n >= 5:
            near = word[:n - allow - 1]
            await g.fill('#gt', near); await g.click('#gs')
            close = await wait_for(lambda: g.locator('text=So close').count(), 3)
            check('a near miss says "So close!"', bool(close), f'{near!r} for {word!r}')
        typo = word[:-1] if allow else word
        await g.fill('#gt', typo); await g.click('#gs')
        got = await wait_for(lambda: g.locator('text=You got it').count(), 3)
        check('a small typo still counts', bool(got), f'{typo!r} for {word!r}')
        feed = await host.inner_text('.feed')
        check('guesses show on the TV', 'got it' in feed, feed[:80])

        # The TV hides the drawing: no points for it.
        await drag(d, 60, 60, 250, 250)
        hb = await host.locator('#hidedraw').count()
        if hb:
            score_before = await d.inner_text('.top .sc')
            await host.click('#hidedraw')
            hidden = await wait_for(lambda: host.locator('text=Drawing hidden').count(), 5)
            check('the TV can hide a drawing', bool(hidden))
            await asyncio.sleep(0.5)
            check('a hidden drawing earns its artist nothing', (await d.inner_text('.top .sc')).strip() in ('', '0 pts'), score_before)
        await host.click('[data-act="end"]')
        await host.wait_for_selector('#to-lobby', timeout=15000); await host.click('#to-lobby'); await asyncio.sleep(0.8)

        # ---------- Bible Sketch ----------
        await host.click('[data-tab="Bible"]'); await host.click('[data-game="bible-sketch"]')
        kid_opts = False
        for rnd in range(3):
            r = await wait_for(lambda: roles(phones))
            picker = r and r.get('picker')
            if not picker: break
            if rnd == 0:
                tiers = [t.split(' ')[0] for t in await phones[picker].locator('[data-pick] .pill').all_inner_texts()]
                want = ['Easy', 'Easy', 'Medium'] if picker == 'Kit' else ['Easy', 'Medium', 'Hard']
                check('Bible Sketch: tagged words give a difficulty mix by age', sorted(tiers) == sorted(want), f'{picker}: {tiers}')
            await phones[picker].click('[data-pick="0"]')
            d = phones[picker]; await d.wait_for_selector('#padbox canvas')
            if rnd == 0:
                check('Bible Sketch: parchment pad and TV canvas', await d.locator('#padbox canvas.parchment').count() == 1 and await host.locator('#cbox.parchment').count() == 1)
                await d.click('[data-tool="stk"]')
                names = await d.locator('[data-stk]').evaluate_all('bs => bs.map(b => b.dataset.stk)')
                check('Bible Sketch: the Bible sticker set', len(names) == 12 and all(x.startswith('sticker.bible.') for x in names), str(names[:3]))
            if picker != 'Kit':
                await phones['Kit'].wait_for_selector('[data-opt]', timeout=5000)
                kid_opts = await phones['Kit'].locator('[data-opt]').count() == 4
                await phones['Kit'].screenshot(path=f'{OUT}/sketch_kid_options.png')
                break
            await host.click('[data-act="next"]')
        check('Bible Sketch: Kids pick from 4 options', kid_opts)
        await host.screenshot(path=f'{OUT}/sketch_tv_bible.png')
        await br.close()
    print('JS errors:', errors or 'none')
    if errors or failed: sys.exit(1)

asyncio.run(main())
