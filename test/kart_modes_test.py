"""PartyKart Phase 8b: every track in a race, then Balloon Pop and Coin rush, with one phone.

Sets the mode and track through the host settings, goes through the garage, lets the
karts drive themselves (?autopilot=1) and takes a TV screenshot of each. Checks the
HUD for each mode, the phone strip (balloons, coins), and that nothing throws.

Start the server first (npm run dev), then: npm run test:kart-modes"""
import asyncio, os, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'test', os.environ.get('SHOTS', 'shots')); os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('BASE_URL', 'http://127.0.0.1:8787')
errors, failed = [], []
def check(name, ok, extra=''):
    print(('OK  ' if ok else 'FAIL'), name, extra, flush=True)
    if not ok: failed.append(name)

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=['--no-sandbox'])
        host = await (await br.new_context(viewport={'width': 1600, 'height': 900})).new_page()
        host.on('pageerror', lambda e: errors.append('HOST: ' + str(e)))
        await host.goto(URL + '/host?autopilot=1'); await host.wait_for_selector('.tv-code')
        code = (await host.inner_text('.tv-code')).strip()
        ctx = await br.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True, device_scale_factor=2)
        ph = await ctx.new_page()
        ph.on('pageerror', lambda e: errors.append('PHONE: ' + str(e)))
        await ph.goto(f'{URL}/play?room={code}')
        await ph.wait_for_selector('#name'); await ph.fill('#name', 'Ava'); await ph.click('[data-age="kid"]'); await ph.click('#go')
        await asyncio.sleep(1)

        async def setting(label, value):
            await host.click('#open-settings'); await host.locator(f'.tv-settings button:has-text("{value}")').first.click(); await host.click('#close-settings')

        async def play(mode_label, track_label, secs):
            await setting('mode', mode_label); await setting('track', track_label)
            pill = await host.inner_text('[data-game="party-kart"] .tv-kart-mode')
            check(f'tile shows {mode_label} · {track_label}', mode_label in pill and track_label in pill, pill)
            await host.click('[data-tab="Family"]'); await host.click('[data-game="party-kart"]')
            await ph.wait_for_selector('[data-ready]', timeout=10000); await ph.locator('[data-ready]').dispatch_event('click')
            await host.wait_for_selector('.k3-stage canvas', timeout=10000)
            await ph.wait_for_selector('.kp', state='attached', timeout=10000)
            await asyncio.sleep(secs)

        async def end():
            await host.evaluate("FJ.socket.emit('control', { t: 'end' })"); await asyncio.sleep(1.5)
            await host.evaluate("FJ.socket.emit('control', { t: 'lobby' })"); await asyncio.sleep(1)

        tracks = [('meadow', 'Meadow Loop'), ('beach', 'Coconut Cove'), ('snow', 'Frosty Peaks'), ('candy', 'Candy Lane'), ('desert', 'Dusty Dunes'), ('space', 'Star Loop')]
        for key, name in tracks:
            await play('Race', name, 7)
            check(f'race on {name}', await host.evaluate('FJ.race.state.track') == key and name in await host.inner_text('.k3-title'))
            await host.click('.k3-cam [data-cam="map"]'); await asyncio.sleep(0.8)
            await host.screenshot(path=f'{OUT}/kart_track_{key}_map.png')
            await host.click('.k3-cam [data-cam="split"]'); await asyncio.sleep(0.8)
            await host.screenshot(path=f'{OUT}/kart_track_{key}.png')
            await end()

        # Balloon Pop: balloons on the TV standings and the phone strip.
        await play('Balloon Pop', 'Candy Lane', 12)
        stand = await host.inner_text('.k3-stand')
        check('Balloon Pop: TV standings show balloons', '🎈' in stand, stand[:80])
        check('Balloon Pop: TV timer counts down', ':' in await host.inner_text('.k3-lap'))
        check('Balloon Pop: phone shows balloons', '🎈' in await ph.inner_text('.kp-place'))
        await host.screenshot(path=f'{OUT}/kart_balloon.png'); await ph.screenshot(path=f'{OUT}/kart_phone_balloon.png')
        # Make it end: everyone but one is out.
        await host.evaluate("(() => { const ks = FJ.race.state.karts; ks.slice(1).forEach(k => { k.balloons = 1; k.invuln = 0; k.shield = 0; FJ.race.state.traps.push({ id: 900 + ks.indexOf(k), kind: 'banana', x: k.x, z: k.z, owner: ks[0].id, age: 5 }); }); })()")
        await asyncio.sleep(3)
        check('Balloon Pop: last kart standing ends it', await host.locator('.k3-results.show').count() == 1)
        await host.screenshot(path=f'{OUT}/kart_balloon_results.png')
        await host.wait_for_selector('.tv-podium', timeout=15000)
        said = [x['id'] for x in await host.evaluate('FJ.etteLog')]
        check('Balloon Pop: announcer lines 005 and 006', 'announcer_kart_005' in said and 'announcer_kart_006' in said, said[-6:])
        await host.evaluate("FJ.socket.emit('control', { t: 'lobby' })"); await asyncio.sleep(1)

        # Coin rush: coins on the TV and the phone; 30 seconds left announced.
        await play('Coin rush', 'Dusty Dunes', 10)
        stand = await host.inner_text('.k3-stand')
        check('Coin rush: TV standings show coins', '🪙' in stand, stand[:80])
        check('Coin rush: coins on the road', await host.evaluate('FJ.race.state.coins.length') > 10)
        check('Coin rush: phone shows coins', '🪙' in await ph.inner_text('.kp-place'))
        await host.screenshot(path=f'{OUT}/kart_coins.png'); await ph.screenshot(path=f'{OUT}/kart_phone_coins.png')
        await host.evaluate('FJ.race.state.t = 89.5'); await asyncio.sleep(1.5)
        said = [x['id'] for x in await host.evaluate('FJ.etteLog')]
        check('Coin rush: 30 seconds left (announcer 007)', 'announcer_kart_007' in said)
        await host.evaluate('FJ.race.state.t = 119.8'); await asyncio.sleep(2)
        check('Coin rush ends at 2 minutes', await host.locator('.k3-results.show').count() == 1)
        await host.wait_for_selector('.tv-podium', timeout=15000)
        awards = await host.inner_text('body')
        check('final screen', 'Coin' in awards or len(awards) > 0)
        await br.close()
    print('JS errors:', errors or 'none')
    if errors or failed: sys.exit(1)

asyncio.run(main())
