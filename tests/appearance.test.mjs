import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const bootstrap = read('public/orellis-theme.js');
const key = 'orellis-appearance-v1';

function mockBrowser({ dark = false, saved, storageBlocked = false } = {}) {
  const handlers = new Map(), dataset = {}, colors = [];
  const media = { matches: dark, addEventListener(name, handler) { handlers.set(`system-${name}`, handler); } };
  const window = {
    matchMedia(query) { assert.equal(query, '(prefers-color-scheme: dark)'); return media; },
    addEventListener(name, handler) { handlers.set(name, handler); },
    dispatchEvent() {},
  };
  const document = { documentElement: { dataset }, querySelector: () => ({ setAttribute: (_, value) => colors.push(value) }) };
  const localStorage = {
    getItem(name) { assert.equal(name, key); if (storageBlocked) throw Error(); return saved; },
    setItem(name, value) { assert.equal(name, key); if (storageBlocked) throw Error(); saved = value; },
  };
  runInNewContext(bootstrap, { window, document, localStorage, Event });
  return {
    dataset, colors, saved: () => saved,
    choose: detail => handlers.get('orellis-appearance-change')({ detail }),
    changeSystem(value) { media.matches = value; handlers.get('system-change')(); },
    fromStorage: (newValue, eventKey = key) => handlers.get('storage')({ key: eventKey, newValue }),
  };
}

test('System is the default and updates with the OS, while explicit modes persist', () => {
  const browser = mockBrowser({ dark: true });
  assert.deepEqual(browser.dataset, { themeMode: 'system', theme: 'dark' });
  assert.equal(browser.colors.at(-1), '#0d1522');
  browser.choose('light');
  browser.changeSystem(false);
  browser.changeSystem(true);
  assert.deepEqual(browser.dataset, { themeMode: 'light', theme: 'light' });
  assert.equal(browser.saved(), 'light');
  assert.equal(browser.colors.at(-1), '#0A2240');
  assert.equal(mockBrowser({ dark: true, saved: browser.saved() }).dataset.theme, 'light');
  browser.choose('dark');
  assert.equal(browser.dataset.theme, 'dark');
  browser.choose('system');
  browser.changeSystem(false);
  assert.deepEqual(browser.dataset, { themeMode: 'system', theme: 'light' });
});

test('same-origin tabs stay in sync and a blocked store does not disable the controls', () => {
  const browser = mockBrowser({ saved: 'unexpected' });
  assert.equal(browser.dataset.themeMode, 'system');
  browser.fromStorage('dark', 'unrelated');
  assert.equal(browser.dataset.theme, 'light');
  browser.fromStorage('dark');
  assert.equal(browser.dataset.theme, 'dark');
  browser.fromStorage(null, null);
  assert.equal(browser.dataset.theme, 'light');
  const restricted = mockBrowser({ storageBlocked: true });
  restricted.choose('dark');
  restricted.choose('not-a-mode');
  assert.equal(restricted.dataset.themeMode, 'dark');
});

test('dark appearance foreground and status token pairs meet WCAG AA', () => {
  const css = read('src/theme.css');
  const colors = Object.fromEntries([...css.matchAll(/--appearance-([\w-]+): #(......);/g)].map(([, key, color]) => [key, color]));
  const luminance = color => color.match(/../g).map(channel => parseInt(channel, 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
  const pairs = ['ink:surface', 'copy:raised', 'muted:inset', 'gold:warm-strong', 'green:green-fill', 'red:red-fill', 'blue:blue-fill', 'violet:violet-fill'];
  for (const pair of pairs) {
    const [a, b] = pair.split(':').map(key => luminance(colors[key]));
    assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, pair);
  }
});
