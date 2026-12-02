"""PartyKart end to end: a TV and two landscape phones (touch, mobile emulation).

Checks the 3D race renders, the two-thumb gamepad (steer + gas at once, sliding between
buttons), the phone relay (place, lap, mini-map), the pinch-zoom guard, and that the
race finishes with results. Idle karts drive themselves (?autopilot=1) so the race ends.

Start the server first (npm run dev), then: npm run test:kart"""
import asyncio, os, sys, time
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'test', os.environ.get('SHOTS', 'shots')); os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('BASE_URL', 'http://127.0.0.1:8787')
errors, failed = [], []
def check(name, ok, extra=''):
    print(('OK  ' if ok else 'FAIL'), name, extra, flush=True)
    if not ok: failed.append(name)

async def touch(cdp, kind, pts):
    await cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in pts]})

async def center(page, sel):
    b = await page.locator(sel).bounding_box()
    return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2

async def pinch(cdp, cx, cy, steps=8):
    """Two fingers land together and spread apart (what two thumbs do by accident):
    Chromium's own pinch gesture (which zooms the page like a real pinch), then raw touches."""
    await cdp.send('Input.synthesizePinchGesture', {'x': cx, 'y': cy, 'scaleFactor': 2.5, 'gestureSourceType': 'touch'})
    await touch(cdp, 'touchStart', [(0, (cx - 20, cy)), (1, (cx + 20, cy))])
    for i in range(1, steps + 1):
        await touch(cdp, 'touchMove', [(0, (cx - 20 - i * 18, cy - i * 4)), (1, (cx + 20 + i * 18, cy + i * 4))])
        await asyncio.sleep(0.02)
    await touch(cdp, 'touchEnd', [])

async def like_ios(ctx):
    """Make Chromium zoom like iOS Safari: user-scalable=no is ignored, and rewriting the
    viewport tag cannot turn zoom off (so only the touch guard or the player can fix it)."""
    await ctx.add_init_script("""(() => {
      const fix = m => { if (m.name === 'viewport') m.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover'); };
      new MutationObserver(rs => rs.forEach(r => r.addedNodes.forEach(n => n.nodeName === 'META' && fix(n)))).observe(document, { childList: true, subtree: true });
      Object.defineProperty(HTMLMetaElement.prototype, 'content', { get() { return this.getAttribute('content'); },
        set(v) { if (this.name !== 'viewport') this.setAttribute('content', v); }, configurable: true });
    })();""")

async def tap_visual(page, cdp, sel):
    """Tap an element while the page may be zoomed. DevTools touch points are relative to
    the visible (zoomed) window, in page pixels."""
    x, y = await page.evaluate("""s => { const r = document.querySelector(s).getBoundingClientRect(), v = visualViewport;
      return [r.left + r.width / 2 - v.offsetLeft, r.top + r.height / 2 - v.offsetTop]; }""", sel)
    await touch(cdp, 'touchStart', [(0, (x, y))]); await asyncio.sleep(0.05); await touch(cdp, 'touchEnd', [])

