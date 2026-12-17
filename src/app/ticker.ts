/**
 * Browsers stop requestAnimationFrame in hidden tabs. The host must keep the run alive for everybody
 * when it switches tabs, so a worker timer (not throttled) takes over while the page is hidden.
 */
export function hiddenTicker(tick: (dt: number) => void) {
  const src = 'let h;onmessage=e=>{clearInterval(h);if(e.data)h=setInterval(()=>postMessage(0),16)}';
  const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  let last = 0;
  w.onmessage = () => { const now = performance.now(), dt = (now - last) / 1000; last = now; if (document.hidden) tick(dt); };
  const sync = () => { last = performance.now(); w.postMessage(document.hidden); };
  document.addEventListener('visibilitychange', sync);
  sync();
}
