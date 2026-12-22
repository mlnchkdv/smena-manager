(() => {
  if (window !== window.top || !window.SmenaSave || location.pathname.startsWith('/api/')) return;
  const bridge = window.SmenaSave;
  let active = false;
  function send(message) {
    return new Promise(resolve => {
      bridge.onmessage = event => {
        bridge.onmessage = null;
        resolve(event.data === 'ok');
      };
      bridge.postMessage(message);
    });
  }

  async function save(url, name) {
    if (active) return;
    active = true;
    const controller = new AbortController();
    try {
      // Blob URLs can be revoked immediately after click. Open them before the picker.
      const options = { signal: controller.signal, redirect: 'error', credentials: 'same-origin' };
      const data = url.protocol === 'blob:' ? fetch(url, options).catch(() => null) : null;
      if (!(await send('save:' + name))) return;
      const response = await (data || fetch(url, options));
      if (!response?.ok || !response.body) throw Error();
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        for (let i = 0; i < value.length; i += 98304) {
          const chunk = value.subarray(i, i + 98304);
          let binary = '';
          for (let j = 0; j < chunk.length; j += 8192) binary += String.fromCharCode(...chunk.subarray(j, j + 8192));
          if (!(await send('data:' + btoa(binary)))) return;
        }
      }
      await send('end');
    } catch {
      bridge.postMessage('abort');
    } finally {
      controller.abort();
      active = false;
    }
  }

  function intercept(anchor) {
    if (!anchor?.hasAttribute('download') || !anchor.href) return false;
    const url = new URL(anchor.href);
    if (url.origin !== location.origin || !['https:', 'blob:'].includes(url.protocol)) return false;
    void save(url, anchor.download || (url.pathname.endsWith('/download') ? 'smena.zip' : 'smena'));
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
