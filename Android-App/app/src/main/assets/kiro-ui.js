'use strict';

window.KiroUI = (() => {
 const paths = {
  eye:'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  eyeOff:'M3 3l18 18 M9 5.6a10 10 0 0 1 3-.6c6.4 0 10 7 10 7a19 19 0 0 1-3 3.8 M15 18.4a10 10 0 0 1-3 .6C5.6 19 2 12 2 12a18 18 0 0 1 3.5-4.3',
  home: 'M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z',
  play: 'M10 7.5v9l7-4.5z M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z',
  chat: 'M20.5 11.4a8.5 8.5 0 0 1-8.5 8.5 9.4 9.4 0 0 1-3.4-.6L4 21l1.2-4A8.5 8.5 0 1 1 20.5 11.4z M8.5 12h7',
  search: 'M16.8 16.8 21 21 M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0',
  user: 'M17 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M3 21a9 9 0 0 1 18 0',
  people: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M22 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  heart: 'M20.8 4.6a5.4 5.4 0 0 0-7.6 0L12 5.8l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6l1.2 1.2L12 21l7.6-7.6 1.2-1.2a5.4 5.4 0 0 0 0-7.6z',
  share: 'M12 15V3m-4 4 4-4 4 4 M5 11H3v10h18V11h-2',
  send: 'M22 2 9.5 14.5 M22 2l-8 20-4.5-7.5L2 10z',
  plus: 'M12 4v16M4 12h16',
  back: 'M19 12H5m7 7-7-7 7-7',
  close: 'm6 6 12 12M6 18 18 6',
  chevron: 'm9 6 6 6-6 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  activity: 'M2 12h5l3-8 4 16 3-8h5',
  game: 'M6.5 6h11a3 3 0 0 1 3 2.5l1 6c.5 3-2.5 4.8-4.6 2.7L15 15H9l-1.9 2.2C5 19.3 2 17.5 2.5 14.5l1-6A3 3 0 0 1 6.5 6z M8 9v4m-2-2h4m6 0h.01m3 2h.01',
  folder: 'M3 5h7l2 2h9v13H3z',
  edit: 'm15 5 4 4 M4 20l4.5-1 12-12-3.5-3.5-12 12z',
  image: 'M3 3h18v18H3z M3 17l5-5 4 4 3-3 6 7 M9 8h.01',
  trash: 'M3 6h18M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7m4-7v7',
  hangup:'M4 15v-3c4-3 12-3 16 0v3l-4 1-1-3H9l-1 3z',
  mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0 M12 18v3m-3 0h6',
  speaker:'M3 9v6h4l5 4V5L7 9z M16 9a4 4 0 0 1 0 6 m2-8a7 7 0 0 1 0 10',
  down:'m5 9 7 7 7-7',
  up:'m5 15 7-7 7 7',
  refresh:'M20 7v4h-4 M4 17v-4h4 M5 9a8 8 0 0 1 14-3l1 3 M4 15l1 3a8 8 0 0 0 14-3',
  phone: 'M4 3h5l2 5-3 2a13 13 0 0 0 6 6l2-3 5 2v5c-9 1-18-8-17-17z',
  video: 'M3 6h12v12H3z m12 4 6-4v12l-6-4',
  shield: 'M12 2 3 6v6c0 4.5 4 8 9 10 5-2 9-5.5 9-10V6z m-4 10 3 3 5-6',
  wallet: 'M3 6h17v14H3z M3 6l14-3v3 M20 11h-6v5h6m-4-2.5h.01',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 11v6m0-10h.01',
  logout: 'M10 3H3v18h7 M8 12h13m-5-5 5 5-5 5',
  check: 'm4 12 5 5L20 6'
 };
 function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.classList.add('kiro-icon');
  const shape=document.createElementNS(svg.namespaceURI,'path');
  shape.setAttribute('d',paths[name]||paths.game);
  svg.append(shape);
  return svg;
 }
 return {icon};
})();
