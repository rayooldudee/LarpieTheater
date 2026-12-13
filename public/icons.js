const paths = {
  bookmark: "M6 3h12v18l-6-4-6 4z",
  chat: "M4 4h16v13H9l-5 4Z",
  panel: "M3 4h18v16H3ZM9 4v16",
  settings: "M3 6h18M3 12h18M3 18h18M8 4v4m8 2v4m-6 2v4",
  fullscreen: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  invite: "M8 12h8m-6-4H7a4 4 0 0 0 0 8h3m4 0h3a4 4 0 0 0 0-8h-3",
  reset: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  back: "M20 12H4m7-7-7 7 7 7",
  stop: "M6 6h12v12H6Z",
  phone: "M3 15v-3q9-7 18 0v3l-5 1-1-4H9l-1 4Z",
  speaker: "M3 9h4l5-4v14l-5-4H3Zm13-1q4 4 0 8m3-11q7 7 0 14",
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0V5ZM5 10v1a7 7 0 0 0 14 0v-1m-7 8v4m-3 0h6',
  mute: 'm3 3 18 18M9 9v2a3 3 0 0 0 5 2m1-3V5a3 3 0 0 0-5.4-1.8M5 10v1a7 7 0 0 0 11.5 5.4m2.5-5.4v-1m-7 8v4m-3 0h6',
  headphones: 'M3 14v-2a9 9 0 0 1 18 0v2M3 14h4v6H5a2 2 0 0 1-2-2v-4Zm18 0h-4v6h2a2 2 0 0 0 2-2v-4Z',
  deaf: 'm3 3 18 18M4 8a9 9 0 0 0-1 4v2m3-9a9 9 0 0 1 15 7v2M3 14h4v6H5a2 2 0 0 1-2-2v-4Zm18 0h-4v3m4-3v4c0 .6-.2 1.1-.6 1.5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  theater: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm6 3 6 4-6 4Z',
  download: 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
  close: 'm5 5 14 14M19 5 5 19',
  check: 'm5 12 4 4L19 6',
  play: 'M8 5v14l11-7Z',
  tag: 'M4 4h7l9 9-7 7-9-9V4Zm4 4h.01',
  action: 'm13 2-9 12h7l-1 8 10-13h-7l1-7Z',
  adventure: 'M3 20 9 9l3 5 3-10 6 16H3Zm12-16v3h4',
  animation: 'M3 5h18v14H3zM10 9l5 3-5 3zM6 5v14m12-14v14',
  comedy: 'M4 7h16v5a8 8 0 0 1-16 0V7Zm4 6a4 4 0 0 0 8 0M8 10h.01M16 10h.01',
  crime: 'M8 7V4h8v3M3 7h18v13H3zM3 12h18m-11 0v3h4v-3',
  documentary: 'M3 5h18v14H3zM7 9h3m-3 3h6m-6 3h10',
  drama: 'M4 5h16v7a8 8 0 0 1-16 0V5Zm4 10a4 4 0 0 1 8 0M8 9h.01M16 9h.01',
  family: 'M3 13l9-9 9 9m-16-2v9h14v-9m-9 9v-5h4v5',
  fantasy: 'm12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7L12 3Z',
  horror: 'M4 21V11a8 8 0 1 1 16 0v10l-4-3-4 3-4-3-4 3Zm5-10h.01m6 0h.01',
  music: 'M9 18a3 3 0 1 1-3-3h3V5l11-2v12a3 3 0 1 1-3-3h3',
  mystery: 'M15 10a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-1 4 6 6',
  romance: 'M12 20 4 12a4.6 4.6 0 0 1 8-4 4.6 4.6 0 0 1 8 4Z',
  'sci-fi': 'M9 14c0-6 4-10 11-10 0 7-4 11-10 11l-1-1Zm-3 3-2 3 3-1m2-5-5 1 2-4 3-1m1 5-1 5 4-2 1-3m2-6h.01',
  thriller: 'M12 3 2 21h20L12 3Zm0 7v4m0 3h.01',
  western: 'M2 17h20m-17 0 2-9 5 2 5-2 2 9',
  news: 'M4 5h16v14H4zM8 9h3v3H8zm6 0h3m-3 3h3m-9 3h9',
  reality: 'M4 5h16v12H4zm5 16h6m-3-4v4m-2-13 5 3-5 3z'
};
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', name === 'more' ? '3.6' : '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name] || paths.tag);
  svg.append(path);
  return svg;
}
