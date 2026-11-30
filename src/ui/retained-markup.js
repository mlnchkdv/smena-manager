export function syncAttributes(old, fresh) {
  for (const attr of [...old.attributes]) if (!fresh.hasAttribute(attr.name)) old.removeAttribute(attr.name);
  for (const attr of fresh.attributes) if (old.getAttribute(attr.name) !== attr.value) old.setAttribute(attr.name, attr.value);
}

export function keepConnected(root, freshRoot, retained) {
  const pairs = new Map();
  for (const item of retained) {
    let fresh = freshRoot.querySelector(item.selector),
      old = item.node;
    if (!fresh) return false;
    while (fresh !== freshRoot && old !== root) {
      if (!fresh || !old || fresh.nodeType !== old.nodeType || fresh.nodeName !== old.nodeName || (pairs.has(fresh) && pairs.get(fresh) !== old)) return false;
      pairs.set(fresh, old);
      fresh = fresh.parentNode;
      old = old.parentNode;
    }
    if (fresh !== freshRoot || old !== root) return false;
  }
  const surfaces = new Map(retained.map(item => [item.node, item]));
  pairs.set(freshRoot, root);
  // Validate sibling order before touching the live DOM. A changed layout uses
  // the ordinary replacement path instead of attempting an in-place reorder.
  for (const [fresh, old] of pairs) {
    if (surfaces.has(old)) continue;
    const expected = [...fresh.childNodes].map(child => pairs.get(child)).filter(Boolean);
    const existing = [...old.childNodes].filter(child => expected.includes(child));
    if (existing.length !== expected.length || existing.some((child, index) => child !== expected[index])) return false;
  }
  const update = (old, fresh) => {
    if (surfaces.has(old)) {
      surfaces.get(old).update?.(old, fresh);
      return;
    }
    if (fresh.nodeType === Node.ELEMENT_NODE) syncAttributes(old, fresh);
    const children = [...fresh.childNodes],
      kept = new Set(children.map(child => pairs.get(child)).filter(Boolean));
    // Remove siblings first so retained ancestors never need to move or detach.
    for (const child of [...old.childNodes]) if (!kept.has(child)) child.remove();
    let anchor = old.firstChild;
    for (const child of children) {
      const existing = pairs.get(child);
      if (existing) {
        update(existing, child);
        anchor = existing.nextSibling;
      } else old.insertBefore(child, anchor);
    }
  };
  update(root, freshRoot);
  return true;
}
