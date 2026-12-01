"""Doodle Duel on a real TV and 3 phones (Phase 6): captions, three-category voting, flags and the
TV's hide button, gold frames, time-lapse and confetti on the reveal, the round-2 twist, the
player-written round 3, and the Picasso / Mad Genius / Speed Sketcher awards.

Start the server first (npm run dev), then: npm run test:doodle"""
import asyncio, os, sys, time
from playwright.async_api import async_playwright

URL = os.environ.get('BASE_URL', 'http://127.0.0.1:8787')
OUT = os.path.join(os.path.dirname(__file__), 'shots'); os.makedirs(OUT, exist_ok=True)
errors, failed = [], []
def check(name, ok, extra=''):
    print(('OK  ' if ok else 'FAIL'), name, extra, flush=True)
    if not ok: failed.append(name)

INK = """sel => [...document.querySelectorAll(sel)].map(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })"""

async def scribble(page, k):
    box = await page.locator('#padbox canvas').bounding_box()
    await page.mouse.move(box['x'] + 30 + k * 20, box['y'] + 40); await page.mouse.down()
    for i in range(12): await page.mouse.move(box['x'] + 30 + k * 20 + i * 18, box['y'] + 40 + (i % 3) * 40)
    await page.mouse.up(); await asyncio.sleep(0.2)

async def wait_for(pred, secs=20):
    for _ in range(int(secs * 10)):
        r = await pred()
        if r: return r
        await asyncio.sleep(0.1)
    return None

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=['--no-sandbox'])
        host = await (await br.new_context(viewport={'width': 1600, 'height': 900})).new_page()
        host.on('pageerror', lambda e: errors.append('HOST: ' + str(e)))
        host.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await host.goto(URL + '/host'); await host.wait_for_selector('.tv-code')
        code = (await host.inner_text('.tv-code')).strip()
        phones = []
        for name in ['Ava', 'Ben', 'Cal']:
            pg = await (await br.new_context(viewport={'width': 390, 'height': 844})).new_page()
            pg.on('pageerror', lambda e, n=name: errors.append(n + ': ' + str(e)))
            pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
            await pg.goto(f'{URL}/play?room={code}')
            await pg.wait_for_selector('#name'); await pg.fill('#name', name); await pg.click('#go')
            phones.append(pg)
        await asyncio.sleep(1)
        await host.click('[data-tab="Family"]'); await host.click('[data-game="doodle-duel"]')
        t0 = time.time()

        for rnd in (1, 2, 3):
            if rnd == 3:
                writer = await wait_for(lambda: next_writer(phones))
                check('round 3: one player writes the prompt', writer is not None)
                tv = await wait_for(lambda: host.locator("text=is writing this round's prompt").count(), 3)
                check('round 3: the TV says who is writing', bool(tv))
                await writer.fill('#wp', 'A goat on a skateboard'); await writer.click('#wps')
            for k, pg in enumerate(phones):
                await pg.wait_for_selector('#padbox canvas', timeout=20000)
            if rnd == 2:
                twist = await phones[0].inner_text('.body')
                tv = await host.inner_text('#main')
                check('round 2: a twist on phones and the TV', 'Twist:' in twist and 'Twist:' in tv, twist.split('\n')[0])
                if 'finish the doodle' in twist:
                    base = await phones[0].evaluate("""() => { const c = document.querySelector('#padbox canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }""")
                    check('finish the doodle: the pad starts with the squiggle', base > 50, f'{base} px')
            if rnd == 3:
                h2 = await phones[0].inner_text('h2')
                check('round 3: everyone draws the written prompt', 'goat on a skateboard' in h2, h2)
            for k, pg in enumerate(phones):
                await scribble(pg, k)
                if k < 2: await pg.fill('#cap', f'Caption {k} round {rnd}')
                await pg.click('#ds')
            await host.wait_for_selector('figure.gold canvas.doodle', timeout=10000); await asyncio.sleep(0.4)
            if rnd == 1:
                caps = await host.locator('figure.gold .cap').count()
                check('captions show under the drawings', caps == 2, str(caps))
                check('gold frames on the TV', await host.locator('figure.gold').count() == 3)
                await host.screenshot(path=f'{OUT}/doodle_tv_vote.png'); await phones[0].screenshot(path=f'{OUT}/doodle_phone_vote.png')
                said = [x['id'] for x in await host.evaluate('FJ.etteLog')]
                check('Ette reads the captions', said.count('ette_live') >= 1, str(said[-3:]))
            if rnd == 2:
                # One flag is not a majority; the TV hides a drawing instead.
                await phones[0].locator('[data-flag]').first.click(); await asyncio.sleep(0.4)
                hide = host.locator('[data-hide]').first
                await hide.click()
                hidden = await wait_for(lambda: host.locator('text=🚩 hidden').count(), 5)
                check('the TV can hide a drawing in the vote', bool(hidden))
            # Everyone votes in all three categories.
            for pg in phones:
                for cat in ('funny', 'art', 'creative'):
                    b = pg.locator(f'[data-cat="{cat}"][data-p]:not([disabled])').first
                    if await b.count(): await b.click(); await asyncio.sleep(0.25)
            rev = await wait_for(lambda: host.locator('figcaption').count(), 10)
            check(f'round {rnd}: all three categories voted, reveal shows', bool(rev))
            if rnd == 1:
                await asyncio.sleep(0.3)
                check('the round winner gets the spotlight and confetti', await host.locator('figure.win').count() >= 1 and await host.locator('.confetti').count() == 1)
                await asyncio.sleep(3.3)
                ink = await host.evaluate(INK, 'figure.gold canvas.doodle')
                check('time-lapse ends with the whole drawing', len(ink) == 3 and all(n > 50 for n in ink), str(ink))
                await host.screenshot(path=f'{OUT}/doodle_tv_reveal.png')
            if rnd < 3: await host.click('[data-act="next"]')

        await host.click('[data-act="next"]')
        await host.wait_for_selector('#to-lobby', timeout=20000)
        final = await host.inner_text('body')
        check('awards: Picasso, Mad Genius, Speed Sketcher', all(a in final for a in ['Picasso', 'Mad Genius', 'Speed Sketcher']), f'{time.time() - t0:.0f}s')
        await host.screenshot(path=f'{OUT}/doodle_tv_final.png')
        await br.close()
    print('JS errors:', errors or 'none')
    if errors or failed: sys.exit(1)

async def next_writer(phones):
    for pg in phones:
        if await pg.locator('#wp').count(): return pg
    return None

asyncio.run(main())
