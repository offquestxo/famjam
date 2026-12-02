"""Drives a host screen + 3 phone browsers through the real UI and screenshots each phase.

Needs a server with fast timers (at normal speed the sketch games outlast the time limit):
  cd workers/party && npx wrangler dev --port 8788 --var CONTENT_DRAFTS:1 --var SPEED:0.1 --persist-to /tmp/fj-test-state
(--persist-to keeps it off the dev server's storage; two servers sharing it fail with SQLITE_BUSY.)
Then: BASE_URL=http://127.0.0.1:8788 npm run test:browser. PartyKart races in real time (~90 s) whatever SPEED is."""
import asyncio, os, re, sys, time, random
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'test', os.environ.get('SHOTS', 'shots')); os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('BASE_URL', 'http://127.0.0.1:8787')
GAMES = sys.argv[1].split(',') if len(sys.argv) > 1 else ['family-trivia', 'mystery-box', 'doodle-duel', 'sketch-guess', 'most-likely', 'guesstimate', 'bible-trivia', 'finish-verse', 'who-said-it', 'spot-the-real-one', 'bible-sketch', 'bible-timeline', 'party-kart']
errors = []
failed = []
def check(name, ok, extra=''):
    print(('OK  ' if ok else 'FAIL'), name, extra, flush=True)
    if not ok: failed.append(name)

