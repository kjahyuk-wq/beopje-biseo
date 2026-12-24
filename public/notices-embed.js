/* 화면 안 틀로 열었으면(?embed=1) 제목과 맨 아랫줄을 감춘다 — 글이 그려지기 전에 정해야 깜빡이지 않아 따로 먼저 읽는다 */
if (new URLSearchParams(location.search).has('embed')) document.documentElement.classList.add('embed');
