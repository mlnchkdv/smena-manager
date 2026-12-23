import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = readFileSync('android/assets/save.js', 'utf8');

function device({ fetch, cancel = false, retryOnce = false } = {}) {
  const events = [];
  class Anchor {
    hasAttribute(name) {
      return name === 'download';
    }
    click() {
      events.push('browser');
    }
  }
  class LocalURL extends URL {
    static createObjectURL() {
      return 'blob:https://smena.team/test';
    }
    static revokeObjectURL() {}
  }
  const done = Promise.withResolvers();
  const window = {
    SmenaSave: {
      postMessage(value) {
        events.push(value);
        if (value === 'abort') {
          if (!retryOnce) return done.resolve(events);
          retryOnce = false;
          return queueMicrotask(() => this.onmessage({ data: 'retry' }));
        }
        queueMicrotask(() => {
          this.onmessage({ data: cancel ? 'cancel' : 'ok' });
          if (cancel || value === 'end') done.resolve(events);
        });
      },
    },
  };
  window.top = window;
  vm.runInNewContext(script, {
    window,
    location: new URL('https://smena.team/'),
    document: { addEventListener() {} },
    HTMLAnchorElement: Anchor,
    URL: LocalURL,
    Response,
    Blob,
    AbortController,
    btoa,
    fetch,
  });
  return { link: new Anchor(), LocalURL, done: done.promise };
}

test('Android saves a detached ZIP anchor in chunks even after immediate URL revocation', async () => {
  const { link, LocalURL, done } = device();
  const original = Buffer.alloc(512000, 135);
  link.href = LocalURL.createObjectURL(new Blob([original]));
  link.download = 'Отчёт.zip';
  link.click();
  LocalURL.revokeObjectURL(link.href);
  const events = await done;
  assert.equal(events.shift(), 'save:Отчёт.zip');
  assert.equal(events.shift(), 'size:512000');
  assert.equal(events.pop(), 'end');
  assert.ok(events.length > 1);
  assert.ok(events.every(chunk => chunk.startsWith('data:') && chunk.length <= 180000));
  assert.deepEqual(Buffer.concat(events.map(chunk => Buffer.from(chunk.slice(5), 'base64'))), original);
});

test('Android does not fetch files after picker cancellation and never writes an HTTP error page', async () => {
  for (const cancel of [true, false]) {
    let count = 0;
    const { link, done } = device({
      cancel,
      fetch: async (url, options) => {
        count++;
        assert.equal(options.credentials, 'same-origin');
        assert.equal(options.redirect, 'error');
        return new Response('Signed out', { status: 401 });
      },
    });
    link.href = 'https://smena.team/api/files/example/content?download=1';
    link.download = 'report.pdf';
    link.click();
    assert.deepEqual(await done, cancel ? ['save:report.pdf'] : ['save:report.pdf', 'abort']);
    assert.equal(count, cancel ? 0 : 1);
  }
});

test('Android keeps the second local file after both URLs are revoked', async () => {
  const { link, LocalURL, done } = device();
  for (const name of ['1.zip', '2.zip']) {
    link.href = LocalURL.createObjectURL(new Blob([name]));
    link.download = name;
    link.click();
    LocalURL.revokeObjectURL(link.href);
  }
  const events = await done;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ['save:1.zip', 'size:5', 'data:MS56aXA=', 'end', 'save:2.zip', 'size:5', 'data:Mi56aXA=', 'end']);
});

test('An interrupted response cannot report a complete document', async () => {
  const { link, done } = device({ fetch: async () => new Response('abc', { headers: { 'content-length': '8' } }) });
  link.href = 'https://smena.team/api/files/example/content?download=1';
  link.download = 'example.txt';
  link.click();
  assert.deepEqual(await done, ['save:example.txt', 'size:8', 'data:YWJj', 'abort']);
});

test('Android retries only on request, starting a fresh document after an incomplete transfer', async () => {
  let attempts = 0;
  const { link, done } = device({
    retryOnce: true,
    fetch: async () => new Response(++attempts === 1 ? 'abc' : 'abcdefgh', { headers: { 'content-length': '8' } }),
  });
  link.href = 'https://smena.team/api/files/example/content?download=1';
  link.download = 'short.pdf';
  link.click();
  assert.deepEqual(await done, [
    'save:short.pdf', 'size:8', 'data:YWJj', 'abort',
    'save:short.pdf', 'size:8', 'data:YWJjZGVmZ2g=', 'end',
  ]);
  assert.equal(attempts, 2);
});
