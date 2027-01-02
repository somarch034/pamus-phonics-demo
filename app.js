/* ==========================================================================
   파머스 파닉스 체험관 — 공개 웹페이지
   · 예고편: 히어로 스크린에서 무음 자동 재생 → 🔊 소리 켜고 보기 / 카드·도트 클릭
   · 챈트·롤러코스터·노래 맛보기: 모달 플레이어로 재생
   · 워크시트·링카드: 모달에서 크게 보기 / 눌러서 확대
   · 신학기 등록 선물 복권: Canvas 긁기 · 결과는 브라우저 localStorage에 저장
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- 새로고침하면 무조건 맨 위(히어로 y=0)부터 — 효 님 지시(2026-12-27)
     · 일반 새로고침(reload)이면 URL에 #blending·#storybook 해시가 남아 있어도 항상 y=0부터
     · 외부에서 해시 링크(/#blending, /#storybook)로 처음 들어온 경우만 그 위치로 (미니앱 '웹 체험관에서 보기' 링크 보호)
     · html{scroll-behavior:smooth} 때문에 'instant'로 즉시 이동
  ---------- */
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  var NAV_IS_RELOAD = (function () {
    try {
      var e = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      if (e && e.type) return e.type === 'reload';
      if (performance.navigation) return performance.navigation.type === 1; /* 옛 Safari */
    } catch (err) {}
    return false;
  })();
  var jumpTopNow = function () {
    var root = document.documentElement;
    var prev = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); }
    root.style.scrollBehavior = prev;
  };
  if (NAV_IS_RELOAD || !window.location.hash) {
    window.addEventListener('pageshow', function () { jumpTopNow(); });
    window.addEventListener('load', function () { jumpTopNow(); setTimeout(jumpTopNow, 0); });
  }

  /* ---------- 콘텐츠 데이터 ---------- */
  var TRAILERS = [
    {
      id: 'trailer_1',
      title: '파닉스 히어로 보러가기',
      short: '예고편 1 · 파닉스 히어로 보러가기',
      series: '예고편 1',
      dur: '1:17',
      src: 'assets/video/trailer_1_hero.mp4',
      poster: 'assets/img/thumb_trailer_1.jpg'
    },
    {
      id: 'trailer_3',
      title: '코니호 대작전 보러가기',
      short: '예고편 2 · 코니호 대작전 보러가기',
      series: '예고편 2',
      dur: '1:26',
      src: 'assets/video/trailer_3_space.mp4?v=25',
      poster: 'assets/img/thumb_trailer_3.jpg'
    },
    {
      id: 'trailer_2',
      title: '파닉스 마법사 보러가기',
      short: '예고편 3 · 파닉스 마법사 보러가기',
      series: '예고편 3',
      dur: '1:25',
      src: 'assets/video/trailer_2_magic.mp4?v=24',
      poster: 'assets/img/thumb_trailer_2.jpg'
    }
  ];

  var MEDIA = {
    chant_sd1_u1: {
      aspect: 'vertical',
      kicker: 'SOUND DOCTOR · SD 1 UNIT 1',
      title: 'B · T — Tiger, ten, top, tomato!',
      sub: 'Sound Doctor Chant · 선생님이 부르면 코니와 함께 따라 불러요 (30초 맛보기)',
      src: 'assets/video/chant_sd1_u1.mp4',
      poster: 'assets/img/poster_sd1_u1.jpg'
    },
    chant_sd2_u1: {
      aspect: 'vertical',
      kicker: 'SOUND DOCTOR · SD 2 UNIT 1',
      title: 'M · H — Map, mad, man, mask!',
      sub: 'Sound Doctor Chant · 선생님이 부르면 코니와 함께 따라 불러요 (30초 맛보기)',
      src: 'assets/video/chant_sd2_u1.mp4',
      poster: 'assets/img/poster_sd2_u1.jpg'
    },
    chant_sd5_u6: {
      aspect: 'vertical',
      kicker: 'SOUND DOCTOR · SD 5 UNIT 6',
      title: 'sn · sm · sw — Snake, smile, swim!',
      sub: 'Sound Doctor Chant · 선생님이 부르면 코니와 함께 따라 불러요 (30초 맛보기)',
      src: 'assets/video/chant_sd5_u6.mp4',
      poster: 'assets/img/poster_sd5_u6.jpg'
    },
    chant_sd6_u6: {
      aspect: 'vertical',
      kicker: 'SOUND DOCTOR · SD 6 UNIT 6',
      title: 'ir · ur · er · or · ar — Bird, girl, purple, nurse, turtle!',
      sub: 'Sound Doctor Chant · 선생님이 부르면 코니와 함께 따라 불러요 (30초 맛보기)',
      src: 'assets/video/chant_sd6_u6.mp4',
      poster: 'assets/img/poster_sd6_u6.jpg'
    },
    coaster_sd3: {
      aspect: 'horizontal',
      kicker: 'ROLLER COASTER · SD 3 · p.55 Track 24',
      title: '“A bee is in the sea.”',
      sub: '2문장 맛보기 · ▲ HIGH bee · sea / ▽ LOW A · is in the (0분 24초)',
      src: 'assets/video/coaster_sd3_2sent.mp4?v=38',
      poster: 'assets/img/thumb_coaster_sd3.jpg'
    },
    coaster_sd4: {
      aspect: 'horizontal',
      kicker: 'ROLLER COASTER · SD 4 · p.16 Track 06',
      title: '“I like the peach.”',
      sub: '2문장 맛보기 · ▲ HIGH like · peach / ▽ LOW I · the (0분 22초)',
      src: 'assets/video/coaster_sd4_2sent.mp4?v=38',
      poster: 'assets/img/thumb_coaster_sd4.jpg'
    },
    blend_sd1_u4: {
      aspect: 'horizontal',
      kicker: 'SOUND DOCTOR · SD 1 UNIT 4 · BLENDING',
      title: 'p + a + n → pan! — short a /æ/',
      sub: '소리를 하나로 합체하는 블렌딩 타일 타임 · 30초 맛보기 (pan · nap · tan · bag · bat · pen · net)',
      src: 'assets/video/blend_sd1_u4.mp4?v=27',
      poster: 'assets/img/thumb_blend_sd1_u4.jpg?v=27'
    },
    blend_sd1_u8: {
      aspect: 'horizontal',
      kicker: 'SOUND DOCTOR · SD 1 UNIT 8 · BLENDING',
      title: 'k + i + t → kit! — short i /ɪ/',
      sub: '소리를 하나로 합체하는 블렌딩 타일 타임 · 30초 맛보기 (big · ink · kit · dig · lid · kid · it)',
      src: 'assets/video/blend_sd1_u8.mp4?v=27',
      poster: 'assets/img/thumb_blend_sd1_u8.jpg?v=27'
    },
    storybook_sd1_u5: {
      aspect: 'horizontal',
      kicker: 'NEUROPHONICS STEP 4 · STORYBOOK · SD 1 UNIT 5',
      title: '〈Sweet Jam for the King〉 — Ss · Jj · Kk Storybook',
      sub: '소리와 의미를 통합해 읽는 그림책 · 팝업북 2컷 예시 영상 (0분 12초) — A green snake sings under the warm sun! → Zoom! A king flies in on a little paper jet!',
      src: 'assets/video/storybook_sd1_u5_2cuts.mp4?v=39',
      poster: 'assets/img/thumb_storybook_sd1_u5.jpg?v=39'
    },
    verbsong_1: {
      aspect: 'horizontal',
      kicker: '',
      title: '동사 3단 변화',
      sub: '',
      src: 'assets/video/verbsong_1.mp4',
      poster: 'assets/img/thumb_verbsong.jpg'
    },
    idiomsong_1: {
      aspect: 'horizontal',
      kicker: '',
      title: 'Idiom Song',
      sub: '',
      src: 'assets/video/idiomsong_1.mp4',
      poster: 'assets/img/thumb_idiomsong.jpg'
    }
  };

  /* ---------- 그림 확대 모달 콘텐츠 (워크시트 · 링카드) ---------- */
  var ZOOM = {
    ws1: {
      img: 'assets/img/worksheet_sd1_u1_p1.jpg', w: 1400,
      kicker: 'WORKSHEET · SD 1 UNIT 1 · PAGE 1 / 2',
      title: 'Trace & Say · Sound Sorting Circle',
      sub: 'Bb / Tt 재밌는 파닉스 워크시트 1쪽 — 그림을 누르면 크게 확대돼요.'
    },
    ws2: {
      img: 'assets/img/worksheet_sd1_u1_p2.jpg', w: 1400,
      kicker: 'WORKSHEET · SD 1 UNIT 1 · PAGE 2 / 2',
      title: 'Match It! · Missing Letter · Word Search',
      sub: 'Bb / Tt 재밌는 파닉스 워크시트 2쪽 — 그림을 누르면 크게 확대돼요.'
    },
    rc_pan: {
      img: 'assets/img/ringcard_blend_pan.jpg?v=27', w: 1000,
      kicker: 'BLENDING RING CARD · SD 1 UNIT 4 · short a /æ/',
      title: 'p + a + n → pan — 냄비 · 프라이팬',
      sub: '소리 점을 손가락으로 짚으며 /p/ → /æ/ → /n/ → pan! — 그림을 누르면 크게 확대돼요.'
    },
    rc_kit: {
      img: 'assets/img/ringcard_blend_kit.jpg?v=27', w: 1000,
      kicker: 'BLENDING RING CARD · SD 1 UNIT 8 · short i /ɪ/',
      title: 'k + i + t → kit — 공구함',
      sub: '소리 점을 손가락으로 짚으며 /k/ → /ɪ/ → /t/ → kit! — 그림을 누르면 크게 확대돼요.'
    },
    rc_not: {
      img: 'assets/img/ringcard_blend_not.jpg?v=27', w: 1000,
      kicker: 'BLENDING RING CARD · SD 2 UNIT 4 · short o /ɑ/',
      title: 'n + o + t → not — ~않다 · 아니다',
      sub: '소리 점을 손가락으로 짚으며 /n/ → /ɑ/ → /t/ → not! — 그림을 누르면 크게 확대돼요.'
    },
    rc_gum: {
      img: 'assets/img/ringcard_blend_gum.jpg?v=27', w: 1000,
      kicker: 'BLENDING RING CARD · SD 2 UNIT 8 · short u /ʌ/',
      title: 'g + u + m → gum — 껌',
      sub: '소리 점을 손가락으로 짚으며 /g/ → /ʌ/ → /m/ → gum! — 그림을 누르면 크게 확대돼요.'
    },
    sb_cover: {
      img: 'assets/img/storybook_sd1_u5_cover.jpg?v=37', w: 1344,
      kicker: 'STORYBOOK · SD 1 UNIT 5 · Ss · Jj · Kk',
      title: '〈Sweet Jam for the King〉 — 표지',
      sub: 'Sweet Jam for the King — A Storybook with Cony · Ss · Jj · Kk · snake · sun · sing · jet · jam · juice · kangaroo · kite · king — 그림을 누르면 크게 확대돼요.'
    },
    sb_cut2: {
      img: 'assets/img/storybook_sd1_u5_cut2.jpg?v=37', w: 1334,
      kicker: 'STORYBOOK · SD 1 UNIT 5 · Ss · Jj · Kk · 2/4',
      title: '〈Sweet Jam for the King〉 — 2/4쪽 장면',
      sub: 'Zoom! A king flies in on a little paper jet! — 그림을 누르면 크게 확대돼요.'
    },
    sb_cut3: {
      img: 'assets/img/storybook_sd1_u5_cut3.jpg?v=37', w: 1334,
      kicker: 'STORYBOOK · SD 1 UNIT 5 · Ss · Jj · Kk · 3/4',
      title: '〈Sweet Jam for the King〉 — 3/4쪽 장면',
      sub: 'A kangaroo flies a kite with sweet jam and juice! — 그림을 누르면 크게 확대돼요.'
    }
  };

  /* ---------- DOM ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var heroVideo = $('heroVideo');
  var screen = $('screen');
  var soundBtn = $('soundBtn');
  var soundIcon = $('soundIcon');
  var soundLabel = $('soundLabel');
  var heroNowTitle = $('heroNowTitle');
  var heroSeries = $('heroSeries');
  var heroDur = $('heroDur');
  var heroDots = Array.prototype.slice.call(document.querySelectorAll('.dot-btn'));
  var trailerCards = Array.prototype.slice.call(document.querySelectorAll('.trailer-card'));
  var mediaCards = Array.prototype.slice.call(document.querySelectorAll('[data-media]'));

  var modal = $('modal');
  var modalSheet = $('modalSheet');
  var modalWrap = $('modalWrap');
  var modalVideo = $('modalVideo');
  var modalKicker = $('modalKicker');
  var modalTitle = $('modalTitle');
  var modalSub = $('modalSub');

  var imgModal = $('imgModal');
  var imgStage = $('imgStage');
  var imgPic = $('imgModalPic');
  var imgKicker = $('imgModalKicker');
  var imgTitle = $('imgModalTitle');
  var imgSub = $('imgModalSub');
  var imgZoomTip = $('imgZoomTip');

  /* ======================================================================
     1) 히어로 예고편 자동 재생 슬롯
     ====================================================================== */
  var heroIdx = 0;             // 시작 = 예고편 1
  var heroPausedByOverlay = false;

  function setSoundUI(isOn) {
    if (isOn) {
      soundBtn.classList.add('on');
      soundBtn.setAttribute('aria-pressed', 'true');
      soundBtn.setAttribute('aria-label', '소리 끄기');
      soundIcon.textContent = '🔊';
      soundLabel.textContent = '소리 켜짐 · 누르면 끄기';
    } else {
      soundBtn.classList.remove('on');
      soundBtn.setAttribute('aria-pressed', 'false');
      soundBtn.setAttribute('aria-label', '소리 켜고 보기');
      soundIcon.textContent = '🔊';
      soundLabel.textContent = '소리 켜고 보기';
    }
  }

  function updateHeroUI() {
    var t = TRAILERS[heroIdx];
    heroNowTitle.textContent = t.short;
    heroSeries.textContent = t.series;
    heroDur.textContent = t.dur;
    heroDots.forEach(function (d, i) {
      d.classList.toggle('active', i === heroIdx);
      d.setAttribute('aria-selected', i === heroIdx ? 'true' : 'false');
    });
    trailerCards.forEach(function (c, i) {
      c.classList.toggle('active', i === heroIdx);
    });
  }

  function loadTrailer(idx, opts) {
    opts = opts || {};
    var t = TRAILERS[idx];
    heroIdx = idx;
    if (heroVideo.getAttribute('data-src') !== t.src) {
      heroVideo.setAttribute('data-src', t.src);
      heroVideo.src = t.src;
      heroVideo.poster = t.poster;
      heroVideo.load();
    }
    if (opts.unmute) {
      heroVideo.muted = false;
      setSoundUI(true);
    }
    updateHeroUI();
    if (opts.autoplay !== false) {
      var p = heroVideo.play();
      if (p && p.catch) p.catch(function () { /* 자동재생 차단 시 포스터 유지 */ });
    }
    if (opts.flash) {
      screen.classList.remove('flash');
      void screen.offsetWidth;
      screen.classList.add('flash');
    }
  }

  heroVideo.addEventListener('ended', function () {
    loadTrailer((heroIdx + 1) % TRAILERS.length, { autoplay: true });
  });

  soundBtn.addEventListener('click', function () {
    if (heroVideo.muted) {
      heroVideo.muted = false;
      setSoundUI(true);
      var p = heroVideo.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      heroVideo.muted = true;
      setSoundUI(false);
    }
  });

  heroDots.forEach(function (d) {
    d.addEventListener('click', function () {
      var idx = Number(d.getAttribute('data-idx')) || 0;
      loadTrailer(idx, { autoplay: true, unmute: true, flash: true });
      cntTrailer(idx);
    });
  });

  trailerCards.forEach(function (c) {
    c.addEventListener('click', function () {
      var idx = Number(c.getAttribute('data-trailer')) || 0;
      closeModal(true);
      loadTrailer(idx, { autoplay: true, unmute: true, flash: true });
      cntTrailer(idx);
      var cinema = $('cinema');
      if (cinema && cinema.scrollIntoView) {
        cinema.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  });

  /* ======================================================================
     2) 챈트 · 롤러코스터 · 노래 맛보기 모달 플레이어
     ====================================================================== */
  var lastTrigger = null;

  function pauseHeroForOverlay() {
    if (heroVideo && !heroVideo.paused) {
      heroVideo.pause();
      heroPausedByOverlay = true;
    }
  }

  function resumeHeroAfterOverlay() {
    if (heroPausedByOverlay && heroVideo) {
      heroPausedByOverlay = false;
      var p = heroVideo.play();
      if (p && p.catch) p.catch(function () {});
    }
  }

  function openModal(id, trigger) {
    var m = MEDIA[id];
    if (!m) return;
    cntPreview(id);
    lastTrigger = trigger || null;
    pauseHeroForOverlay();

    modalWrap.className = 'modal-video-wrap ' + m.aspect;
    modalSheet.classList.toggle('wide', m.aspect === 'horizontal');
    modalKicker.textContent = m.kicker;
    modalTitle.textContent = m.title;
    modalSub.textContent = m.sub;

    modalVideo.src = m.src;
    modalVideo.poster = m.poster || '';
    modal.hidden = false;
    document.body.classList.add('modal-open');
    modalVideo.load();

    var p = modalVideo.play();
    if (p && p.catch) {
      p.catch(function () {
        modalVideo.muted = true;
        var p2 = modalVideo.play();
        if (p2 && p2.catch) p2.catch(function () {});
      });
    }
    var closeBtn = modal.querySelector('.modal-close');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closeModal(silent) {
    if (!modal || modal.hidden) return;
    modalVideo.pause();
    modalVideo.removeAttribute('src');
    modalVideo.removeAttribute('poster');
    modalVideo.load();
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    if (!silent && lastTrigger && lastTrigger.focus) {
      lastTrigger.focus({ preventScroll: true });
    }
    lastTrigger = null;
    resumeHeroAfterOverlay();
  }

  mediaCards.forEach(function (card) {
    card.addEventListener('click', function () {
      openModal(card.getAttribute('data-media'), card);
    });
  });

  Array.prototype.slice.call(modal.querySelectorAll('[data-close]')).forEach(function (el) {
    el.addEventListener('click', function () { closeModal(); });
  });

  /* ======================================================================
     3) 그림 확대 모달 (워크시트 · 링카드)
     ====================================================================== */
  var zoomTrigger = null;
  var imagePausedHero = false;

  function openZoom(id, trigger) {
    var z = ZOOM[id];
    if (!z || !imgModal) return;
    zoomTrigger = trigger || null;
    if (heroVideo && !heroVideo.paused) {
      heroVideo.pause();
      imagePausedHero = true;
    }
    imgStage.classList.remove('zoomed');
    imgStage.scrollTop = 0;
    imgStage.scrollLeft = 0;
    imgStage.style.setProperty('--zw', z.w + 'px');
    imgPic.src = z.img;
    imgPic.alt = z.title + ' 크게 보기';
    imgKicker.textContent = z.kicker;
    imgTitle.textContent = z.title;
    imgSub.textContent = z.sub;
    if (imgZoomTip) imgZoomTip.hidden = false;
    imgModal.hidden = false;
    document.body.classList.add('modal-open');
    var closeBtn = imgModal.querySelector('.modal-close');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closeZoom(silent) {
    if (!imgModal || imgModal.hidden) return;
    imgModal.hidden = true;
    imgStage.classList.remove('zoomed');
    imgPic.removeAttribute('src');
    document.body.classList.remove('modal-open');
    if (!silent && zoomTrigger && zoomTrigger.focus) zoomTrigger.focus({ preventScroll: true });
    zoomTrigger = null;
    if (imagePausedHero && heroVideo) {
      imagePausedHero = false;
      var p = heroVideo.play();
      if (p && p.catch) p.catch(function () {});
    }
  }

  function toggleZoom() {
    var on = imgStage.classList.toggle('zoomed');
    if (imgZoomTip) imgZoomTip.hidden = on;
    if (!on) {
      imgStage.scrollTop = 0;
      imgStage.scrollLeft = 0;
    }
  }

  Array.prototype.slice.call(document.querySelectorAll('[data-zoom]')).forEach(function (el) {
    el.addEventListener('click', function () {
      openZoom(el.getAttribute('data-zoom'), el);
    });
  });

  if (imgPic) imgPic.addEventListener('click', toggleZoom);
  if (imgModal) {
    Array.prototype.slice.call(imgModal.querySelectorAll('[data-imgclose]')).forEach(function (el) {
      el.addEventListener('click', function () { closeZoom(); });
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeModal(); closeZoom(); }
  });

  /* ======================================================================
     4) 신학기 파닉스 등록 선물 복권 — 기프티콘 8종
     - 1만원 4종 각 17.5% (합 70%) / 3만원 4종 각 7.5% (합 30%) = 100%
     - 60% 이상 긁으면 자동 오픈 · 폭죽가루 · 당첨증 PNG 저장
     - 결과는 localStorage에 저장돼 새로 열어도 같은 복권
     ====================================================================== */
  var LOTTO_KEY = 'chaeum_phonics_lotto_v2';
  var LOTTO_POOL = [
    { brand: '스타벅스', amount: '3만원', w: 7.5 },
    { brand: '스타벅스', amount: '1만원', w: 17.5 },
    { brand: '올리브영', amount: '3만원', w: 7.5 },
    { brand: '올리브영', amount: '1만원', w: 17.5 },
    { brand: '다이소', amount: '3만원', w: 7.5 },
    { brand: '다이소', amount: '1만원', w: 17.5 },
    { brand: '메가커피', amount: '3만원', w: 7.5 },
    { brand: '메가커피', amount: '1만원', w: 17.5 }
  ];
  var PRIZE_RED = '#C81E32';
  var lBox = $('lottoBox');
  var lCanvas = $('scratch');
  var lCtx = lCanvas ? lCanvas.getContext('2d') : null;
  var lPrizePct = $('prizePct');
  var lPrizeMeta = $('prizeMeta');
  var lHint = $('lottoHint');
  var lSave = $('lottoSave');
  var lFc = $('confetti');
  var lFctx = lFc ? lFc.getContext('2d') : null;
  var LCOLS = 20, LROWS = 15, LCELLS = new Uint8Array(LCOLS * LROWS);
  var lCleared = 0, lDrawing = false, lRevealed = false;
  var lLastX = 0, lLastY = 0, lRect = null, lLastBoxW = 0;
  var lParticles = [], lAnimId = null;
  var lotto = null;

  function lPickPrize() {
    var total = 0, i;
    for (i = 0; i < LOTTO_POOL.length; i++) total += LOTTO_POOL[i].w;
    var r = Math.random() * total;
    for (i = 0; i < LOTTO_POOL.length; i++) {
      r -= LOTTO_POOL[i].w;
      if (r <= 0) return LOTTO_POOL[i];
    }
    return LOTTO_POOL[0];
  }

  function lPrizeText(p) {
    return p.brand + ' ' + p.amount;
  }

  function lMakeCode() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = 'CH-';
    for (var i = 0; i < 6; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
    return s;
  }

  function lNowText() {
    var d = new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function lReadCookie() {
    try {
      var m = document.cookie.match(new RegExp('(?:^|; )' + LOTTO_KEY + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : null;
    } catch (e) { return null; }
  }

  function lWriteCookie(val) {
    try {
      document.cookie = LOTTO_KEY + '=' + encodeURIComponent(val) + '; path=/; max-age=31536000; SameSite=Lax';
    } catch (e) {}
  }

  function lLoad() {
    var sources = [];
    try { sources.push(window.localStorage.getItem(LOTTO_KEY)); } catch (e) {}
    sources.push(lReadCookie());
    for (var i = 0; i < sources.length; i++) {
      var raw = sources[i];
      if (!raw) continue;
      try {
        var s = JSON.parse(raw);
        if (s && typeof s === 'object' && s.brand && s.amount && s.code) {
          var loaded = {
            brand: String(s.brand),
            amount: String(s.amount),
            code: String(s.code),
            dateText: String(s.dateText || lNowText()),
            revealed: !!s.revealed
          };
          var json = JSON.stringify(loaded);
          try { window.localStorage.setItem(LOTTO_KEY, json); } catch (e) {}
          lWriteCookie(json);
          return loaded;
        }
      } catch (e) {}
    }
    return null;
  }

  function lSaveState() {
    var json = JSON.stringify(lotto);
    try { window.localStorage.setItem(LOTTO_KEY, json); } catch (e) {}
    lWriteCookie(json);
  }

  function lRoundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function lDrawFoil() {
    if (!lBox || !lCanvas || !lCtx) return;
    var rect = lBox.getBoundingClientRect();
    lRect = rect;
    lLastBoxW = Math.round(rect.width);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    lCanvas.width = Math.max(1, Math.round(rect.width * dpr));
    lCanvas.height = Math.max(1, Math.round(rect.height * dpr));
    lCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var w = rect.width, h = rect.height;

    lCtx.globalCompositeOperation = 'source-over';
    var g = lCtx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#F8ECCF');
    g.addColorStop(0.5, '#EBD3A3');
    g.addColorStop(1, '#F4DFB8');
    lCtx.fillStyle = g;
    lCtx.fillRect(0, 0, w, h);

    for (var i = 0; i < 90; i++) {
      var x = Math.random() * w;
      var y = Math.random() * h;
      var rad = Math.random() * 2 + 0.5;
      lCtx.fillStyle = (i % 5 === 0)
        ? 'rgba(255, 255, 255, ' + (0.5 + Math.random() * 0.35) + ')'
        : 'rgba(184, 132, 58, ' + (0.14 + Math.random() * 0.2) + ')';
      lCtx.beginPath();
      lCtx.arc(x, y, rad, 0, Math.PI * 2);
      lCtx.fill();
    }

    lCtx.fillStyle = '#5A3E1A';
    lCtx.font = '700 ' + Math.max(13, Math.min(18, Math.floor(w / 18))) + 'px Pretendard, sans-serif';
    lCtx.textAlign = 'center';
    lCtx.textBaseline = 'middle';
    lCtx.fillText('손가락으로 긁어서 경품 확인', w / 2, h / 2);

    lCanvas.classList.remove('done');
  }

  function lBuildCoupon() {
    var c = document.createElement('canvas');
    c.width = 1080;
    c.height = 1080;
    var g = c.getContext('2d');

    var bg = g.createLinearGradient(0, 0, 1080, 1080);
    bg.addColorStop(0, '#fff2df');
    bg.addColorStop(0.55, '#fffaf1');
    bg.addColorStop(1, '#e8efff');
    g.fillStyle = bg;
    g.fillRect(0, 0, 1080, 1080);

    var cols = ['#e85d4a', '#f6c445', '#2680d9', '#12877a', '#a855f7'];
    for (var i = 0; i < 55; i++) {
      g.fillStyle = cols[i % cols.length];
      g.globalAlpha = 0.22;
      g.beginPath();
      g.arc(Math.random() * 1080, Math.random() * 1080, 6 + Math.random() * 10, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    g.fillStyle = '#ffffff';
    lRoundRect(g, 84, 140, 912, 800, 44);
    g.fill();
    g.strokeStyle = '#f2dfa3';
    g.lineWidth = 6;
    g.stroke();

    g.fillStyle = '#1f2447';
    lRoundRect(g, 250, 210, 580, 68, 34);
    g.fill();
    g.fillStyle = '#fef08a';
    g.font = '700 28px Pretendard, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('신학기 파닉스반 등록 선물 당첨증', 540, 244);

    g.fillStyle = PRIZE_RED;
    var ptext = lPrizeText(lotto);
    var psize = 106;
    g.font = '800 ' + psize + 'px Pretendard, sans-serif';
    while (g.measureText(ptext).width > 840 && psize > 44) {
      psize -= 4;
      g.font = '800 ' + psize + 'px Pretendard, sans-serif';
    }
    g.fillText(ptext, 540, 470);

    g.strokeStyle = 'rgba(31,36,71,0.12)';
    g.lineWidth = 3;
    g.setLineDash([12, 10]);
    g.beginPath(); g.moveTo(160, 600); g.lineTo(920, 600); g.stroke();
    g.setLineDash([]);

    g.fillStyle = '#5b6475';
    g.font = '600 26px Pretendard, sans-serif';
    g.fillText('발급번호  ' + lotto.code + '   |   ' + lotto.dateText, 540, 660);

    g.fillStyle = 'rgba(20,20,50,0.55)';
    g.font = '600 26px Pretendard, sans-serif';
    g.fillText('(수강 등록 시 지급)', 540, 716);

    g.fillStyle = '#1f2447';
    g.font = '700 30px Pretendard, sans-serif';
    g.fillText('리더스채움학원 · 파머스영어 금동캠퍼스', 540, 806);
    g.fillStyle = '#5b6475';
    g.font = '600 24px Pretendard, sans-serif';
    g.fillText('상담 02)806-6660 · 010-3997-8291 | 관악 우방아파트 상가 4F', 540, 862);

    if (lSave) {
      lSave.href = c.toDataURL('image/png');
      lSave.download = '파닉스_등록선물_' + lotto.brand + '_' + lotto.amount + '_당첨증_' + lotto.code + '.png';
    }
  }

  function lMarkGrid(x, y, w, h) {
    var r = 28;
    var c0 = Math.max(0, Math.floor(((x - r) / w) * LCOLS));
    var c1 = Math.min(LCOLS - 1, Math.floor(((x + r) / w) * LCOLS));
    var r0 = Math.max(0, Math.floor(((y - r) / h) * LROWS));
    var r1 = Math.min(LROWS - 1, Math.floor(((y + r) / h) * LROWS));
    for (var ry = r0; ry <= r1; ry++) {
      for (var cx = c0; cx <= c1; cx++) {
        var idx = ry * LCOLS + cx;
        if (!LCELLS[idx]) { LCELLS[idx] = 1; lCleared++; }
      }
    }
  }

  function lScratchAt(clientX, clientY, isStart) {
    if (lRevealed || !lCtx) return;
    var rect = lRect || lCanvas.getBoundingClientRect();
    var x = clientX - rect.left;
    var y = clientY - rect.top;
    lCtx.globalCompositeOperation = 'destination-out';
    if (isStart) {
      lCtx.beginPath();
      lCtx.arc(x, y, 28, 0, Math.PI * 2);
      lCtx.fill();
    } else {
      lCtx.lineWidth = 56;
      lCtx.lineCap = 'round';
      lCtx.lineJoin = 'round';
      lCtx.beginPath();
      lCtx.moveTo(lLastX, lLastY);
      lCtx.lineTo(x, y);
      lCtx.stroke();
    }
    lLastX = x;
    lLastY = y;
    lMarkGrid(x, y, rect.width, rect.height);
    if (lCleared / (LCOLS * LROWS) >= 0.60) lCheckCleared();
  }

  function lCheckCleared() {
    if (lRevealed) return;
    if (lCleared / (LCOLS * LROWS) >= 0.60) {
      lRevealed = true;
      lotto.revealed = true;
      lSaveState();
      lCanvas.classList.add('done');
      lHint.textContent = '🎉 축하합니다! ' + lPrizeText(lotto) + ' 당첨! 아래 버튼으로 저장하세요';
      lHint.classList.add('won');
      lSave.classList.remove('disabled');
      lBuildCoupon();
      lLaunchFireworks();
      cntLottoScratch(); /* 2027-01-02: 복권을 다 긁어 당첨 결과가 열린 순간 1회 */
    }
  }

  function lResizeFc() {
    if (!lFc) return;
    lFc.width = window.innerWidth;
    lFc.height = window.innerHeight;
  }

  function lLaunchFireworks() {
    if (!lFctx) return;
    var colors = ['#e85d4a', '#f6c445', '#2680d9', '#12877a', '#ff7eb6', '#a855f7', '#fef08a'];
    var origins = [
      { x: lFc.width * 0.25, y: lFc.height * 0.32 },
      { x: lFc.width * 0.75, y: lFc.height * 0.32 },
      { x: lFc.width * 0.50, y: lFc.height * 0.24 }
    ];
    origins.forEach(function (o) {
      for (var i = 0; i < 65; i++) {
        var ang = Math.random() * Math.PI * 2;
        var spd = 2.5 + Math.random() * 8.5;
        lParticles.push({
          x: o.x, y: o.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 2.5,
          size: 5 + Math.random() * 7,
          color: colors[Math.floor(Math.random() * colors.length)],
          rot: Math.random() * 6,
          vrot: (Math.random() - 0.5) * 0.3,
          life: 1,
          decay: 0.008 + Math.random() * 0.008
        });
      }
    });
    if (!lAnimId) lStepFireworks();
  }

  function lStepFireworks() {
    lFctx.clearRect(0, 0, lFc.width, lFc.height);
    lParticles = lParticles.filter(function (p) { return p.life > 0; });
    for (var i = 0; i < lParticles.length; i++) {
      var p = lParticles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.16;
      p.vx *= 0.985;
      p.rot += p.vrot;
      p.life -= p.decay;
      lFctx.save();
      lFctx.globalAlpha = Math.max(0, p.life);
      lFctx.translate(p.x, p.y);
      lFctx.rotate(p.rot);
      lFctx.fillStyle = p.color;
      lFctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      lFctx.restore();
    }
    if (lParticles.length > 0) {
      lAnimId = requestAnimationFrame(lStepFireworks);
    } else {
      lAnimId = null;
      lFctx.clearRect(0, 0, lFc.width, lFc.height);
    }
  }

  function lApplyState() {
    if (lPrizePct) lPrizePct.textContent = lotto.brand + ' ' + lotto.amount;
    lPrizeMeta.textContent = lotto.code + ' · ' + lotto.dateText;
  }

  function lInitLotto() {
    if (!lCanvas || !lCtx || !lBox || !lSave) return;
    lotto = lLoad();
    if (!lotto) {
      var lp = lPickPrize();
      lotto = { brand: lp.brand, amount: lp.amount, code: lMakeCode(), dateText: lNowText(), revealed: false };
      lSaveState();
    }
    lApplyState();
    lResizeFc();
    lRevealed = !!lotto.revealed;
    lCleared = 0;
    LCELLS.fill(0);
    if (lRevealed) {
      lCanvas.classList.add('done');
      lHint.textContent = '🎉 축하합니다! ' + lPrizeText(lotto) + ' 당첨! 아래 버튼으로 저장하세요';
      lHint.classList.add('won');
      lSave.classList.remove('disabled');
      lBuildCoupon();
    } else {
      lHint.textContent = '손가락으로 긁어서 경품 확인하기';
      lHint.classList.remove('won');
      lSave.classList.add('disabled');
      lSave.href = '#';
      lDrawFoil();
    }
  }

  if (lCanvas) {
    lCanvas.addEventListener('pointerdown', function (e) {
      if (lRevealed) return;
      if (e.cancelable) e.preventDefault();
      lDrawing = true;
      lRect = lCanvas.getBoundingClientRect();
      try { lCanvas.setPointerCapture(e.pointerId); } catch (err) {}
      lScratchAt(e.clientX, e.clientY, true);
    });
    lCanvas.addEventListener('pointermove', function (e) {
      if (!lDrawing) return;
      if (e.cancelable) e.preventDefault();
      lScratchAt(e.clientX, e.clientY, false);
    });
    lCanvas.addEventListener('pointerup', function () {
      lDrawing = false;
      lCheckCleared();
    });
    lCanvas.addEventListener('pointercancel', function () { lDrawing = false; });
    /* 효 님 지시(2026-12-26): 복권 긁을 때 화면이 같이 위아래로 스크롤되지 않게 터치 기본 동작 차단 */
    lCanvas.addEventListener('touchstart', function (e) {
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    lCanvas.addEventListener('touchmove', function (e) {
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
  }

  /* 2027-01-02: 당첨증 사진 저장 버튼(📸) 탭 — 결과가 열린 상태에서 누를 때만 1회 */
  if (lSave) {
    lSave.addEventListener('click', function () {
      if (!lRevealed) return;
      cntLottoSave();
    });
  }

  window.addEventListener('resize', function () {
    lResizeFc();
    if (!lBox || !lCanvas || lRevealed) return;
    var w = Math.round(lBox.getBoundingClientRect().width);
    if (w !== lLastBoxW) {
      LCELLS.fill(0);
      lCleared = 0;
      lDrawFoil();
    }
  });

  /* ======================================================================
     4.5) 숨김 방문 카운터 — 학부모 화면 변화 0px · 개인정보 전송 0건
     - 무료 공개 카운터 Abacus(https://abacus.jasoncameron.dev) · 가입 없음 · CORS *
     - 보내는 값: 카운터 이름만 (visits, visits_YYYYMMDD, trailer_play, trailer_1~3, preview_play, preview_<id>,
       lotto_scratch, lotto_scratch_YYYYMMDD, lotto_save, lotto_save_YYYYMMDD)
       IP·기기·이름·전화번호 등 어떤 개인정보도 보내지 않음 (referrer도 안 보냄)
     - 같은 탭에서 새로고침 연타해도 sessionStorage 플래그로 1회만 셈
     - 조회는 work/web_counter_info.md 의 curl 명령으로 (화면에는 아무것도 표시하지 않음)
     ====================================================================== */
  var CNT_API = 'https://abacus.jasoncameron.dev';
  var CNT_NS = 'pamus-phonics-v2';
  var CNT_FLAG = 'pamus_cnt_';

  function cntKstYmd() {
    var k = new Date(Date.now() + 9 * 3600 * 1000); /* 한국시간(KST) 기준 날짜 */
    return k.getUTCFullYear() + String(k.getUTCMonth() + 1).padStart(2, '0') + String(k.getUTCDate()).padStart(2, '0');
  }

  function cntHit(key) {
    if (!key) return;
    try {
      if (window.sessionStorage.getItem(CNT_FLAG + key)) return; /* 같은 탭 1회만 */
      window.sessionStorage.setItem(CNT_FLAG + key, '1');
    } catch (e) {}
    try {
      if (!window.fetch) return;
      var p = window.fetch(CNT_API + '/hit/' + CNT_NS + '/' + encodeURIComponent(key), {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        keepalive: true
      });
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  function cntVisit() {
    cntHit('visits');
    cntHit('visits_' + cntKstYmd());
  }

  function cntTrailer(idx) {
    var t = TRAILERS[idx] || TRAILERS[0];
    var m = String(t.id || '').match(/(\d+)$/);
    var n = m ? Number(m[1]) : 1;
    if (!(n >= 1 && n <= 3)) n = 1;
    cntHit('trailer_play');
    cntHit('trailer_' + n);
  }

  function cntPreview(id) {
    if (!id) return;
    cntHit('preview_play');
    cntHit('preview_' + String(id).replace(/[^a-z0-9_]/gi, ''));
  }

  /* 2027-01-02 추가 — 신학기 파닉스 등록 선물 복권
     - lotto_scratch: 복권을 60% 이상 긁어 당첨 결과가 열린 순간 (lCheckCleared · 같은 복권은 다시 안 열림)
     - lotto_save: 당첨증 사진 저장 버튼(📸) 탭 */
  function cntLottoScratch() {
    cntHit('lotto_scratch');
    cntHit('lotto_scratch_' + cntKstYmd());
  }

  function cntLottoSave() {
    cntHit('lotto_save');
    cntHit('lotto_save_' + cntKstYmd());
  }

  /* ======================================================================
     5) 초기화
     ====================================================================== */
  function init() {
    setSoundUI(false);
    loadTrailer(heroIdx, { autoplay: true, unmute: false });
    lInitLotto();
    cntVisit();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
