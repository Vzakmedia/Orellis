import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderSeoHead, resolveSeoPage, seoPaths, seoRobots, seoSitemap, siteOrigin } from '../src/website/seo.ts';

const dist = new URL('../dist/', import.meta.url);
const readBuild = path => readFile(new URL(path, dist), 'utf8');
const pathToDocument = path => path === '/' ? 'index.html' : `${path.slice(1)}/index.html`;

async function checkBuild() {
  const config = JSON.parse(await readFile(new URL('../.figma/make/site.json', import.meta.url), 'utf8'));
  assert.equal(config.robots?.index, false, 'Indexing requires separate release approval');
  assert.ok(!config.analytics?.googleAnalyticsId, 'Analytics requires separate release approval');
  assert.equal(await readBuild('robots.txt'), seoRobots(false));
  assert.equal(await readBuild('sitemap.xml'), seoSitemap());
  assert.match(await readBuild('orellis-theme.js'), /prefers-color-scheme: dark/);

  const documents = [
    ...seoPaths.map(path => [path, pathToDocument(path)]),
    ['/app-shell.html', 'app-shell.html'],
    ['/404.html', '404.html'],
  ];
  const checkedAssets = new Set();
  for (const [path, file] of documents) {
    const html = await readBuild(file);
    const page = resolveSeoPage(path);
    assert.ok(html.includes(renderSeoHead(page, false)), `${file}: route-specific SEO does not match`);
    assert.match(html, /<div id="root"><\/div>/, `${file}: missing application mount`);
    assert.match(html, /<script\b[^>]*src="[^"]*\/orellis-theme\.js"/, `${file}: missing pre-render appearance script`);
    assert.doesNotMatch(html, /googletagmanager\.com|google-analytics\.com/i, `${file}: unexpected analytics`);
    if (page.canonical) {
      assert.equal([...html.matchAll(/rel="canonical"/g)].length, 1, `${file}: expected one canonical URL`);
    } else {
      assert.doesNotMatch(html, /rel="canonical"|property="og:/, `${file}: private or fallback metadata is not public`);
    }
    const modules = [...html.matchAll(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"[^>]*>/g)];
    assert.ok(modules.length, `${file}: missing entry module`);
    for (const [, src] of modules) {
      const asset = new URL(src, siteOrigin).pathname.match(/\/assets\/([^/]+\.js)$/)?.[1];
      assert.ok(asset, `${file}: unknown entry module`);
      if (!checkedAssets.has(asset)) {
        await readBuild(`assets/${asset}`);
        checkedAssets.add(asset);
      }
    }
  }
  console.log(`Release build: ${documents.length} HTML documents verified; indexing and analytics remain disabled.`);
}

async function checkLive(origin) {
  // Fixed, credential-free public HTTP GET checks. Never invoke app APIs or follow redirects.
  const failures = [];
  async function probe(path, check) {
    try {
      const response = await fetch(new URL(path, origin), {
        method: 'GET', redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(8000),
      });
      check(response, await response.text());
    } catch (error) {
      failures.push(`${path}: ${error.message}`);
    }
  }
  const paths = [...seoPaths, '/website/production-release-check-not-found'];
  for (let i = 0; i < paths.length; i += 4) {
    await Promise.all(paths.slice(i, i + 4).map(path => probe(path, (response, html) => {
      const missing = path === '/website/production-release-check-not-found';
      assert.equal(response.status, missing ? 404 : 200, `HTTP ${response.status}; expected ${missing ? 404 : 200}`);
      assert.match(response.headers.get('content-type') ?? '', /^text\/html\b/i, 'Unexpected content type');
      assert.match(html, /<meta\b[^>]*name="robots"[^>]*content="noindex,\s*nofollow"/i, 'Missing pre-launch noindex');
      const canonical = resolveSeoPage(path).canonical;
      if (canonical) {
        assert.ok(html.includes(`rel="canonical" href="${siteOrigin}${canonical}"`), 'Canonical URL does not match');
      } else {
        assert.doesNotMatch(html, /rel="canonical"/i, 'Unexpected canonical URL');
      }
      if (missing) assert.match(html, /Page not found/i, 'Unexpected not-found document');
    })));
  }
  await probe('/robots.txt', (response, text) => {
    assert.equal(response.status, 200);
    assert.equal(text.trim(), seoRobots(false).trim(), 'Indexing lock differs from the approved pre-launch policy');
  });
  await probe('/sitemap.xml', (response, text) => {
    assert.equal(response.status, 200);
    const locations = xml => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, value]) => value).sort();
    assert.deepEqual(locations(text), locations(seoSitemap()), 'Unexpected sitemap URLs');
  });
  if (failures.length) {
    throw new Error(`Live public checks did not pass (${failures.length} of ${paths.length + 2}):\n${failures.join('\n')}`);
  }
  console.log(`Live public HTTP: ${paths.length + 2} read-only checks passed. No Auth, database or delivery checks were run.`);
}

try {
  if (process.argv.includes('--live')) {
    const args = process.argv.slice(2).filter(arg => arg !== '--live' && arg !== '--');
    if (args.length && (args.length !== 2 || args[0] !== '--origin')) throw new Error('Usage: pnpm verify:live [--origin https://preview.example.org]');
    const target = new URL(args[1] ?? siteOrigin);
    if (target.protocol !== 'https:' || target.href !== `${target.origin}/`) {
      throw new Error('--origin must be an HTTPS origin without credentials, a path, query, or fragment.');
    }
    await checkLive(target.origin);
  }
  else await checkBuild();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
