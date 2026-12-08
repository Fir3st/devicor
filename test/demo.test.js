import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);

for (const readyState of ['loading', 'complete']) {
  test(`the demo waits for load and two frames (initially ${readyState})`, async () => {
    const html = await readFile(new URL('index.html', root), 'utf8');
    const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)[1];
    const window = new EventTarget();
    const page = { readyState, getElementById: () => ({ previousElementSibling: {} }), documentElement: new EventTarget() };
    page.querySelector = selector => selector === '#lookup-form' || selector === '#run' ? new EventTarget() : {};
    const frames = [];
    let runs = 0;
    runInNewContext(script.replace("await import('./devicor.js')", 'await library'), {
      window, document: page, navigator: { userAgent: 'test' }, screen: { width: 375, height: 812 }, devicePixelRatio: 3,
      location: { search: '' }, URLSearchParams, console,
      requestAnimationFrame: callback => frames.push(callback),
      library: { createDetector: () => ({ detect() { runs++; return new Promise(() => {}); } }) },
    });
    await Promise.resolve();
    assert.equal(runs, 0);
    if (readyState === 'loading') {
      assert.equal(frames.length, 0);
      page.documentElement.dispatchEvent(new Event('devicor:bridge-ready'));
      assert.equal(runs, 0);
      page.readyState = 'complete';
      window.dispatchEvent(new Event('load'));
      await Promise.resolve();
    }
    assert.equal(frames.length, 1);
    frames.shift()();
    assert.equal(runs, 0);
    assert.equal(frames.length, 1);
    frames.shift()();
    await Promise.resolve();
    assert.equal(runs, 1);
  });
}

test('the demo bootstrap does not require top-level await, which Safari 14 cannot parse', async () => {
  const html = await readFile(new URL('index.html', root), 'utf8');
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)[1];
  // This inline bootstrap only uses dynamic imports. Parsing it as a script
  // catches top-level await without running any browser calls.
  assert.doesNotThrow(() => new Script(script));
});

test('the demo loads the entire detector module graph from one release', async () => {
  const [html, manifest] = await Promise.all(['index.html', 'package.json']
    .map(name => readFile(new URL(name, root), 'utf8')));
  const { version, exports: entry } = JSON.parse(manifest);
  const map = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(map && map.index < html.indexOf('<script type="module">'), 'the import map must precede the demo module');
  assert.ok(html.includes(`await import('${entry}')`), 'the demo must use the mapped library entry');

  const { imports } = JSON.parse(map[1]);
  const graph = new Set([entry]);
  for (const specifier of graph) {
    assert.equal(imports[specifier], `${specifier}?v=${version}`, `${specifier} must not reuse an older cached URL`);
    const js = await readFile(new URL(specifier, root), 'utf8');
    for (const [, dependency] of js.matchAll(/^import\s[\s\S]*?\bfrom\s+['"](\.\/[^'"]+\.js)['"]/gm)) graph.add(dependency);
  }
});
