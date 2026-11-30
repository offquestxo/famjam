"""Drives a host screen + 3 phone browsers through the real UI and screenshots each phase."""
import asyncio, os, subprocess, sys, time, random
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'test', os.environ.get('SHOTS', 'shots')); os.makedirs(OUT, exist_ok=True)
PORT = 4011; URL = os.environ.get('BASE_URL') or f'http://localhost:{PORT}'  # BASE_URL: test an already-running server
GAMES = sys.argv[1].split(',') if len(sys.argv) > 1 else ['family-trivia', 'mystery-box', 'doodle-duel', 'sketch-guess', 'most-likely', 'guesstimate', 'bible-trivia', 'finish-verse', 'who-said-it', 'bible-bluff', 'bible-sketch', 'bible-timeline', 'party-kart']
errors = []

async def phone_bot(page, name, stop):
    while not stop.is_set():
        try:
            if await page.locator('[data-ans]').count():
                await page.locator('[data-ans]').nth(random.randrange(4)).click()
            elif await page.locator('#bt').count():
                await page.fill('#bt', f'fake from {name}'); await page.click('#bs')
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
            elif await page.locator('[data-p]:not([disabled])').count():
                await page.locator('[data-p]:not([disabled])').first.click()
            elif await page.locator('.tlbtn[data-id]:not(.on)').count():
                await page.locator('.tlbtn[data-id]:not(.on)').first.click()
            elif await page.locator('#ts:not([disabled])').count():
                await page.click('#ts')
            elif await page.locator('#gn').count():
                await page.fill('#gn', str(random.randrange(5, 3000))); await page.click('#gs')
            elif await page.locator('.gamepad').count():
                b = await page.locator('[data-k="g"]').bounding_box()
                await page.mouse.move(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2); await page.mouse.down(); await asyncio.sleep(2.5); await page.mouse.up()
        except Exception as e:
            pass
        await asyncio.sleep(0.35)

async def main():
    srv = None if os.environ.get('BASE_URL') else subprocess.Popen(['node', 'server/index.js'], cwd=ROOT, env={**os.environ, 'PORT': str(PORT), 'SPEED': '0.35'})
    time.sleep(1)
    try:
        async with async_playwright() as p:
            br = await p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=['--no-sandbox'])
            host = await (await br.new_context(viewport={'width': 1600, 'height': 900})).new_page()
            host.on('pageerror', lambda e: errors.append('HOST: ' + str(e)))
            await host.goto(URL + '/host' + os.environ.get('HOSTQ', '')); await host.wait_for_selector('.roomcode')
            code = (await host.inner_text('.roomcode')).strip()
            phones = []
            for name, age, vp in [('Ava', 'kid', {'width': 390, 'height': 844}), ('Ben', 'teen', {'width': 390, 'height': 844}), ('Grandpa', 'adult', {'width': 820, 'height': 1180})]:
                ctx = await br.new_context(viewport=vp, has_touch=True)
                pg = await ctx.new_page()
                pg.on('pageerror', lambda e, n=name: errors.append(n + ': ' + str(e)))
                await pg.goto(f'{URL}/play?room={code}')
                await pg.wait_for_selector('#name'); await pg.fill('#name', name)
                await pg.click(f'[data-age="{age}"]'); await pg.click('#go')
                phones.append(pg)
            await asyncio.sleep(1)
            await phones[1].screenshot(path=f'{OUT}/00_phone_join_lobby.png')
            await phones[0].screenshot(path=f'{OUT}/00_phone_leader.png')
            await host.screenshot(path=f'{OUT}/00_host_lobby.png')
            for gi, g in enumerate(GAMES):
                await host.evaluate(f"document.querySelector('[data-tab=\"Bible\"]') && ({'true' if g.startswith('bible') or g in ('finish-verse','who-said-it') else 'false'} ? document.querySelector('[data-tab=\"Bible\"]').click() : document.querySelector('[data-tab=\"Family\"]').click())")
                await asyncio.sleep(0.2)
                await host.click(f'[data-game="{g}"]')
                stop = asyncio.Event()
                bots = [asyncio.create_task(phone_bot(pg, n, stop)) for pg, n in zip(phones, ['Ava', 'Ben', 'Grandpa'])]
                seen, shots, t0 = set(), 0, time.time()
                limit = int(os.environ.get('KARTLIMIT', 25)) if g == 'party-kart' else 150
                while time.time() - t0 < limit:
                    key = await host.evaluate("(document.querySelector('#header')||{}).innerText?.split('\\n').slice(0,3).join('|') + '|' + (document.querySelector('#main > div')||{}).className")
                    if key not in seen and shots < 8:
                        seen.add(key); await asyncio.sleep(0.4)
                        await host.screenshot(path=f'{OUT}/{gi+1:02d}_{g}_{shots}_host.png')
                        await phones[shots % 3].screenshot(path=f'{OUT}/{gi+1:02d}_{g}_{shots}_phone{shots % 3}.png')
                        shots += 1
                    if g == 'party-kart' and time.time() - t0 > float(os.environ.get('KARTSHOT', 12)) and shots < 9:
                        await host.screenshot(path=f'{OUT}/{gi+1:02d}_{g}_race_host.png'); await phones[2].screenshot(path=f'{OUT}/{gi+1:02d}_{g}_race_pad.png'); shots = 9
                    if await host.locator('.podium').count(): break
                    await asyncio.sleep(0.3)
                if g == 'party-kart' and not await host.locator('.podium').count():
                    await host.evaluate("document.querySelector('[data-act=\"end\"]') && document.querySelector('[data-act=\"end\"]').click()")
                    await asyncio.sleep(1)
                ok = await host.locator('.podium').count() > 0
                await host.screenshot(path=f'{OUT}/{gi+1:02d}_{g}_zfinal.png')
                stop.set(); await asyncio.gather(*bots)
                print(('OK  ' if ok else 'FAIL'), g, f'{time.time()-t0:.0f}s', 'shots', shots, flush=True)
                await host.click('[data-act="lobby"]'); await asyncio.sleep(0.6)
            await br.close()
    finally:
        if srv: srv.terminate()
    print('JS errors:', errors or 'none')

asyncio.run(main())