async def phone_bot(page, name, stop):
    while not stop.is_set():
        try:
            if await page.locator('[data-book]').count():  # Finish the Verse: name the book
                await page.locator('[data-book]').nth(random.randrange(4)).click()
            elif await page.locator('#tsub:not([disabled])').count():  # Finish the Verse: submit the tiles
                await page.click('#tsub')
            elif await page.locator('[data-whom]').count():  # Who Said It?: the to-whom bonus
                await page.locator('[data-whom]').nth(random.randrange(4)).click()
            elif await page.locator('.vtiles [data-t]').count():  # Finish the Verse: tap a tile
                await page.locator('.vtiles [data-t]').first.click()
            elif await page.locator('[data-ans]').count():
                await page.locator('[data-ans]').nth(random.randrange(await page.locator('[data-ans]').count())).click()
            elif await page.locator('#bt').count():
                await page.fill('#bt', f'decoy from {name}'); await page.click('#bs')
            elif await page.locator('[data-v]').count():
                await page.locator('[data-v]').first.click()
            elif await page.locator('#ds').count():
                box = await page.locator('.pad').bounding_box()
                await page.mouse.move(box['x'] + 30, box['y'] + 30); await page.mouse.down()
                for i in range(12): await page.mouse.move(box['x'] + 30 + i * 18, box['y'] + 30 + (i % 4) * 30)
                await page.mouse.up(); await page.click('#ds')
            elif await page.locator('#cc').count():  # sketch drawer
                box = await page.locator('.pad').bounding_box()
                await page.mouse.move(box['x'] + 40, box['y'] + 200); await page.mouse.down()
                for i in range(20): await page.mouse.move(box['x'] + 40 + i * 12, box['y'] + 200 - (i * 7 % 90))
                await page.mouse.up(); await asyncio.sleep(1.5)
            elif await page.locator('#gt').count():
                await page.fill('#gt', random.choice(['cat', 'house', 'tree'])); await page.click('#gs'); await asyncio.sleep(0.8)
            elif await page.locator('.mlnums [data-n]').count():  # Most Likely To: predict your votes
                await page.locator('.mlnums [data-n]').nth(random.randrange(await page.locator('.mlnums [data-n]').count())).click()
            elif await page.locator('#wb').count():  # Confidence Round (Trivia, Guesstimate): choose points
                await page.click('#wb')
            elif await page.locator('[data-w]').count():  # Most Likely To: Who wrote this?
                await page.locator('[data-w]').first.click()
            elif await page.locator('[data-p]:not([disabled])').count():
                await page.locator('[data-p]:not([disabled])').first.click()
            elif await page.locator('#ttray [data-card]').count():  # Bible Timeline: tap cards onto the timeline
                await page.locator('#ttray [data-card]').first.click()
            elif await page.locator('#ts:not([disabled])').count():
                await page.click('#ts')
            elif await page.locator('#gs').count() and await page.locator('#gnr').count():  # Guesstimate
                if await page.locator('#gn').count():
                    n = random.randrange(5, 3000); await page.fill('#gn', str(n))
                    if await page.locator('#gh').count(): await page.fill('#gh', str(n + random.randrange(1, 900)))
                else:  # kids: slide
                    for sel, lo, hi in [('#gnr', 1, 50), ('#ghr', 50, 100)]:
                        if await page.locator(sel).count():
                            await page.eval_on_selector(sel, "(r, x) => { r.value = Math.round(r.max * x / 100); r.dispatchEvent(new Event('input')); }", random.randrange(lo, hi))
                await page.click('#gs')
            elif await page.locator('.kp').count():
                await asyncio.sleep(1)  # PartyKart: the TV runs with ?autopilot=1, idle karts drive themselves (test/kart_test.py covers the gamepad)
        except Exception as e:
            pass
        await asyncio.sleep(0.35)

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=['--no-sandbox'])
        host = await (await br.new_context(viewport={'width': 1600, 'height': 900})).new_page()
        host.on('pageerror', lambda e: errors.append('HOST: ' + str(e)))
        # A screen that throws while rendering a socket message only shows up in the console.
        host.on('console', lambda m: m.type == 'error' and re.search(r'(Type|Reference|Range|Syntax)Error', m.text) and errors.append('HOST console: ' + m.text[:300]))
        await host.goto(URL + '/host' + os.environ.get('HOSTQ', '?autopilot=1')); await host.wait_for_selector('.tv-code')
        code = (await host.inner_text('.tv-code')).strip()
        phones = []
        for name, age, vp in [('Ava', 'kid', {'width': 390, 'height': 844}), ('Ben', 'teen', {'width': 390, 'height': 844}), ('Grandpa', 'adult', {'width': 820, 'height': 1180})]:
            ctx = await br.new_context(viewport=vp, has_touch=True)
            pg = await ctx.new_page()
            pg.on('pageerror', lambda e, n=name: errors.append(n + ': ' + str(e)))
            pg.on('console', lambda m, n=name: m.type == 'error' and re.search(r'(Type|Reference|Range|Syntax)Error', m.text) and errors.append(n + ' console: ' + m.text[:300]))
            await pg.goto(f'{URL}/play?room={code}')
            await pg.wait_for_selector('#name'); await pg.fill('#name', name)
            await pg.click(f'[data-age="{age}"]'); await pg.click(f'[data-avatar="{len(phones) * 5}"]'); await pg.click('#go')
            phones.append(pg)
        await asyncio.sleep(1)
        # Phase 2 shared systems through the real UI.
        await phones[0].fill('#secret', '9' if await phones[0].get_attribute('#secret', 'inputmode') == 'numeric' else 'Broccoli'); await phones[0].click('#secret-send')
        await phones[1].click('button[aria-label^="React"] >> nth=0')
        await asyncio.sleep(0.3)
        check('lobby answer counted on TV', await host.locator('text=✍️1').count() == 1)
        check('reaction floats on TV', await host.locator('.fj-float').count() >= 1)
        check('avatars shown', await host.locator('.tv-chip .fj-avatar').count() == 3)
        check('art placeholders labelled', await host.locator('[data-art="ette.wave"], [data-art="ette.cheer"]').count() == 1)
        await host.click('#open-settings'); await host.click('text=Kids vs Adults')
        await host.click('text=Family content'); await host.fill('#custom-text', 'Grandpa can whistle with his nose'); await host.click('#custom-add')
        await asyncio.sleep(0.4)
        await host.screenshot(path=f'{OUT}/00_host_settings.png')
        check('custom fact saved on the TV', 'whistle' in (await host.evaluate("localStorage.getItem('fj_memory')") or ''))
        await host.click('#close-settings'); await asyncio.sleep(0.3)
        check('Kids vs Adults teams', await host.locator('.tv-team').count() == 2)
        await phones[1].screenshot(path=f'{OUT}/00_phone_join_lobby.png')
        await phones[0].screenshot(path=f'{OUT}/00_phone_leader.png')
        await host.screenshot(path=f'{OUT}/00_host_lobby.png')
        for gi, g in enumerate(GAMES):
            await host.evaluate(f"document.querySelector('[data-tab=\"Bible\"]') && ({'true' if g.startswith('bible') or g in ('finish-verse','who-said-it','spot-the-real-one') else 'false'} ? document.querySelector('[data-tab=\"Bible\"]').click() : document.querySelector('[data-tab=\"Family\"]').click())")
            await asyncio.sleep(0.2)
            await host.click(f'[data-game="{g}"]')
            stop = asyncio.Event()
            bots = [asyncio.create_task(phone_bot(pg, n, stop)) for pg, n in zip(phones, ['Ava', 'Ben', 'Grandpa'])]
            seen, shots, t0 = set(), 0, time.time()
            limit = int(os.environ.get('KARTLIMIT', 150)) if g == 'party-kart' else 150
            while time.time() - t0 < limit:
                key = await host.evaluate("(document.querySelector('#header')||{}).innerText?.split('\\n').slice(0,3).join('|') + '|' + (document.querySelector('#main > div')||{}).className")
                if key not in seen and shots < 8:
                    seen.add(key); await asyncio.sleep(0.4)
                    await host.screenshot(path=f'{OUT}/{gi+1:02d}_{g}_{shots}_host.png')
                    await phones[shots % 3].screenshot(path=f'{OUT}/{gi+1:02d}_{g}_{shots}_phone{shots % 3}.png')
                    shots += 1
                if g == 'party-kart' and time.time() - t0 > float(os.environ.get('KARTSHOT', 12)) and shots < 9:
                    await host.screenshot(path=f'{OUT}/{gi+1:02d}_{g}_race_host.png'); await phones[2].screenshot(path=f'{OUT}/{gi+1:02d}_{g}_race_pad.png'); shots = 9
                if await host.locator('.tv-podium').count(): break
                await asyncio.sleep(0.3)
            if g == 'party-kart' and not await host.locator('.tv-podium').count():
                await host.evaluate("document.querySelector('[data-act=\"end\"]') && document.querySelector('[data-act=\"end\"]').click()")
                await asyncio.sleep(1)
            ok = await host.locator('.tv-podium').count() > 0
            await asyncio.sleep(0.5)
            await host.screenshot(path=f'{OUT}/{gi+1:02d}_{g}_zfinal.png')
            await phones[gi % 3].screenshot(path=f'{OUT}/{gi+1:02d}_{g}_zfinal_phone.png')
            stop.set(); await asyncio.gather(*bots)
            awards = await host.locator('.tv-award').count()
            if g == 'party-kart':
                podium = await host.locator('.tv-podium').inner_text() if ok else ''
                check('party-kart race finished and scored', any(n.isdigit() and int(n) >= 150 for n in podium.split()), podium.replace('\n', ' '))
            check(f'{g} {time.time()-t0:.0f}s shots {shots} awards {awards}', ok)
            await host.click('#to-lobby'); await asyncio.sleep(0.6)
        await br.close()
    print('JS errors:', errors or 'none')
    if errors or failed: sys.exit(1)

asyncio.run(main())
