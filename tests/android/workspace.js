// Standalone integration runner. Never connects a real Google account or production storage.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { OAuth2Client } from 'google-auth-library';
import { _android, chromium } from 'playwright';
import { preview } from 'vite';
import { isolatedApiEnvironment } from '../e2e/environment.js';

const desktop = process.argv.includes('--desktop');
const pkg = 'team.smena.app.sandbox';
const origin = 'http://127.0.0.1:5187';
const dir = resolve('.data/e2e/android-' + randomUUID());
const credential = randomUUID();
const audience = 'sandbox.apps.googleusercontent.com';
Object.assign(process.env, isolatedApiEnvironment, {
  NODE_ENV: 'test',
  SMENA_API_PORT: '3187',
  GOOGLE_CLIENT_ID: audience,
  GOOGLE_LOCALHOST_ENABLED: 'true',
  ACCESS_ID_LOGIN_ENABLED: 'false',
  DATABASE_PATH: dir + '/workspace.json',
  UPLOADS_PATH: dir + '/uploads',
  BACKUPS_PATH: dir + '/backups',
});
OAuth2Client.prototype.verifyIdToken = async request => {
  assert.deepEqual(request, { idToken: credential, audience });
  return { getPayload: () => ({ email: 'e2e@example.test', email_verified: true }) };
};
const { app } = await import('../../src/server/app.js');
const { initWorkspaceStore } = await import('../../src/server/workspace-store.js');
await initWorkspaceStore();
const api = app.listen(3187, '127.0.0.1');
await once(api, 'listening');
const web = await preview({ preview: { host: '127.0.0.1', port: 5187, strictPort: true } });
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', timeout: 30000 }).trim();
let browser, device, page;
const errors = [];
async function open(launch = ['-a', 'team.smena.app.files']) {
  if (desktop) {
    browser ??= await chromium.launch();
    page ??= await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
    await page.goto(origin + '/#files');
  } else {
    assert.equal(adb('shell', 'getprop', 'ro.kernel.qemu'), '1');
    adb('reverse', 'tcp:5187', 'tcp:5187');
    adb('shell', 'am', 'force-stop', pkg);
    adb('shell', 'am', 'start', '-W', '-n', pkg + '/team.smena.app.MainActivity', ...launch);
    [device] = await _android.devices();
    if (!launch.length) {
      // The workflow ships adb/UI Automator, not the optional Playwright Android driver.
      let bounds,
        xml = '';
      for (let attempt = 0; attempt < 4 && !bounds; attempt++) {
        const path = '/sdcard/journal-' + attempt + '.xml';
        const result = adb('shell', 'uiautomator', 'dump', path);
        if (result.includes('dumped')) {
          xml = adb('exec-out', 'cat', path);
          const node = xml.match(/<node\b[^>]*resource-id="[^"]*\/pinned_journal"[^>]*>/)?.[0];
          bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
        }
        if (!bounds) await delay(350);
      }
      if (!bounds) console.log('Launcher IDs', xml.match(/resource-id="[^"]+"/g));
      assert.ok(bounds, 'Pinned journal should survive a cold start');
      const [, left, top, right, bottom] = bounds.map(Number);
      adb('shell', 'input', 'tap', String((left + right) >> 1), String((top + bottom) >> 1));
    }
    const view = await device.webView({ pkg }, { timeout: 20000 });
    page = await view.page();
    await page.waitForURL(origin + '/**', { timeout: 20000 });
  }
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', r => {
    if (r.status() >= 500) errors.push(r.status() + ' ' + new URL(r.url()).pathname);
  });
}
async function login() {
  await page.addInitScript(base => {
    if (location.origin === base && window === top)
      window.SmenaGoogle = {
        postMessage(msg) {
          if (msg === 'sign-in') this.requested = true;
        },
      };
  }, origin);
  // Simulate an interrupted shutdown that left a local marker but no server cookie.
  await page.evaluate(() => localStorage.setItem('smena.session.v1', 'cookie'));
  await page.reload();
  const button = page.locator('#google-signin button');
  await button.waitFor();
  assert.equal(await page.locator('#l-access').count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('smena.session.v1')), null);
  for (const [value, status] of [
    ['', 0],
    ['expired', 401],
    [credential, 200],
  ]) {
    await button.click();
    assert.ok(await button.isDisabled());
    const response = status && page.waitForResponse(origin + '/api/auth/google');
    await page.evaluate(value => {
      const channel = window.SmenaGoogle;
      if (!channel.requested) throw Error('Account selection was not requested');
      channel.requested = false;
      channel.onmessage({ data: value });
    }, value);
    if (status) assert.equal((await response).status(), status);
    if (status === 401) await page.locator('[role="alert"],.alert.danger').first().waitFor();
  }
  console.log('Mock account picker: cancel, 401, retry, server session OK');
  await page.locator('#o-ws').fill('E2E Team');
  await page.locator('#o-url').fill('e2e-team');
  await page.locator('#onb-next').click();
  await page.locator('#onb-next').click();
  await page.locator('#o-proj').fill('3DGS');
  await page.locator('#onb-next').click();
  await page.locator('[data-a="onbNext"][data-skip="1"]').click();
  await page.locator('[data-a="onbFinish"]').click();
  await saved();
  return await page.evaluate(async () => {
    const { data } = await (await fetch('/api/workspace')).json();
    const id = data.projects[0].id;
    const enabled = await fetch('/api/research/projects/' + id + '/commands', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationId: crypto.randomUUID(), action: 'enable', enabled: true }),
    });
    if (!enabled.ok) throw Error('Research setup ' + enabled.status);
    return id;
  });
}
async function saved() {
  await delay(800);
  await page.locator('#sync-indicator[data-state="saved"]').waitFor({ state: 'attached' });
}
async function check(route) {
  const key = route.split('/')[0];
  await page.locator('#main-content[data-keep^="c:' + key + ':"]').waitFor();
  await page.waitForFunction(() => {
    const el = document.querySelector('#main-content');
    return el?.innerText.trim().length > 1 && !el.querySelector(':scope > [aria-busy=true]');
  });
  assert.equal(await page.locator('#main-content .fullstate .code,#main-content .fullstate .err').count(), 0, route);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), route + ' overflow');
  assert.equal(new URL(page.url()).origin, origin);
}
async function backInSection(route, button, overlay) {
  const url = page.url();
  await page.locator(button).first().click();
  await page.locator(overlay).waitFor({ state: 'attached' });
  if (desktop) await page.keyboard.press('Escape');
  else adb('shell', 'input', 'keyevent', 'BACK');
  await page.locator(overlay).waitFor({ state: 'detached' });
  assert.equal(page.url(), url, route + ' Back should dismiss the panel before navigating');
  await check(route);
}
async function checkSearchBack(selector) {
  const waitForKeyboard = async shown => {
    // The resized WebView can report its final height before the IME has
    // finished handling Back. Check Android's own state before the next key.
    for (let i = 0; i < 20; i++) {
      if (adb('shell', 'dumpsys', 'input_method').includes('mInputShown=' + shown)) return;
      await delay(100);
    }
    assert.fail('Unexpected keyboard state while testing ' + selector);
  };
  const field = page.locator(selector);
  const url = page.url();
  const height = await page.evaluate(() => innerHeight);
  await field.click();
  await field.fill('3DGS');
  await page.waitForFunction(h => innerHeight < h - 120, height);
  await waitForKeyboard(true);
  adb('shell', 'input', 'keyevent', 'BACK');
  await page.waitForFunction(h => innerHeight >= h - 2, height);
  await waitForKeyboard(false);
  assert.equal(await field.inputValue(), '3DGS', 'First Back should only hide the keyboard');
  adb('shell', 'input', 'keyevent', 'BACK');
  await page.waitForFunction(id => document.querySelector(id)?.value === '', selector);
  // An input handler can re-focus the replacement field on the next frame.
  await delay(500);
  assert.equal(page.url(), url, 'Clearing search must keep the original catalog open');
  assert.ok(await page.evaluate(h => innerHeight >= h - 2, height), 'Keyboard reopened after clearing ' + selector);
  assert.equal(await field.evaluate(el => el === document.activeElement), false);
}
async function sections(project) {
  const routes = [
    'home',
    'inbox',
    'mytasks',
    'favorites',
    'notifications',
    'search',
    'overview',
    'projects',
    'files',
    'tasks',
    'calendar',
    'timeline',
    'knowledge',
    'bookmarks',
    'whiteboards',
    'graph',
    'members',
    'teams',
    'activity',
    'settings',
    'archive',
    'project/' + project + '/board',
    'project/' + project + '/research',
  ];
  for (const [lang, pref] of [
    ['ru', 'Русский'],
    ['en', 'English (US)'],
  ]) {
    await page.goto(origin + '/e2e-team/settings/language');
    await page.locator('select[data-k="lang"]').selectOption(pref);
    await saved();
    for (const width of [320, 390, 768]) {
      const height = width === 320 ? 640 : width === 390 ? 844 : 1024;
      if (desktop) await page.setViewportSize({ width, height });
      else adb('shell', 'wm', 'size', width + 'x' + height);
      await page.waitForFunction(w => innerWidth === w, width);
      for (const route of routes) {
        await page.goto(origin + '/e2e-team/' + route, { waitUntil: 'domcontentloaded' });
        await check(route);
        if (route.endsWith('/research')) await page.locator('.research-catalog-tools').waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.lang.slice(0, 2)), lang);
        if (route === 'files') {
          await backInSection(route, '#files-filter-toggle', '.files-filter-options.is-mobile[open]');
          await page.locator('#file-upload-trigger').click();
          const panel = page.locator('.files-upload-menu[open] > div').first();
          await panel.waitFor();
          assert.ok(
            await panel.evaluate(el => {
              const r = el.getBoundingClientRect();
              for (let x = r.left + 8; x < r.right - 8; x += 10)
                for (let y = r.top + 8; y < r.bottom - 8; y += 10) if (!el.contains(document.elementFromPoint(x, y))) return false;
              return true;
            }),
            'An element outside the file menu captured a tap',
          );
          await page.locator('#file-upload-trigger').click();
          await panel.waitFor({ state: 'hidden' });
        }
        if (!desktop && route === 'settings') {
          const toggle = page.locator('[data-a=toggleSettingsSearch]');
          await toggle.click();
          await page.locator('#settings-find-mobile').waitFor();
          await toggle.click();
          const picker = page.locator('#settings-section');
          if (width >= 720) {
            await picker.waitFor({ state: 'hidden' });
            await page.locator('.set-nav .sitem[aria-current=page]').waitFor();
          } else await picker.waitFor();
        }
        if (route === 'knowledge' && width <= 390)
          await backInSection(route, '.knowledge-content .knowledge-mobile-folder-button', '.knowledge-shell.folders-open');
        if (!desktop && width === 320) {
          if (route === 'files') await checkSearchBack('#workspace-file-q');
          if (route === 'knowledge') await checkSearchBack('#knowledge-search');
        }
        if (route === 'graph') {
          await backInSection(route, '.graph-filter-toggle', '.graph-toolbar.options-open');
          await backInSection(route, '[data-a=toggleGraphFocus]', '.graph-page.is-focused');
        }
        if (!desktop && ['files', 'knowledge', 'graph', 'whiteboards'].includes(route))
          await page.screenshot({ path: 'android/build/test-' + lang + '-' + width + '-' + route + '.png' });
      }
      console.log(lang, width, routes.length, 'routes OK');
    }
  }
}
try {
  await open();
  const project = await login();
  if (!desktop) await device.close();
  await open();
  await check('files');
  console.log('Files shortcut restored a signed-in workspace');
  assert.deepEqual(await page.evaluate(async () => Object.keys(await (await fetch('/api/notifications/android')).json())), ['latest']);
  if (!desktop) {
    await device.close();
    const material = '/e2e-team/project/' + project + '/research';
    await open(['-a', 'android.intent.action.VIEW', '-d', 'https://smena.team' + material]);
    await check('project');
    // A project UUID is replaced by its human-readable key in the address bar.
    assert.equal(await page.locator('#main-content').getAttribute('data-keep'), 'c:project:' + project + ':research:');
    await page.locator('.research-catalog-tools').waitFor();
    await page.locator('.research-list-menu summary').click();
    await page.locator('[data-a=researchPinAndroid]').click();
    await page
      .getByText(/Journal pinned in the Android app|Журнал закреплён в приложении Android/)
      .first()
      .waitFor();
    const pin = new URL(page.url()).pathname;
    const prefs = adb('shell', 'run-as', pkg, 'cat', 'shared_prefs/navigation.xml');
    assert.ok(prefs.includes('name="journal">' + pin + '</string>'));
    await device.close();
    await open([]);
    await check('project');
    await page.locator('.research-catalog-tools').waitFor();
    assert.equal(new URL(page.url()).pathname, pin);
    console.log('Android material intent restored the research journal');
    await device.close();
    await open(['-a', 'android.intent.action.SEND', '-t', 'text/plain', '--es', 'android.intent.extra.TEXT', 'https://example.test/']);
    await check('files');
    assert.match(await page.locator('[data-share-destination]').innerText(), /E2E Team/);
    await page.locator('[data-share=bookmark]').click();
    await page.locator('#bookmark-url').waitFor();
    assert.equal(await page.locator('#bookmark-url').inputValue(), 'https://example.test/');
    console.log('Android shared link prefilled a bookmark from Files');
    await device.close();
    await open(['-a', 'android.intent.action.SEND', '-t', 'text/plain', '--es', 'android.intent.extra.TEXT', 'https://example.test/']);
    await check('files');
    await page.locator('[data-share=review]').click();
    await page.locator('[data-a=confirmUploadReview]').waitFor();
    await page.locator('.modal-f [data-a=closeModal]:visible').last().click();
    await page.locator('[data-share=review]').waitFor({ state: 'detached' });
    console.log('Android shared link reached upload review and was cancelled');
  }
  await sections(project);
  await page.goto(origin + '/e2e-team/files');
  await page.locator('#mnav-btn:visible,#bottom-menu-trigger:visible').first().click();
  await page.locator('.side .account-menu-trigger').click();
  await page.route('**/api/auth/session', r => r.abort('internetdisconnected'));
  await page.locator('[data-a=signOut]:visible').first().click();
  await page.locator('[data-pending-logout]').waitFor();
  await page.reload();
  await page.locator('[data-pending-logout]').waitFor();
  assert.equal(await page.locator('.shell').count(), 0);
  await page.unroute('**/api/auth/session');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.locator('[data-pending-logout]').waitFor({ state: 'detached' });
  await page.reload();
  await page.locator('.auth-card[data-submit=doLogin]').waitFor();
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(
    page?.url(),
    errors,
    await page
      ?.locator('body')
      .innerText({ timeout: 2000 })
      .catch(() => '')
      .then(s => s.slice(-300)),
  );
  if (!desktop) await page?.screenshot({ path: 'android/build/sandbox-error.png', timeout: 3000 }).catch(() => {});
  throw error;
} finally {
  await device?.close();
  await browser?.close();
  web.httpServer.close();
  api.close();
}
