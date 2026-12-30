import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { seoPaths } from '../src/website/seo.ts';
import { mobileLaunchLayout, mobileLaunchMessage, mobileLaunchName, mobileLaunchStatus } from '../src/mobile-launch.ts';

const target = process.argv[2];
assert.ok(target === 'hostinger' || target === 'mobile', 'Choose hostinger or mobile.');
const repo = new URL('../', import.meta.url);
const destination = `build/distribution/${target}/`;
const output = new URL(destination, repo);
process.chdir(fileURLToPath(repo));
delete process.env.FIGMA_PUBLIC_URL;

await build({ mode: target === 'mobile' ? 'mobile' : 'production', build: { outDir: fileURLToPath(output), emptyOutDir: true } });
const get = file => readFile(new URL(file, output), 'utf8');
const put = (file, text) => writeFile(new URL(file, output), text, 'utf8');

for (const route of seoPaths) {
  const html = await get(route === '/' ? 'index.html' : `${route.slice(1)}/index.html`);
  assert.match(html, /name="robots" content="noindex, nofollow"/, `${route}: expected noindex`);
  assert.match(html, /<script\b[^>]*src="\/assets\/[^"]+\.js"/, `${route}: expected a local release asset`);
}
assert.match(await get('404.html'), /Page not found/i);
assert.match(await get('robots.txt'), /^Disallow: \/$/m);

if (target === 'hostinger') {
  assert.doesNotMatch(await get('index.html'), /data-native-launch|orellis-native-start/);
  await copyFile(new URL('deploy/hostinger.htaccess', repo), new URL('.htaccess', output));
} else {
  // Only edit the native artifact. It boots the existing workspace from bundled
  // assets without setting a remote Capacitor server URL.
  const workspace = (await get('workspace/index.html'))
    .replace(/<link rel="manifest"[^>]*>/, '<script src="/orellis-native-start.js"></script>')
    .replace('<div id="root"></div>', `<div id="root"><main class="${mobileLaunchLayout}" data-native-launch="static">
      <div class="w-full max-w-sm">
        <div class="mb-5 flex h-40 items-center justify-center"><picture>
          <source type="image/webp" srcset="/images/orellis-emblem.webp">
          <img src="/images/orellis-emblem.png" alt="" width="160" height="136">
        </picture></div>
        <p class="${mobileLaunchName}">Orellis Care Partners</p>
        <p role="status" class="${mobileLaunchStatus}">${mobileLaunchMessage}</p>
      </div>
    </main></div>`);
  assert.match(workspace, /<script src="\/orellis-native-start\.js"><\/script>/);
  assert.ok(workspace.includes('data-native-launch="static"'), 'Expected the pre-JavaScript mobile launch screen.');
  assert.doesNotMatch(workspace, /rel="manifest"|rel="canonical"/);
  for (const file of ['images/orellis-emblem.webp', 'images/orellis-emblem.png', 'images/orellis-original-logo.jpeg']) await readFile(new URL(file, output));
  await put('orellis-native-start.js', `if (location.pathname === '/' && !location.search && !location.hash) history.replaceState(history.state, '', '/workspace');\n`);
  await put('index.html', workspace);
}

console.log(`Prepared ${target} files in ${destination}. No deploy or store submission was performed.`);
