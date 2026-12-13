export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
export function button(text, fn, className) {
  const node = el('button', text, className);
  node.type = 'button';
  node.onclick = fn;
  return node;
}
export function link(text, url, className = 'button') {
  const node = el('a', text, className);
  node.href = url;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
  return node;
}
export function img(src, alt = '') {
  const node = el('img');
  node.src = src;
  node.alt = alt;
  node.draggable = false;
  node.loading = 'lazy';
  return node;
}
export function mark(shape) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', shape);
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  return svg;
}
