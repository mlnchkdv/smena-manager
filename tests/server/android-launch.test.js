import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { resolveAppLocation } from '../../src/shared/app-location.js';

test('Android quick access and localized install shortcuts resolve in the selected workspace', () => {
  const activity = readFileSync('android/src/team/smena/app/MainActivity.java', 'utf8');
  const routes = [...activity.matchAll(/new Section\("([a-z]+)"/g)].map(match => match[1]);
  assert.ok(routes.length >= 4);
  for (const route of routes) assert.equal(resolveAppLocation('/', '#' + route, {}).route, route);
  const shortcuts = readFileSync('android/res/xml/shortcuts.xml', 'utf8');
  const quick = [...shortcuts.matchAll(/android:action="team.smena.app\.([a-z]+)"/g)].map(match => match[1]);
  assert.deepEqual(quick, routes.slice(0, 4));
  for (const lang of ['ru', 'en']) {
    const manifest = JSON.parse(readFileSync('public/manifest-' + lang + '.json', 'utf8'));
    assert.equal(manifest.lang, lang);
    assert.equal(manifest.id, '/');
    assert.equal(manifest.start_url, '/');
    assert.equal(manifest.display, 'standalone');
    assert.deepEqual(
      manifest.shortcuts.map(item => item.url),
      quick.map(route => '/#' + route),
    );
    for (const icon of manifest.icons) {
      const png = readFileSync('public' + icon.src);
      assert.equal(png.readUInt32BE(0), 0x89504e47);
      assert.equal(icon.sizes, png.readUInt32BE(16) + 'x' + png.readUInt32BE(20));
    }
  }
});
