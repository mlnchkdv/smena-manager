// Positions belong to this reader, never to the shared whiteboard document.
const recent = new Map();
export function rememberBoardPage(key, page) {
  if (!key || !Number.isSafeInteger(page) || page < 1) return;
  try {
    sessionStorage.setItem(key, String(page));
  } catch {
    /* Optional on restricted devices. */
  }
  recent.set(key, page);
  if (recent.size > 200) recent.delete(recent.keys().next().value);
}
export function boardReadingPage(key) {
  if (!key) return;
  let page = recent.get(key);
  try {
    page ??= Number(sessionStorage.getItem(key));
  } catch {
    /* Use memory only. */
  }
  return Number.isSafeInteger(page) && page > 0 && page <= 100000 ? page : undefined;
}
