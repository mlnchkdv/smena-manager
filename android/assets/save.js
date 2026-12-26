(() => {
  if (window !== window.top || !window.SmenaSave || location.pathname.startsWith('/api/')) return;
  const bridge = window.SmenaSave;
  // Keep the original Blob until its URL is revoked. This also handles a restrictive
  // connect-src policy and reports whose URL is revoked immediately after click().
  const blobs = new Map();
  const create = URL.createObjectURL.bind(URL);
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = source => {
    const url = create(source);
    if (source instanceof Blob) blobs.set(url, source);
    return url;
  };
  URL.revokeObjectURL = url => {
    blobs.delete(String(url));
    revoke(url);
  };
  let active = null;
  let pending = null;
  bridge.onmessage = event => {
    if (event.data === 'retry' && active?.item) queue.unshift(active.item);
    if (event.data !== 'ok') active?.abort();
    pending?.(event.data === 'ok');
    pending = null;
  };
  function send(message) {
    return new Promise(resolve => {
      pending = resolve;
      bridge.postMessage(message);
    });
  }

  const queue = [];
  async function save(url, name, blob) {
    const controller = new AbortController();
    active = controller;
    controller.item = [url, name, blob];
    try {
      const options = { signal: controller.signal, redirect: 'error', credentials: 'same-origin' };
      if (!(await send('save:' + name))) return;
      const response = blob ? new Response(blob) : await fetch(url, options);
      if (!response?.ok || !response.body) throw Error();
      const expected =
        blob?.size ??
        (!response.headers.get('content-encoding') && response.headers.has('content-length') ? Number(response.headers.get('content-length')) : null);
      if (Number.isSafeInteger(expected) && expected >= 0 && !(await send('size:' + expected))) return;
      let received = 0;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.length;
        for (let i = 0; i < value.length; i += 98304) {
          const chunk = value.subarray(i, i + 98304);
          let binary = '';
          for (let j = 0; j < chunk.length; j += 8192) binary += String.fromCharCode(...chunk.subarray(j, j + 8192));
          if (!(await send('data:' + btoa(binary)))) return;
        }
      }
      if (Number.isSafeInteger(expected) && expected >= 0 && received !== expected) throw Error('Incomplete file');
      await send('end');
    } catch {
      if (!controller.signal.aborted) await send('abort');
    } finally {
      controller.abort();
      active = null;
      if (queue.length) void save(...queue.shift());
    }
  }

  window.addEventListener?.('smena:upload-scope-change', event => {
    if (event.detail?.signedOut) {
      queue.length = 0;
      if (active) active.item = null;
    }
  });
  function intercept(anchor) {
    if (!anchor?.hasAttribute('download') || !anchor.href) return false;
    const url = new URL(anchor.href);
    if (url.origin !== location.origin || !['https:', 'blob:'].includes(url.protocol)) return false;
    const item = [url, anchor.download || (url.pathname.endsWith('/download') ? 'smena.zip' : 'smena'), blobs.get(url.href)];
    if (active) queue.push(item);
    else void save(...item);
    return true;
  }
  // Programmatic downloads can use anchors that were never inserted into the DOM.
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!intercept(this)) click.call(this);
  };
  document.addEventListener(
    'click',
    event => {
      if (!event.defaultPrevented && intercept(event.target.closest?.('a[download]'))) event.preventDefault();
    },
    true,
  );
})();