# A racer's input as the TV's race sim sees it.
TV_INPUT = "n => FJ.race.state.karts.find(k => k.name === n).input"

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=['--no-sandbox'])
        host = await (await br.new_context(viewport={'width': 1600, 'height': 900})).new_page()
        host.on('pageerror', lambda e: errors.append('HOST: ' + str(e)))
        await host.goto(URL + '/host?autopilot=1'); await host.wait_for_selector('.tv-code')
        code = (await host.inner_text('.tv-code')).strip()
        phones = []
        for name, age in [('Ava', 'kid'), ('Ben', 'adult')]:
            ctx = await br.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True, device_scale_factor=2)
            if name == 'Ben': await like_ios(ctx)
            pg = await ctx.new_page()
            pg.on('pageerror', lambda e, n=name: errors.append(n + ': ' + str(e)))
            await pg.goto(f'{URL}/play?room={code}')
            await pg.wait_for_selector('#name'); await pg.fill('#name', name)
            await pg.click(f'[data-age="{age}"]'); await pg.click('#go')
            phones.append(pg)
        await asyncio.sleep(1)
        a, b = phones
        cdp_a, cdp_b = await a.context.new_cdp_session(a), await b.context.new_cdp_session(b)

        # Control: like iOS (which ignores user-scalable=no), a lobby pinch zooms. This proves the test sees zoom.
        await pinch(cdp_b, 420, 200); await asyncio.sleep(0.5)
        lobby_scale = await b.evaluate('visualViewport.scale')
        check('control: pinch zooms when nothing stops it', lobby_scale > 1.05, f'scale {lobby_scale}')

        await host.click('[data-tab="Family"]'); await host.click('[data-game="party-kart"]')
        # Garage (Phase 8b): each phone picks a kart body; two open, two locked on a new phone.
        await a.wait_for_selector('.gcards', timeout=10000); await host.wait_for_selector('.garage-row', timeout=10000)
        check('TV garage lists the racers', await host.locator('.garage-row').count() == 2)
        check('new phone: 2 bodies open, 2 locked', await a.locator('.gcard.locked').count() == 2 and await a.locator('.gcard:not(.locked)').count() == 2)
        await a.click('[data-body="2"]'); await asyncio.sleep(0.5)
        check('phone picks Zippy', await a.locator('.gcard.on[data-body="2"]').count() == 1)
        check('TV shows the pick', 'Zippy' in await host.inner_text('.garage-row:has-text("Ava")'))
        await host.screenshot(path=f'{OUT}/kart_tv_garage.png'); await a.screenshot(path=f'{OUT}/kart_phone_garage.png')
        await a.click('[data-ready]'); await asyncio.sleep(0.3)
        check('ready shows on the TV', await host.locator('.garage-row.ready').count() == 1)
        await b.wait_for_selector('[data-ready]'); await b.locator('[data-ready]').dispatch_event('click')
        await a.wait_for_selector('.kp', state='attached', timeout=10000); await asyncio.sleep(1.5)
        check('racers bring their body', await host.evaluate("FJ.race.state.karts.find(k => k.name === 'Ava').body") == 2)
        if not await b.locator('.kp').count(): await b.screenshot(path=f'{OUT}/kart_debug_b.png'); print('B screen:', (await b.evaluate('document.body.innerText'))[:300])
        await host.wait_for_selector('.k3-stage canvas', timeout=10000)
        check('TV renders the 3D race', await host.locator('.k3-stage canvas').count() == 1)
        check('TV camera toggle (Split cam, Overview)', await host.locator('.k3-cam [data-cam="split"]').count() == 1 and await host.locator('.k3-cam [data-cam="map"]').count() == 1)
        check('phones show the landscape gamepad', not await a.evaluate("document.querySelector('.kp').classList.contains('rot')"))
        await asyncio.sleep(0.3)
        # Phone B starts the race zoomed in, and (like iOS) the page cannot reset it: Fix zoom appears.
        await asyncio.sleep(1)
        check('stuck zoom shows the Fix zoom button', await b.locator('.kp-fixzoom').is_visible())
        await tap_visual(b, cdp_b, '.kp-fixzoom'); await asyncio.sleep(0.2)
        for _ in range(4):  # pinch out in a few strokes, like a player would
            if await b.evaluate('visualViewport.scale') <= 1.01: break
            vw, vh = await b.evaluate('[visualViewport.width, visualViewport.height]')
            await cdp_b.send('Input.synthesizePinchGesture', {'x': vw / 2, 'y': vh / 2, 'scaleFactor': 0.5, 'gestureSourceType': 'touch'})
            await asyncio.sleep(0.3)
        await asyncio.sleep(0.6)
        check('Fix zoom lets the player pinch back to 1x', await b.evaluate('visualViewport.scale') <= 1.01, f"scale {await b.evaluate('visualViewport.scale')}")
        await asyncio.sleep(4)  # guard back on
        check('Fix zoom button goes away', await b.locator('.kp-fixzoom').is_hidden())
        await asyncio.sleep(3.2)  # countdown

        # Two thumbs: gas held, steering thumb slides from RIGHT to LEFT without lifting.
        gx, gy = await center(a, '[data-k="G"]'); rx, ry = await center(a, '[data-k="R"]'); lx, ly = await center(a, '[data-k="L"]')
        await touch(cdp_a, 'touchStart', [(0, (gx, gy))])
        await touch(cdp_a, 'touchStart', [(0, (gx, gy)), (1, (rx, ry))])
        await asyncio.sleep(0.2)
        on = await a.evaluate("[...document.querySelectorAll('.kp-btn.on')].map(b => b.dataset.k).sort().join('')")
        check('gas + right held together', on == 'GR', on)
        tv = await host.evaluate(TV_INPUT, 'Ava')
        check('TV gets the phone input (gas + right)', tv['gas'] and tv['steer'] == 1, tv)
        for i in range(1, 9):
            await touch(cdp_a, 'touchMove', [(0, (gx, gy)), (1, (rx + (lx - rx) * i / 8, ry))]); await asyncio.sleep(0.03)
        on = await a.evaluate("[...document.querySelectorAll('.kp-btn.on')].map(b => b.dataset.k).sort().join('')")
        check('steering thumb slides to left', on == 'GL', on)
        # Gas thumb slides down onto brake.
        bx, by = await center(a, '[data-k="B"]')
        await touch(cdp_a, 'touchMove', [(0, (bx, by)), (1, (lx, ly))]); await asyncio.sleep(0.1)
        on = await a.evaluate("[...document.querySelectorAll('.kp-btn.on')].map(b => b.dataset.k).sort().join('')")
        check('gas thumb slides to brake', on == 'BL', on)
        await touch(cdp_a, 'touchEnd', []); await asyncio.sleep(0.1)
        check('all released', await a.locator('.kp-btn.on').count() == 0)

        # The zoom bug: two thumbs pinching on the gamepad must not zoom the page, even with zoom allowed (iOS).
        for _ in range(3): await pinch(cdp_b, 420, 250)
        await asyncio.sleep(0.5)
        scale = await b.evaluate('visualViewport.scale')
        check('pinch on the gamepad does not zoom', scale <= 1.01, f'scale {scale}')
        # Double tap on the item slot must not zoom either.
        ix, iy = await center(b, '.kp-item')
        for _ in range(2):
            await touch(cdp_b, 'touchStart', [(0, (ix, iy))]); await touch(cdp_b, 'touchEnd', []); await asyncio.sleep(0.08)
        await asyncio.sleep(0.4)
        check('double tap does not zoom', await b.evaluate('visualViewport.scale') <= 1.01)

        # Let the race run (idle karts drive themselves) and check the phone relay.
        await asyncio.sleep(9)
        place = await a.inner_text('.kp-place b')
        check('phone shows its place', '/' in place, place)
        drawn = await a.evaluate("(() => { const c = document.querySelector('.kp-map'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })()")
        check('mini-map drawn', drawn > 500, drawn)
        check('TV standings', await host.locator('.k3-stand .row').count() == 4)
        await host.screenshot(path=f'{OUT}/kart_tv_split1.png'); await a.screenshot(path=f'{OUT}/kart_phone.png')
        # Split cam (Phase 8a): send one kart far back; the screen splits so it stays on screen.
        await host.evaluate("(() => { const ks = FJ.race.state.karts, lead = Math.max(...ks.map(k => k.s)); const k = ks.find(k => k.name === 'Ben'); k.s = lead - 160; })()")
        await asyncio.sleep(3)
        panes = await host.evaluate("[...document.querySelectorAll('.k3-pane')].filter(p => p.style.display !== 'none').length")
        check('split cam: a kart far behind gets its own view', panes >= 2, panes)
        ben_tag = await host.evaluate("[...document.querySelectorAll('.k3-tag')].some(t => t.textContent === 'Ben' && t.style.display !== 'none')")
        check('split cam: last place is on screen', ben_tag)
        await host.screenshot(path=f'{OUT}/kart_tv_split2.png')
        await host.click('.k3-cam [data-cam="map"]'); await asyncio.sleep(1.5)
        await host.screenshot(path=f'{OUT}/kart_tv_overview.png')
        await host.click('.k3-cam [data-cam="split"]')
        # Side-shove: a quick double tap on RIGHT reaches the TV as one shove.
        rx, ry = await center(a, '[data-k="R"]')
        for _ in range(2):
            await touch(cdp_a, 'touchStart', [(0, (rx, ry))]); await touch(cdp_a, 'touchEnd', []); await asyncio.sleep(0.09)
        await asyncio.sleep(0.4)
        tv = await host.evaluate(TV_INPUT, 'Ava')
        check('double tap RIGHT sends a shove', tv.get('shove') == 1 and tv.get('shoveDir') == 1, tv)
        # Rotation lock: the page stays portrait, so the pad is drawn sideways and must still drive.
        await b.set_viewport_size({'width': 390, 'height': 844}); await asyncio.sleep(0.4)
        check('portrait draws the pad sideways', await b.evaluate("document.querySelector('.kp').classList.contains('rot')"))
        gx, gy = await center(b, '[data-k="G"]'); lx, ly = await center(b, '[data-k="L"]')
        await touch(cdp_b, 'touchStart', [(0, (gx, gy)), (1, (lx, ly))]); await asyncio.sleep(0.4)
        on = await b.evaluate("[...document.querySelectorAll('.kp-btn.on')].map(b => b.dataset.k).sort().join('')")
        check('sideways pad: gas + left', on == 'GL', on)
        tv = await host.evaluate(TV_INPUT, 'Ben')
        check('TV gets the sideways pad input', tv['gas'] and tv['steer'] == -1, tv)
        await b.screenshot(path=f'{OUT}/kart_phone_portrait.png')
        await touch(cdp_b, 'touchEnd', [])
        await b.set_viewport_size({'width': 844, 'height': 390})

        t0 = time.time()
        while time.time() - t0 < 150 and not await host.locator('.tv-podium').count():
            if await host.locator('.k3-results.show').count() and not os.path.exists(f'{OUT}/kart_tv_results.png'):
                await host.screenshot(path=f'{OUT}/kart_tv_results.png')
            await asyncio.sleep(1)
        check('race finishes with a podium', await host.locator('.tv-podium').count() > 0, f'{time.time() - t0:.0f}s')
        said = [x['id'] for x in await host.evaluate('FJ.etteLog')]
        want = ['announcer_kart_001', 'announcer_kart_003', 'announcer_kart_004']
        check('announcer calls the race (countdown, winner, results)', all(w in said for w in want), str([w for w in want if w not in said]))
        check('gamepad gone after the race', await a.locator('.kp').count() == 0)
        check('zoom guard released after the race', not await a.evaluate("document.documentElement.classList.contains('fj-nozoom')"))
        await host.screenshot(path=f'{OUT}/kart_tv_final.png')
        await br.close()
    print('JS errors:', errors or 'none')
    if errors or failed: sys.exit(1)

asyncio.run(main())
