"""Mystery Box end to end: a TV and three phones play a whole game through the real UI:
Decoy for me, typing the real answer, likes, a family round from lobby answers (with its author
sitting out), the TV hiding a decoy, the one-by-one reveal and the final ×3 round.
Screenshots land in test/shots/decoy_*.png.

Start the server first (npm run dev), then: npm run test:decoy"""
import asyncio, os, re, sys, time
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'test', os.environ.get('SHOTS', 'shots')); os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('BASE_URL', 'http://127.0.0.1:8787')
NAMES = ['Ava', 'Ben', 'Cal']
errors, failed, seen = [], [], set()
def check(name, ok, extra=''):
    print(('OK  ' if ok else 'FAIL'), name, extra, flush=True)
    if not ok: failed.append(name)

async def shot(page, name):
    if name in seen: return
    seen.add(name); await page.screenshot(path=f'{OUT}/decoy_{name}.png')

async def phone(page, i, stop, log, secrets):
    """Plays like a person. Ava asks Decoy for me, Ben types the truth when he knows it (family round),
    everyone likes one decoy and votes. In round 2 votes wait a moment so the TV can hide a decoy."""
    done = set()
    while not stop.is_set():
        try:
            pill = await page.locator('.body .pill').first.inner_text() if await page.locator('.body .pill').count() else ''
            m = re.search(r'Round (\d)/6', pill); rnd = int(m.group(1)) if m else 0
            if await page.locator('.bigmsg').count() and 'That one is yours' in await page.locator('.bigmsg').inner_text():
                if ('sitout', rnd) not in done: done.add(('sitout', rnd)); log.append(('sitout', i, rnd)); await shot(page, f'phone{i}_sitout')
            elif await page.locator('#bt').count():
                prompt = await page.locator('h2').inner_text()
                if await page.locator('.pill.knew').count() and ('knew', rnd) not in done:
                    done.add(('knew', rnd)); log.append(('knew', i, rnd)); await shot(page, f'phone{i}_knew')
                fam = re.match(r"(\w+)'s answer to “(.+)” is", prompt)
                if fam and i == (1 if fam.group(1) != 'Ben' else 2) and ('truth', rnd) not in done and fam.group(2) in secrets.get(fam.group(1), {}):
                    done.add(('truth', rnd))
                    await page.fill('#bt', secrets[fam.group(1)][fam.group(2)]); await page.click('#bs'); log.append(('typed-truth', i, rnd))
                    await asyncio.sleep(0.6); continue
                if i == 0 and ('suggest', rnd) not in done and await page.locator('#suggest').count():
                    done.add(('suggest', rnd)); await page.click('#suggest'); await asyncio.sleep(0.6)
                    val = await page.input_value('#bt'); log.append(('suggest', i, rnd, val)); await shot(page, f'phone{i}_suggest')
                    if val: await page.click('#bs'); continue
                await page.fill('#bt', f'{NAMES[i]} decoy r{rnd}'); await page.click('#bs')
            elif await page.locator('[data-v]').count():
                await shot(page, f'phone{i}_vote')
                if not await page.locator('.heart.on').count():
                    h = page.locator('[data-like]:not([disabled])')
                    if await h.count(): await h.first.click(); log.append(('like', i, rnd)); await asyncio.sleep(0.4)
                if rnd == 2: await asyncio.sleep(3)
                if await page.locator('[data-v]').count(): await page.locator('[data-v]').first.click(); log.append(('vote', i, rnd))
            elif await page.locator('.bigmsg.result').count():
                await shot(page, f'phone{i}_result')
        except Exception as e:
            log.append(('err', i, str(e).split('\n')[0][:120]))
        await asyncio.sleep(0.3)

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=['--no-sandbox'])
        host = await (await br.new_context(viewport={'width': 1600, 'height': 900})).new_page()
        host.on('pageerror', lambda e: errors.append('HOST: ' + str(e)))
        await host.goto(URL + '/host'); await host.wait_for_selector('.tv-code')
        code = (await host.inner_text('.tv-code')).strip()
        phones, secrets = [], {}
        for name, age in zip(NAMES, ['kid', 'teen', 'adult']):
            pg = await (await br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)).new_page()
            pg.set_default_timeout(3000)
            pg.on('pageerror', lambda e, n=name: errors.append(n + ': ' + str(e)))
            await pg.goto(f'{URL}/play?room={code}')
            await pg.wait_for_selector('#name'); await pg.fill('#name', name)
            await pg.click(f'[data-age="{age}"]'); await pg.click('#go')
            secrets[name] = {}
            for k in range(2):  # two secret lobby answers each (they feed the family rounds)
                await pg.wait_for_selector('#secret', timeout=5000)
                q = (await pg.inner_text('.ph-q')).strip(); a = f'{name} secret {k + 1}'
                secrets[name][q] = a
                await pg.fill('#secret', a); await pg.click('#secret-send'); await asyncio.sleep(0.4)
            phones.append(pg)

        # The TV notes every reveal card as it appears (they change every few seconds).
        await host.evaluate("""() => { window.__reveal = []; window.__vote = []; new MutationObserver(() => {
          const c = document.querySelector('.breveal'); if (c) { const k = c.dataset.step + '|' + c.innerText.split('\\n')[0];
            if (!window.__reveal.some(x => x.k === k)) window.__reveal.push({ k, truth: !!c.querySelector('.truth'), round: (document.getElementById('header').innerText.match(/Round (\\d)/) || [])[1] }); }
          }).observe(document.body, { childList: true, subtree: true }); }""")
        await host.click('[data-tab="Family"]'); await host.click('[data-game="mystery-box"]')
        stop, log = asyncio.Event(), []
        bots = [asyncio.create_task(phone(pg, i, stop, log, secrets)) for i, pg in enumerate(phones)]
        t0, rounds, hid, box, fam_tv, final_pill, likes_tv = time.time(), set(), None, False, False, False, False
        while time.time() - t0 < 300 and not await host.locator('.tv-podium').count():
            head = await host.locator('#header').inner_text()
            m = re.search(r'Round (\d) / 6', head)
            if m: rounds.add(int(m.group(1)))
            if 'Final round' in head: final_pill = True
            if await host.locator('.bbox [data-art^="mystery.box"]').count(): box = True; await shot(host, 'tv_write' if await host.locator('.bbox.shake').count() and not await host.locator('.breveal').count() else 'tv_box')
            if await host.locator('.bfam').count(): fam_tv = True; await shot(host, 'tv_family')
            if await host.locator('.blikes').count(): likes_tv = True
            if await host.locator('.breveal .truth').count(): await shot(host, 'tv_truth')
            elif await host.locator('.breveal').count(): await shot(host, 'tv_reveal_decoy')
            if await host.locator('.board').count() and await host.locator('.bopt.small').count(): await shot(host, 'tv_board')
            # Round 2: hide Cal's decoy during the vote.
            if m and m.group(1) == '2' and hid is None and await host.locator('[data-hide]').count():
                opt = host.locator('.bopt', has_text='Cal decoy r2')
                if await opt.count():
                    await shot(host, 'tv_vote')
                    await opt.locator('[data-hide]').click(); await asyncio.sleep(0.8)
                    on_tv = await host.locator('.bopt', has_text='Cal decoy r2').count()
                    on_phone = await phones[0].locator('.bcard', has_text='Cal decoy r2').count()
                    hid = (on_tv, on_phone)
            await asyncio.sleep(0.25)
        stop.set(); await asyncio.gather(*bots)
        await shot(host, 'tv_final')
        reveal = await host.evaluate('window.__reveal')
        said = [x['id'] for x in await host.evaluate('FJ.etteLog')]

        check('game reaches the podium', await host.locator('.tv-podium').count() > 0, f'{time.time() - t0:.0f}s')
        check('6 rounds on the TV', rounds == {1, 2, 3, 4, 5, 6}, str(sorted(rounds)))
        check('final round marked ×3', final_pill)
        check('mystery box art slot shown', box)
        sugg = [x for x in log if x[0] == 'suggest']
        check('Decoy for me fills the answer box', any(x[3] for x in sugg), str([x[3] for x in sugg][:3]))
        check('family round on the TV, its author sits out', fam_tv and any(x[0] == 'sitout' for x in log), str([x for x in log if x[0] == 'sitout'][:2]))
        check('typing the truth: phone says you knew it', any(x[0] == 'knew' for x in log), str([x for x in log if x[0] in ('typed-truth', 'knew')][:4]))
        check('likes sent and shown on the TV', any(x[0] == 'like' for x in log) and likes_tv)
        check('TV hides a decoy: gone from TV and phones', hid == (0, 0), str(hid))
        by_round = {}
        for r in reveal: by_round.setdefault(r['round'], []).append(r['truth'])
        want = ['ETTE-005', 'ETTE-013', 'ETTE-014', 'ETTE-015', 'ETTE-016']  # intro, vote, real answer, final round, winner
        check("Ette's lines play (stand-in voice)", all(w in said for w in want) and any(s.startswith('ette_q_mystery-box_') for s in said), str([w for w in want if w not in said]))
        votes = {(x[1], x[2]) for x in log if x[0] == 'vote'}
        missing = [(i, r) for r in range(1, 7) for i in range(3) if (i, r) not in votes and ('sitout', i, r) not in log and not any(x[0] == 'knew' and x[1] == i and x[2] == r for x in log)]
        check('every phone voted every round it could', not missing, f'missing {missing}; errors {[x for x in log if x[0] == "err"][:5]}')
        check('reveal one by one, truth last', len(by_round) >= 5 and all(v[-1] and not any(v[:-1]) and len(v) >= 2 for v in by_round.values()), str(by_round))
        await br.close()
    print('JS errors:', errors or 'none')
    if errors or failed: sys.exit(1)

asyncio.run(main())
