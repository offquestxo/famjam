// Stops the page zooming while the PartyKart gamepad is up, and gets it back to 1×
// if it zoomed anyway.
//
// Why: iOS Safari ignores user-scalable=no, so two thumbs landing together read as a
// pinch (or a quick double tap as a double-tap zoom). The gamepad then blocks the
// pinch-out with touch-action:none and the player is stuck zoomed in.
//
// Fix, while the guard is on:
//   1. Cancel every touchstart/touchmove/touchend on the document (non-passive,
//      capture), plus Safari's gesturestart/change/end and dblclick. The gamepad reads
//      touches itself, so it needs none of the browser's default handling.
//   2. If the visual viewport is still zoomed (scale > 1), rewrite the viewport meta
//      tag, which makes iOS and Android snap back to 1×.
//   3. If that does not work, show a "Fix zoom" button: it lifts the guard (and the
//      gamepad's touch-action:none) for a few seconds so the player can pinch out.
const META = 'width=device-width, initial-scale=1, maximum-scale=1, minimum-scale=1, user-scalable=no, viewport-fit=cover';

let active = 0;
let lifted = false;
const block = (e: Event) => { if (!lifted && e.cancelable) e.preventDefault(); };
const opts: AddEventListenerOptions = { passive: false, capture: true };
const EVENTS = ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'gestureend', 'dblclick'];

export const zoomScale = () => (window.visualViewport ? window.visualViewport.scale : 1);
export const isZoomed = () => zoomScale() > 1.01;

/** Snap a zoomed page back to 1× by rewriting the viewport meta tag. */
export function resetZoom() {
  let m = document.querySelector('meta[name=viewport]') as HTMLMetaElement | null;
  if (!m) { m = document.createElement('meta'); m.name = 'viewport'; document.head.appendChild(m); }
  // Changing the content (then restoring it) is what makes browsers re-apply the limits.
  m.content = META.replace('initial-scale=1', 'initial-scale=1.0001');
  requestAnimationFrame(() => { m!.content = META; window.scrollTo(0, 0); });
}

/**
 * Turn the guard on. `onZoomStuck(true)` is called when the page is zoomed and the
 * automatic reset did not fix it (show a Fix zoom button), and `(false)` once it is fine.
 * Returns a function that turns this guard off.
 */
export function guardZoom(onZoomStuck: (stuck: boolean) => void = () => {}) {
  if (active++ === 0) {
    for (const e of EVENTS) document.addEventListener(e, block, opts);
    document.documentElement.classList.add('fj-nozoom');
  }
  let tries = 0, timer = 0;
  const check = () => {
    if (!isZoomed()) { tries = 0; onZoomStuck(false); return; }
    if (tries++ < 2) { resetZoom(); clearTimeout(timer); timer = window.setTimeout(check, 350); return; }
    onZoomStuck(true);
  };
  const vv = window.visualViewport;
  vv?.addEventListener('resize', check);
  check();
  return () => {
    clearTimeout(timer);
    vv?.removeEventListener('resize', check);
    if (--active === 0) {
      for (const e of EVENTS) document.removeEventListener(e, block, opts);
      document.documentElement.classList.remove('fj-nozoom');
      lifted = false;
    }
  };
}

/** "Fix zoom" button: let the player pinch out for a few seconds, and reset again. */
export function unstickZoom(ms = 4000) {
  resetZoom();
  // Both the cancelled touches and the gamepad's touch-action:none stop a pinch, so lift both.
  lifted = true;
  document.documentElement.classList.add('fj-unstick');
  setTimeout(() => { lifted = false; document.documentElement.classList.remove('fj-unstick'); if (isZoomed()) resetZoom(); }, ms);
}
