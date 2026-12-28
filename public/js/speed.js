// Only on the page while the module "Tốc độ website" is on. Sends the three measurements when the visitor leaves.
const visit = { visit: Math.random().toString(36).slice(2) + Date.now().toString(36), page: location.pathname };
let unsent = false;
for (const watch of [webVitals.onLCP, webVitals.onINP, webVitals.onCLS]) watch((m) => { visit[m.name.toLowerCase()] = m.value; unsent = true; });
// On window, so it runs after the library's own listener has reported the final values.
addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden' || !unsent) return;
  navigator.sendBeacon('/api/speed', JSON.stringify(visit));
  unsent = false;
});
