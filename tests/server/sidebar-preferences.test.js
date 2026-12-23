import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileSlots, defaultSidebar, sidebarPreferences, validSidebar } from '../../src/shared/sidebar-preferences.js';
import { applyPersonalSettings } from '../../src/shared/personal-settings.js';
test('sidebar preferences preserve personal order without accepting injected routes or hiding settings', () => {
  const value = defaultSidebar();
  value.order.reverse();
  value.hidden = ['graph'];
  value.counts = false;
  assert.equal(validSidebar(value), true);
  assert.deepEqual(sidebarPreferences(JSON.stringify(value)), value);
  assert.equal(validSidebar({ ...value, hidden: ['settings'] }), false);
  assert.equal(validSidebar({ ...value, order: [...value.order, 'javascript:alert(1)'] }), false);
  assert.deepEqual(sidebarPreferences('broken'), defaultSidebar());
  const old = sidebarPreferences(JSON.stringify({ ...value, order: ['knowledge'], hidden: ['graph', 'unknown'] }));
  assert.equal(old.order[0], 'knowledge');
  assert.equal(validSidebar(old), true);
  assert.deepEqual(old.hidden, ['graph']);
  const previous = { ...defaultSidebar(), order: defaultSidebar().order.filter(id => id !== 'whiteboards') };
  assert.equal(validSidebar(previous), true);
  const upgraded = sidebarPreferences(JSON.stringify(previous));
  assert.equal(upgraded.order[upgraded.order.indexOf('bookmarks') + 1], 'whiteboards');
  const account = { members: [{ id: 'owner' }] };
  applyPersonalSettings(account, 'owner', { preferences: { sidebar: JSON.stringify(previous), lang: 'Русский' } });
  assert.equal(account._userPrefs.owner.lang, 'Русский');
});
test('sidebar preferences belong only to the requesting member', () => {
  const data = { members: [{ id: 'one' }, { id: 'two' }] };
  const one = defaultSidebar();
  one.hidden = ['files', 'graph'];
  applyPersonalSettings(data, 'one', { preferences: { sidebar: JSON.stringify(one) } });
  applyPersonalSettings(data, 'two', { preferences: { sidebar: JSON.stringify(defaultSidebar()) } });
  assert.deepEqual(JSON.parse(data._userPrefs.one.sidebar).hidden, ['files', 'graph']);
  assert.deepEqual(JSON.parse(data._userPrefs.two.sidebar).hidden, []);
  assert.throws(() => applyPersonalSettings(data, 'one', { preferences: { sidebar: JSON.stringify({ ...one, hidden: ['settings'] }) } }), /Invalid/);
});

test('mobile pins are distinct and backwards compatible', () => {
  const v = defaultSidebar();
  delete v.pins;
  assert.ok(validSidebar(v));
  assert.deepEqual(sidebarPreferences(JSON.stringify(v)).pins, ['projects', 'inbox']);
  for (const pins of [
    ['files', 'files'],
    ['home', 'files'],
    ['settings', 'graph'],
  ])
    assert.equal(validSidebar({ ...v, pins }), false);
  assert.ok(validSidebar({ ...v, pins: ['knowledge', 'files'] }));
});

test('mobile navigation upgrades two pins and accepts four distinct destinations', () => {
  assert.deepEqual(mobileSlots(defaultSidebar()), ['home', 'mytasks', 'projects', 'inbox']);
  const pins = ['graph', 'knowledge', 'files', 'whiteboards'];
  assert.deepEqual(mobileSlots(sidebarPreferences(JSON.stringify({ ...defaultSidebar(), pins }))), pins);
  assert.equal(validSidebar({ ...defaultSidebar(), pins: [...pins.slice(0, 3), 'graph'] }), false);
});
