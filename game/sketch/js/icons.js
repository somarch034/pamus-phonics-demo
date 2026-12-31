/*!
 * 스피드 스케치 (그림으로 말해요!) · 직접 그린 파스텔 SVG 아이콘 세트
 * ------------------------------------------------------------
 * - 기본 시스템 이모지 0개. 모든 아이콘은 이 파일의 인라인 SVG 로만 그립니다.
 * - 사용법:
 *     HTML  : <span data-icon="crayon"></span>   (DOMContentLoaded 시 자동 마운트)
 *     JS    : SketchIcons.svg('crown', 28)        → SVG 문자열
 *             SketchIcons.mount(container)         → 동적 렌더 후 재마운트
 */
(function (global) {
  'use strict';

  var INK = '#3d3a4b';

  function wrap(inner) {
    return '<svg class="ico" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      '<g fill="none" stroke="' + INK + '" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</g></svg>';
  }

  var SVG = {
    /* 크레파스 + 스케치북 로고 */
    logo: wrap(
      '<g transform="rotate(-7 30 32)">' +
      '<rect x="10" y="15" width="34" height="39" rx="6" fill="#fff3dc"/>' +
      '<circle cx="18" cy="14" r="3.2" fill="#c9b6f7"/><circle cx="27" cy="14" r="3.2" fill="#c9b6f7"/><circle cx="36" cy="14" r="3.2" fill="#c9b6f7"/>' +
      '<path d="M17 29q5-6 9-1t10-1" stroke="#f6729a"/>' +
      '<path d="M17 38h15" stroke="#4e9bf0"/>' +
      '<path d="M17 46h9" stroke="#3ec49a"/>' +
      '</g>' +
      '<g transform="rotate(30 47 42)">' +
      '<path d="M42 20h10a2 2 0 0 1 2 2v22l-7 10-7-10V22a2 2 0 0 1 2-2z" fill="#ffb3c7"/>' +
      '<path d="M42 29h12v7H42z" fill="#fffdf8"/>' +
      '<path d="M46 36l1 3 1-3" stroke="#f6729a"/>' +
      '</g>'
    ),

    sketchbook: wrap(
      '<rect x="13" y="12" width="38" height="43" rx="6" fill="#fff3dc"/>' +
      '<circle cx="20" cy="12" r="3" fill="#c9b6f7"/><circle cx="32" cy="12" r="3" fill="#c9b6f7"/><circle cx="44" cy="12" r="3" fill="#c9b6f7"/>' +
      '<path d="M22 30q6-7 11-2t11-1" stroke="#f6729a"/>' +
      '<path d="M22 40h16" stroke="#4e9bf0"/>' +
      '<path d="M22 47h10" stroke="#3ec49a"/>' +
      '<path d="M13 24v20" stroke-width="2.4" stroke-dasharray="1 6"/>'
    ),

    crayon: wrap(
      '<g transform="rotate(24 32 32)">' +
      '<path d="M24 12h16a3 3 0 0 1 3 3v32H21V15a3 3 0 0 1 3-3z" fill="#ffb3c7"/>' +
      '<path d="M21 27h22v8H21z" fill="#fffdf8"/>' +
      '<path d="M21 47h22l-6 10h-10z" fill="#ffb3c7"/>' +
      '<path d="M28 24l1.5 1.5L31 24M34 24l1.5 1.5L37 24" stroke-width="2.4"/>' +
      '<path d="M29 31q2.5 2.5 5 0" stroke-width="2.4"/>' +
      '</g>'
    ),

    palette: wrap(
      '<path d="M32 11c13 0 22 8 22 19 0 8-5 11-10 11-4 0-5 2-4 5 1 4-2 7-8 7-12 0-22-9-22-21S19 11 32 11z" fill="#ffe08a"/>' +
      '<circle cx="21" cy="26" r="4" fill="#ffb3c7"/><circle cx="32" cy="20" r="4" fill="#a9d6ff"/><circle cx="43" cy="27" r="4" fill="#a8e6cf"/>' +
      '<circle cx="21" cy="39" r="4" fill="#c9b6f7"/>' +
      '<ellipse cx="40" cy="42" rx="5" ry="4" fill="#fffdf8"/>'
    ),

    crown: wrap(
      '<path d="M12 46 8 20l14 10L32 12l10 18 14-10-4 26z" fill="#ffe08a"/>' +
      '<path d="M12 46h40v6H12z" fill="#ffb3c7"/>' +
      '<circle cx="32" cy="32" r="3.4" fill="#f6729a"/><circle cx="18" cy="30" r="2.4" fill="#4e9bf0"/><circle cx="46" cy="30" r="2.4" fill="#3ec49a"/>' +
      '<circle cx="8" cy="20" r="3" fill="#c9b6f7"/><circle cx="56" cy="20" r="3" fill="#c9b6f7"/><circle cx="32" cy="12" r="3.2" fill="#ffb3c7"/>'
    ),

    star: wrap(
      '<path d="M32 10l6.6 13.6 15 2.1-10.8 10.6 2.6 15L32 44.2 18.6 51.3l2.6-15L10.4 25.7l15-2.1z" fill="#ffe08a"/>' +
      '<path d="M27 30q2-3 5-3" stroke-width="2.4"/>'
    ),

    sparkle: wrap(
      '<path d="M26 10c1.6 8 4 10.4 12 12-8 1.6-10.4 4-12 12-1.6-8-4-10.4-12-12 8-1.6 10.4-4 12-12z" fill="#ffe08a"/>' +
      '<path d="M46 30c1 4.6 2.4 6 7 7-4.6 1-6 2.4-7 7-1-4.6-2.4-6-7-7 4.6-1 6-2.4 7-7z" fill="#c9b6f7"/>' +
      '<path d="M44 10c.6 3 1.6 4 4.6 4.6-3 .6-4 1.6-4.6 4.6-.6-3-1.6-4-4.6-4.6 3-.6 4-1.6 4.6-4.6z" fill="#ffb3c7" stroke-width="2.4"/>'
    ),

    soundOn: wrap(
      '<path d="M10 25h9l12-9v32l-12-9h-9z" fill="#a9d6ff"/>' +
      '<path d="M39 24q5 8 0 16" stroke="#4e9bf0"/>' +
      '<path d="M46 17q10 15 0 30" stroke="#4e9bf0"/>'
    ),

    soundOff: wrap(
      '<path d="M10 25h9l12-9v32l-12-9h-9z" fill="#e6e1ee"/>' +
      '<path d="M40 25l12 14M52 25 40 39" stroke="#f6729a"/>'
    ),

    timer: wrap(
      '<circle cx="32" cy="35" r="21" fill="#a9d6ff"/>' +
      '<circle cx="32" cy="35" r="15" fill="#fffdf8"/>' +
      '<path d="M27 8h10M32 8v6" />' +
      '<path d="M32 35V25M32 35l8 5" stroke="#4e9bf0"/>' +
      '<path d="M49 17l4-4" stroke-width="2.4"/>'
    ),

    eraser: wrap(
      '<g transform="rotate(-20 32 32)">' +
      '<rect x="10" y="22" width="44" height="22" rx="5" fill="#ffb3c7"/>' +
      '<path d="M22 22v22" />' +
      '<path d="M22 28h32v10H22z" fill="#fffdf8"/>' +
      '<path d="M14 50h36" stroke-dasharray="2 5" stroke-width="2.4"/>' +
      '</g>'
    ),

    undo: wrap(
      '<path d="M18 20 8 30l10 10" stroke="#8f6fe8"/>' +
      '<path d="M8 30h28c10 0 18 6 18 15" stroke="#8f6fe8"/>' +
      '<circle cx="8" cy="30" r="2.4" fill="#c9b6f7"/>'
    ),

    /* 지우기(한 글자 지움) — 왼쪽을 향한 지우개 키 */
    backspace: wrap(
      '<path d="M22 14h32a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H22L8 32z" fill="#ffc9a3"/>' +
      '<path d="M30 24l14 16M44 24 30 40" stroke="#d36f2c" stroke-width="4"/>'
    ),

    /* 전체 지우기 : 스케치북을 쓸어내는 빗자루 */
    clear: wrap(
      '<path d="M46 10 30 36" stroke="#f58f4b"/>' +
      '<g transform="rotate(28 28 42)">' +
      '<path d="M22 36h14l3 16H19z" fill="#ffe08a"/>' +
      '<path d="M25 42v10M30 42v10" stroke-width="2.2"/>' +
      '</g>' +
      '<path d="M44 40c2 0 3 1.5 3 3.2 0 2.2-1.6 3.3-3 5-1.4-1.7-3-2.8-3-5 0-1.7 1-3.2 3-3.2z" fill="#a9d6ff" stroke-width="2.4"/>'
    ),

    check: wrap(
      '<circle cx="32" cy="32" r="22" fill="#a8e6cf"/>' +
      '<path d="M20 33l8 8 16-18" stroke="#1f8a63" stroke-width="4.4"/>'
    ),

    cross: wrap(
      '<circle cx="32" cy="32" r="22" fill="#ffc9c9"/>' +
      '<path d="M23 23l18 18M41 23 23 41" stroke="#c94a4a" stroke-width="4.4"/>'
    ),

    trophy: wrap(
      '<path d="M20 12h24v16c0 8-5 13-12 13s-12-5-12-13z" fill="#ffe08a"/>' +
      '<path d="M20 16h-7v6c0 5 3 8 8 8M44 16h7v6c0 5-3 8-8 8"/>' +
      '<path d="M32 41v9M22 52h20" />' +
      '<path d="M32 22l2 4.4 4.8.6-3.4 3.3.8 4.7L32 32.8 27.8 35l.8-4.7-3.4-3.3 4.8-.6z" fill="#ffb3c7" stroke-width="2.4"/>'
    ),

    medal: wrap(
      '<path d="M22 8l6 14M42 8l-6 14" stroke="#ffb3c7" stroke-width="4"/>' +
      '<circle cx="32" cy="38" r="16" fill="#ffe08a"/>' +
      '<circle cx="32" cy="38" r="9" fill="#fffdf8"/>' +
      '<path d="M31 30c1 4 2 5 6 6-4 1-5 2-6 6-1-4-2-5-6-6 4-1 5-2 6-6z" fill="#ffb3c7" stroke-width="2.2"/>'
    ),

    play: wrap(
      '<circle cx="32" cy="32" r="22" fill="#a8e6cf"/>' +
      '<path d="M26 21l19 11-19 11z" fill="#fffdf8"/>'
    ),

    pause: wrap(
      '<circle cx="32" cy="32" r="22" fill="#a9d6ff"/>' +
      '<path d="M25 21v22M39 21v22" stroke="#3d6fbf" stroke-width="6"/>'
    ),

    refresh: wrap(
      '<path d="M52 30a20 20 0 1 0 2 12" stroke="#3ec49a"/>' +
      '<path d="M43 26l9 4 3-9" stroke="#3ec49a"/>'
    ),

    back: wrap(
      '<circle cx="32" cy="32" r="22" fill="#c9b6f7"/>' +
      '<path d="M35 21 24 32l11 11M24 32h18" stroke="#5a3fb0" stroke-width="3.6"/>'
    ),

    door: wrap(
      '<path d="M24 12h22a4 4 0 0 1 4 4v32a4 4 0 0 1-4 4H24z" fill="#ffc9a3"/>' +
      '<path d="M42 34a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" fill="#3d3a4b"/>' +
      '<path d="M8 32h20M20 24l-8 8 8 8" stroke="#f58f4b"/>'
    ),

    users: wrap(
      '<circle cx="24" cy="22" r="9" fill="#ffb3c7"/>' +
      '<path d="M8 50c1-10 7-15 16-15s15 5 16 15" fill="#ffb3c7"/>' +
      '<circle cx="45" cy="25" r="7" fill="#a9d6ff"/>' +
      '<path d="M40 39c7 0 12 3 14 11h-12" fill="#a9d6ff"/>'
    ),

    flag: wrap(
      '<path d="M16 10v44" stroke="#f58f4b" stroke-width="4"/>' +
      '<path d="M16 14h34l-8 9 8 9H16z" fill="#a8e6cf"/>' +
      '<circle cx="16" cy="10" r="3.4" fill="#ffe08a"/>'
    ),

    music: wrap(
      '<path d="M24 46V16l26-5v29" />' +
      '<ellipse cx="17" cy="46" rx="7" ry="5.5" fill="#c9b6f7"/>' +
      '<ellipse cx="43" cy="40" rx="7" ry="5.5" fill="#ffb3c7"/>' +
      '<path d="M24 24l26-5" stroke-width="2.4"/>'
    ),

    /* 🔀 랜덤(셔플) — 엇갈리는 두 화살표 (시스템 이모지 대신 직접 그린 SVG) */
    shuffle: wrap(
      '<path d="M8 20h12c10 0 14 8 20 14 4 4 8 6 14 6" stroke="#8f6fe8"/>' +
      '<path d="M8 40h12c10 0 14-8 20-14 4-4 8-6 14-6" stroke="#f6729a"/>' +
      '<path d="M48 14l7 6-7 6" stroke="#f6729a"/>' +
      '<path d="M48 34l7 6-7 6" stroke="#8f6fe8"/>'
    ),

    lock: wrap(
      '<rect x="13" y="28" width="38" height="26" rx="6" fill="#ffe08a"/>' +
      '<path d="M21 28v-7a11 11 0 0 1 22 0v7" stroke="#f2b705"/>' +
      '<circle cx="32" cy="40" r="4" fill="#3d3a4b"/><path d="M32 43v5" stroke-width="4"/>'
    ),

    eye: wrap(
      '<path d="M6 32c6-10 15-16 26-16s20 6 26 16c-6 10-15 16-26 16S12 42 6 32z" fill="#fffdf8"/>' +
      '<circle cx="32" cy="32" r="10" fill="#a9d6ff"/>' +
      '<circle cx="32" cy="32" r="4.4" fill="#3d3a4b"/>' +
      '<circle cx="35" cy="29" r="1.8" fill="#fffdf8" stroke="none"/>'
    ),

    pencil: wrap(
      '<g transform="rotate(40 32 32)">' +
      '<path d="M24 10h16v34H24z" fill="#a8e6cf"/>' +
      '<path d="M24 44h16l-8 12z" fill="#ffe08a"/>' +
      '<path d="M24 10h16v8H24z" fill="#ffb3c7"/>' +
      '<path d="M30 36l2 2 4-4" stroke-width="2.4"/>' +
      '</g>'
    ),

    hand: wrap(
      '<path d="M24 52V30l-5-8c-1.5-2.5 1.5-5 4-3l5 5V12a3.5 3.5 0 0 1 7 0v12l1-14a3.5 3.5 0 0 1 7 0l0 14 2-10a3.5 3.5 0 0 1 7 1l-2 16c-1 10-7 19-16 21-4 1-10 0-10 0z" fill="#ffc9a3"/>'
    ),

    bulb: wrap(
      '<path d="M32 8c10 0 17 7 17 16 0 7-4 10-7 14-1.5 2-2 3-2 5H24c0-2-.5-3-2-5-3-4-7-7-7-14 0-9 7-16 17-16z" fill="#ffe08a"/>' +
      '<path d="M25 50h14M27 56h10" />' +
      '<path d="M27 28l5-6 5 6" stroke="#f2b705" stroke-width="2.6"/>'
    ),

    copy: wrap(
      '<rect x="10" y="22" width="30" height="30" rx="6" fill="#fff3dc"/>' +
      '<path d="M22 16v-2a4 4 0 0 1 4-4h22a4 4 0 0 1 4 4v26a4 4 0 0 1-4 4h-3" fill="#fff3dc"/>' +
      '<path d="M19 32h13M19 40h9" stroke="#4e9bf0" stroke-width="2.6"/>'
    ),

    link: wrap(
      '<path d="M26 38l12-12" stroke="#4e9bf0"/>' +
      '<path d="M21 43l-3 3a9 9 0 0 0 13 13l7-7a9 9 0 0 0 0-13" stroke="#4e9bf0"/>' +
      '<path d="M43 21l3-3a9 9 0 0 0-13-13l-7 7a9 9 0 0 0 0 13" stroke="#4e9bf0"/>'
    ),

    qr: wrap(
      '<rect x="8" y="8" width="18" height="18" rx="4" fill="#ffd3e2"/>' +
      '<rect x="14" y="14" width="6" height="6" rx="1" fill="#3d3a4b" stroke="none"/>' +
      '<rect x="38" y="8" width="18" height="18" rx="4" fill="#e3d7ff"/>' +
      '<rect x="44" y="14" width="6" height="6" rx="1" fill="#3d3a4b" stroke="none"/>' +
      '<rect x="8" y="38" width="18" height="18" rx="4" fill="#cdeaff"/>' +
      '<rect x="14" y="44" width="6" height="6" rx="1" fill="#3d3a4b" stroke="none"/>' +
      '<rect x="32" y="32" width="7" height="7" rx="1.6" fill="#3d3a4b" stroke="none"/>' +
      '<rect x="43" y="32" width="7" height="7" rx="1.6" fill="#3d3a4b" stroke="none"/>' +
      '<rect x="32" y="43" width="7" height="7" rx="1.6" fill="#3d3a4b" stroke="none"/>' +
      '<rect x="43" y="43" width="7" height="7" rx="1.6" fill="#f6729a" stroke="none"/>' +
      '<rect x="52" y="54" width="5" height="5" rx="1.2" fill="#3d3a4b" stroke="none"/>'
    )
  };

  function svg(name, size, cls) {
    var s = SVG[name];
    if (!s) return '';
    if (size || cls) {
      return s.replace('<svg class="ico"', '<svg class="ico' + (cls ? ' ' + cls : '') + '"' + (size ? ' width="' + size + '" height="' + size + '"' : ''));
    }
    return s;
  }

  function mount(root) {
    root = root || document;
    var list = root.querySelectorAll ? root.querySelectorAll('[data-icon]') : [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var name = el.getAttribute('data-icon');
      if (!name || el.getAttribute('data-icon-done') === name) continue;
      el.innerHTML = SVG[name] || '';
      el.setAttribute('data-icon-done', name);
      el.classList.add('ico-slot');
    }
  }

  global.SketchIcons = { names: Object.keys(SVG), svg: svg, mount: mount };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { mount(); });
  } else {
    mount();
  }
})(window);
