(() => {
  const key = 'orellis-appearance-v1';
  const root = document.documentElement;
  const scheme = window.matchMedia('(prefers-color-scheme: dark)');
  const isMode = value => value === 'light' || value === 'dark' || value === 'system';
  let mode = 'system';
  try {
    const saved = localStorage.getItem(key);
    if (isMode(saved)) mode = saved;
  } catch { /* Appearance remains usable in memory when storage is blocked. */ }

  function apply() {
    const theme = mode === 'system' ? (scheme.matches ? 'dark' : 'light') : mode;
    root.dataset.themeMode = mode;
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0d1522' : '#0A2240');
    window.dispatchEvent(new Event('orellis-appearance-applied'));
  }

  window.addEventListener('orellis-appearance-change', event => {
    if (!isMode(event.detail)) return;
    mode = event.detail;
    try { localStorage.setItem(key, mode); } catch { /* In-memory choice still applies. */ }
    apply();
  });
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    mode = isMode(event.newValue) ? event.newValue : 'system';
    apply();
  });
  const systemChanged = () => { if (mode === 'system') apply(); };
  if (scheme.addEventListener) scheme.addEventListener('change', systemChanged);
  else scheme.addListener(systemChanged);
  apply();
})();
