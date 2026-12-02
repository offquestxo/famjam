"""Family Trivia end to end: a TV and three phones (Kid, Teen, Adult) play a whole game
through the real UI: category votes, power-ups, Know Your Family, the Confidence Round.
Screenshots of every phase land in test/shots/trivia_*.png.

Start the server first (npm run dev), then: npm run test:trivia"""
import asyncio, os, sys, time
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'test', os.environ.get('SHOTS', 'shots')); os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('BASE_URL', 'http://127.0.0.1:8787')
errors, failed, seen = [], [], set()
def check(name, ok, extra=''):
    print(('OK  ' if ok else 'FAIL'), name, extra, flush=True)
    if not ok: failed.append(name)

async def shot(page, name):
    if name in seen: return
    seen.add(name); await page.screenshot(path=f'{OUT}/trivia_{name}.png')

async def phone(page, i, stop, log):
    """Plays like a person: votes (Know Your Family in round 2), uses one power-up early, answers, chooses Confidence Round points."""
    used = False
    while not stop.is_set():
        try:
            if await page.locator('[data-cat]').count():
                cats = await page.locator('[data-cat]').evaluate_all('bs => bs.map(b => b.dataset.cat)')
                rnd = await page.locator('h2').inner_text()
                pick = 'kyf' if 'Round 2' in rnd and 'kyf' in cats else cats[0]
                log.append(('vote', i, pick, cats, rnd)); await shot(page, f'phone{i}_vote')
                await page.click(f'[data-cat="{pick}"]')
            elif await page.locator('#wb').count():
                await shot(page, f'phone{i}_confidence')
                await page.click('[data-w]:nth-child(3)'); await page.click('#wb'); log.append(('stake', i))
            elif await page.locator('[data-ans]').count():
                await shot(page, f'phone{i}_question')
                if not used and await page.locator('[data-pw]:not([disabled])').count():
                    kind = ['double', 'fifty', 'swap'][i]
                    b = page.locator(f'[data-pw="{kind}"]:not([disabled])')
                    if await b.count():
                        used = True
                        await b.click(); await asyncio.sleep(0.5)
                        hidden = 4 - await page.locator('[data-ans]').count()
                        log.append(('power', i, kind, hidden)); await shot(page, f'phone{i}_power_{kind}')
                        continue
                await page.locator('[data-ans]').first.click()
            elif await page.locator('.bigmsg').count():
                t = await page.locator('.bigmsg').inner_text()
                if 'That one is yours' in t: log.append(('sitout', i)); await shot(page, f'phone{i}_sitout')
                if 'Correct' in t or 'Not quite' in t or 'Correct' in t: await shot(page, f'phone{i}_reveal')
        except Exception:
            pass
        await asyncio.sleep(0.3)

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=['--no-sandbox'])
        host = await (await br.new_context(viewport={'width': 1600, 'height': 900})).new_page()
        host.on('pageerror', lambda e: errors.append('HOST: ' + str(e)))
        await host.goto(URL + '/host'); await host.wait_for_selector('.tv-code')
        code = (await host.inner_text('.tv-code')).strip()
        phones = []
        for name, age in [('Ava', 'kid'), ('Ben', 'teen'), ('Cal', 'adult')]:
            pg = await (await br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)).new_page()
            pg.on('pageerror', lambda e, n=name: errors.append(n + ': ' + str(e)))
            await pg.goto(f'{URL}/play?room={code}')
            await pg.wait_for_selector('#name'); await pg.fill('#name', name)
            await pg.click(f'[data-age="{age}"]'); await pg.click('#go')
            # Two secret lobby answers each (they feed Know Your Family).
            for k in range(2):
                await pg.wait_for_selector('#secret', timeout=5000)
                await pg.fill('#secret', f'{name} answer {k + 1}'); await pg.click('#secret-send'); await asyncio.sleep(0.4)
            phones.append(pg)

        # Votes and Confidence Round points can finish in under a second, so the TV notes each phase as it renders.
        await host.evaluate("""() => { window.__seen = new Set(); new MutationObserver(() => {
          const t = document.getElementById('main')?.innerText || '';
          if (t.includes('Pick a category')) window.__seen.add('vote');
          if (t.includes('Confidence Round!')) window.__seen.add('confidence'); }).observe(document.body, { childList: true, subtree: true, characterData: true }); }""")
        await host.click('[data-tab="Family"]'); await host.click('[data-game="family-trivia"]')
        stop, log = asyncio.Event(), []
        bots = [asyncio.create_task(phone(pg, i, stop, log)) for i, pg in enumerate(phones)]
        t0, phases, kyf_seen, picture_seen = time.time(), [], False, False
        while time.time() - t0 < 240 and not await host.locator('.tv-podium').count():
            ph = await host.evaluate("(() => { const h = document.getElementById('header').innerText; return h; })()")
            main = await host.locator('#main').inner_text()
            key = 'vote' if 'Pick a category' in main else 'confidence' if 'Confidence Round!' in main else 'reveal' if await host.locator('.ans.right').count() else 'question' if await host.locator('.qcard').count() else 'intro'
            if not phases or phases[-1] != key: phases.append(key)
            await shot(host, f'tv_{key}' + ('_kyf' if 'wrote this one' in main else ''))
            if 'wrote this one' in main: kyf_seen = True
            if await host.locator('.qcard [data-art^="pic.question"]').count(): picture_seen = True; await shot(host, 'tv_picture')
            await asyncio.sleep(0.4)
        stop.set(); await asyncio.gather(*bots)
        await shot(host, 'tv_final')
        phases += await host.evaluate('[...window.__seen]')

        check('game reaches the podium', await host.locator('.tv-podium').count() > 0, f'{time.time() - t0:.0f}s')
        votes = [x for x in log if x[0] == 'vote']
        check('a category vote before each of the 3 rounds', {x[4] for x in votes} == {f'Round {n}: pick a category' for n in (1, 2, 3)}, str({x[4] for x in votes}))
        check('Confidence Round on the TV', 'confidence' in phases, ' '.join(phases))
        check('categories offered on phones', any(len(x[3]) >= 2 for x in votes), str({x[2] for x in votes}))
        check('Know Your Family offered and played', any('kyf' in x[3] for x in votes) and kyf_seen)
        check('the author sits a Know Your Family question out', any(x[0] == 'sitout' for x in log))
        powers = {x[2]: x[3] for x in log if x[0] == 'power'}
        check('power-ups used from phones', 'double' in powers and 'fifty' in powers, str(powers))
        check('50/50 hides two answers', powers.get('fifty') == 2, str(powers.get('fifty')))
        check('every phone chose Confidence Round points', len([x for x in log if x[0] == 'stake']) == 3)
        read = [x['id'] for x in await host.evaluate('FJ.etteLog') if x['id'].startswith('ette_q_')]
        check('Ette reads only the Kids question aloud (a Kids player is in)', read and all('_easy_' in r for r in read), str(read[:4]))
        print('picture question shown:', picture_seen)
        await br.close()
    print('JS errors:', errors or 'none')
    if errors or failed: sys.exit(1)

asyncio.run(main())
