/* 채움 스펠링비 챔피언십 · Spelling Bee 서바이벌 5×5 공용 설정 */
window.CHAEUM_BEE = {
  maxPlayers: 25,            // 5 × 5 = 25칸
  cols: 5,
  rows: 5,
  defaultTime: 20,
  times: [
    { v: 15, label: '15초', sub: '스피드' },
    { v: 20, label: '20초', sub: '기본' },
    { v: 30, label: '30초', sub: '여유' }
  ],

  /* ⚔️ 팀전 (2~4팀) — 입장 순서대로 빨강 → 파랑 → 초록 → 노랑 라운드로빈 배정 */
  teams: [
    { id: 0, key: 'red',    name: '빨강팀', short: '빨강', emoji: '🔴', color: '#E5484D', bg: '#FFE1DE' },
    { id: 1, key: 'blue',   name: '파랑팀', short: '파랑', emoji: '🔵', color: '#3E6BFF', bg: '#DDE6FF' },
    { id: 2, key: 'green',  name: '초록팀', short: '초록', emoji: '🟢', color: '#16A05C', bg: '#D6F5E3' },
    { id: 3, key: 'yellow', name: '노랑팀', short: '노랑', emoji: '🟡', color: '#D99A00', bg: '#FFF1BF' }
  ],
  teamOptions: [
    { v: 0, label: '👤 개인전' },
    { v: 2, label: '⚔️ 팀전 · 2팀 (빨강·파랑)' },
    { v: 3, label: '⚔️ 팀전 · 3팀 (빨강·파랑·초록)' },
    { v: 4, label: '⚔️ 팀전 · 4팀 (빨강·파랑·초록·노랑)' }
  ],

  /* 실시간 칠판 ↔ 폰 (realtime.js · 0원: BroadcastChannel + PeerJS P2P, Supabase anon 키 넣으면 자동 전환) */
  realtime: {
    SUPABASE_URL: 'https://mqgeshudexkvjcezhbgt.supabase.co',
    SUPABASE_ANON_KEY: '',
    ICE_SERVERS: null
  }
};
