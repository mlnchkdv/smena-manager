// Yield a logical match at a time. Text nodes remain live until each part is marked.
export function* matchParts(parts, pattern) {
  let text = '';
  for (const part of parts) {
    part.start = text.length;
    text += part.text;
    part.end = text.length;
    part.offset = 0;
  }
  let cursor = 0;
  pattern.lastIndex = 0;
  for (const hit of text.matchAll(pattern)) {
    const end = hit.index + hit[0].length;
    while (cursor < parts.length && parts[cursor].end <= hit.index) cursor++;
    const spans = [];
    for (let i = cursor; i < parts.length && parts[i].start < end; i++) {
      const part = parts[i];
      if (!part.break) spans.push({ part, from: Math.max(0, hit.index - part.start), to: Math.min(part.text.length, end - part.start) });
    }
    if (spans.length) yield spans;
  }
}
export function* noteMatches(target, pattern) {
  const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let block,
    parts = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const line = node.nodeName === 'BR';
    if (!line && node.nodeType !== Node.TEXT_NODE) continue;
    const parent = node.parentElement;
    const skip = parent.closest('button,mark,[aria-hidden="true"],template,script,style');
    const owner = parent.closest('p,li,h1,h2,h3,h4,h5,h6,pre,blockquote,td,th,div,section,figure,figcaption');
    if (skip || owner !== block) {
      yield* matchParts(parts, pattern);
      parts = [];
      block = owner;
    }
    if (!skip) parts.push({ node, text: line ? '\n' : node.data, break: line });
    yield null;
  }
  yield* matchParts(parts, pattern);
}
export function markMatch(spans, index) {
  for (const { part, from, to } of spans) {
    const segment = from === part.offset ? part.node : part.node.splitText(from - part.offset);
    if (to < part.text.length) part.node = segment.splitText(to - from);
    part.offset = to;
    const mark = document.createElement('mark');
    mark.dataset.knowledgeMatch = String(index);
    mark.tabIndex = -1;
    segment.replaceWith(mark);
    mark.append(segment);
  }
}
