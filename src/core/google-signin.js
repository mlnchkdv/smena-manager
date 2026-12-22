import { S } from './store.js';
import { isRussian } from './i18n.js';

const SCRIPT_ID = 'google-identity-services';
const SCRIPT_URL = 'https://accounts.google.com/gsi/client';
let scriptPromise;
let initializedClientId = '';
let resizeObserver;

function loadGoogleIdentityServices() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    let script = document.getElementById(SCRIPT_ID);
    if (!script) {
      script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = SCRIPT_URL;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', () => resolve(window.google), { once: true });
    script.addEventListener('error', () => reject(new Error('Google sign-in is temporarily unavailable.')), { once: true });
  });
  return scriptPromise;
}

function buttonWidth(container) {
  return Math.max(200, Math.min(380, Math.floor(container.getBoundingClientRect().width)));
}

function renderButton(container, google) {
  if (!container.isConnected || !google?.accounts?.id) return;
  const width = buttonWidth(container);
  if (container.dataset.googleButtonWidth === String(width) && container.childElementCount) return;
  container.classList.remove('google-ready');
  container.replaceChildren();
  container.dataset.googleButtonWidth = String(width);
  const observer = new MutationObserver(() => {
    if (!container.querySelector('iframe')?.getBoundingClientRect().height) return;
    container.classList.add('google-ready');
    observer.disconnect();
    clearTimeout(watchdog);
  });
  const watchdog = setTimeout(() => {
    observer.disconnect();
    if (container.isConnected && container.dataset.googleButtonWidth === String(width) && !container.classList.contains('google-ready')) showRetry(container);
  }, 15000);
  observer.observe(container, { subtree: true, attributes: true, childList: true });
  google.accounts.id.renderButton(container, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    text: 'signin_with',
    shape: 'rectangular',
    logo_alignment: 'left',
    locale: isRussian() ? 'ru' : 'en',
    width,
  });
}

function showRetry(container) {
  container.classList.add('google-ready');
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'btn btn-secondary';
  retry.textContent = isRussian() ? 'Повторить подключение к Google' : 'Retry connecting to Google';
  retry.onclick = () => location.reload();
  container.replaceChildren(retry);
}
export async function mountGoogleSignIn() {
  resizeObserver?.disconnect();
  resizeObserver = null;
  const container = document.getElementById('google-signin');
  const config = S.ui.authConfig;
  if (!container || !config?.googleAuthEnabled || !config.googleClientId) return;
  if (window.SmenaGoogle?.postMessage && window.top === window) {
    // The Android host exposes this channel only on the production origin.
    // Account selection happens in Credential Manager, outside the web document.
    const channel = window.SmenaGoogle;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-secondary btn-lg btn-block';
    button.textContent = isRussian() ? 'Войти через Google' : 'Sign in with Google';
    button.onclick = () => {
      button.disabled = true;
      channel.onmessage = event => {
        channel.onmessage = null;
        button.disabled = false;
        if (typeof event.data === 'string' && event.data)
          window.dispatchEvent(new CustomEvent('smena:google-credential', { detail: { credential: event.data } }));
      };
      channel.postMessage('sign-in');
    };
    container.classList.add('google-ready');
    container.replaceChildren(button);
    return;
  }

  try {
    container.dataset.loading = isRussian() ? 'Подключаем Google…' : 'Connecting to Google…';
    const google = await loadGoogleIdentityServices();
    if (!container.isConnected) return;
    if (initializedClientId !== config.googleClientId) {
      google.accounts.id.initialize({
        client_id: config.googleClientId,
        auto_select: false,
        cancel_on_tap_outside: true,
        callback: response => {
          if (response?.credential) {
            window.dispatchEvent(new CustomEvent('smena:google-credential', { detail: { credential: response.credential } }));
          }
        },
      });
      initializedClientId = config.googleClientId;
    }
    renderButton(container, google);
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(() => renderButton(container, google));
      resizeObserver.observe(container);
    }
  } catch {
    if (container.isConnected) showRetry(container);
  }
}
