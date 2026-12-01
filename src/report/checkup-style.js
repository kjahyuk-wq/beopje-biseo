/**
 * 조례 건강검진 결과 화면 — e호조식 모양과 “목록 | 손잡이 | 오른쪽 상세 패널” (2026. 11. 27. 사용자 확정 시안 A안).
 * 건강검진·자가진단에만 쓴다(본문 맨 앞 <style>로 넣어 공통 모양 style.js 위에 얹는다). 색·제목·요약 띠·표시 같은 e호조 바탕은
 * 모든 보고서가 함께 쓰도록 style.js(EHOJO_BASE)에도 같은 값으로 있다 — 바탕을 고칠 때는 두 곳을 함께 본다.
 *
 * 원칙(public/ehojo.css 와 같게): 흰 바탕 + 옅은 청회색 선 + 남색 제목, 틀은 각지게, 누르는 것만 3px, 그림자·색 번짐 없음.
 * 색은 뜻이 있을 때만 — 빨강=고칠 것, 주황=사람이 판단, 파랑=누르는 것·고른 것·참고.
 *
 * 구조: 카드(<article class="card">)는 내용을 모두 그대로 담고 있다.
 *  · 화면(스크립트가 돌면 html.ck): 카드를 표의 한 줄로 보여 주고(번호·이름·조·판정·상태), 줄을 누르면 오른쪽 패널에 그 카드 내용을 펼친다.
 *  · 인쇄·스크립트 없음: 카드가 그대로 한 단으로 이어진다 — 빠지는 내용이 없다.
 * 거르기(부서·주황 표시만)는 카드의 hidden 을 그대로 쓰므로 줄에도 똑같이 먹는다.
 */
import { HINT_JS } from './style.js';
export { hints } from './style.js';

export const CHECKUP_CSS = `
:root{color-scheme:light;--navy:#16294d;--head:#f2f5f9;--fg-head:#33435e;--line-weak:#e6eaf0;--hover:#f0f5fc;--stripe:#f7f9fc;--field:#bcc6d4;
--bg:#fff;--panel:#fff;--fg:#1d2633;--sub:#5f6b7c;--line:#cfd6e1;--soft:#f2f5f9;--accent:#2f5aa8;--accent-btn:#2f5aa8;--accent-fg:#fff;--accent-soft:#e3ecfa;
--red:#b93227;--red-bg:#fcf0ee;--orange:#9a4e00;--orange-bg:#fdf5e9;--orange-line:#ecd3ac;--blue:#2f5aa8;--blue-bg:#e3ecfa;--ok:#1f7a45;--ok-bg:#e9f4ee;--mark:#ffe38f;--shadow:none}
body{background:#fff;color:var(--fg);font:14px/1.6 "Malgun Gothic","맑은 고딕","Apple SD Gothic Neo","Noto Sans KR",Dotum,"돋움",sans-serif;-webkit-font-smoothing:auto}
*{scrollbar-width:thin;scrollbar-color:#c5cddb transparent}
::selection{background:#cfdcf3}
main{max-width:none;padding:14px 18px 64px}
a{color:var(--accent)}
.eyebrow{font-size:12.5px;font-weight:400;margin:0 0 2px}
h1{display:flex;align-items:center;gap:8px;font-size:19px;letter-spacing:0;color:var(--navy);margin:0 0 10px;padding:0 0 8px;border-bottom:1px solid var(--line)}
h1::before{content:"";flex:none;width:9px;height:9px;border-radius:2px;background:var(--accent)}
.lead{font-size:13.5px;color:var(--fg-head);margin:0 0 4px}
.sub{font-size:12.5px}
.legend-list{margin:6px 0;padding-left:18px}
.unit-note{margin:0 0 10px}
.filter-note{font-size:13px}

/* 살펴본 양 — 숫자 띠 (문장 대신) */
.counts{display:flex;flex-wrap:wrap;margin:8px 0 0;border:1px solid var(--line);background:var(--stripe)}
.counts>div{flex:1 1 auto;display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:5px 12px;border-right:1px solid var(--line-weak);font-size:12.5px;color:var(--fg-head)}
.counts>div:last-child{border-right:0}
.counts b{font-size:12px;font-weight:400;color:var(--sub);white-space:nowrap}
.counts .n,#hitN{margin-right:2px;font-size:16px;font-weight:700;color:var(--navy);font-variant-numeric:tabular-nums}
.counts+.filter-note+.tiles{margin-top:-1px}
/* 한 줄 안내 + ⓘ 단추, 누르면 메모 */
.hints{display:flex;flex-wrap:wrap;align-items:center;gap:2px 18px;margin:6px 0 0;font-size:12.5px;color:var(--fg-head)}
.hint{display:inline-flex;align-items:center;gap:5px}
.c-red{color:var(--red)}.c-orange{color:var(--orange)}
.hint-btn{position:relative;flex:none;appearance:none;width:18px;height:18px;padding:0;border:1px solid var(--field);border-radius:3px;background:#fff;color:var(--accent);font:italic 700 12px/1 Georgia,"Times New Roman",serif;cursor:pointer}
.hint-btn::after{content:"";position:absolute;inset:-7px}
.hint-btn:hover{border-color:var(--accent);background:var(--hover)}
.hint-btn[aria-expanded=true]{background:var(--accent);border-color:var(--accent);color:#fff}
.memo{margin:6px 0 0;padding:8px 12px;border:1px solid #e6d8a6;border-left:3px solid #d2b24a;background:#fffcee;color:var(--fg);font-size:12.5px;line-height:1.7}
.memo>*{margin:0;color:inherit;font-size:inherit}
.memo .legend-list{padding-left:18px}
html:not(.ck) .memo[hidden]{display:block!important}
html:not(.ck) .hint-btn{display:none}

/* 요약 — 한 줄 요약표 */
.tiles{display:flex;flex-wrap:wrap;gap:0;margin:10px 0 0;border:1px solid var(--line);background:#fff}
.tile,.tile.orange{flex:1 1 auto;flex-direction:row;align-items:baseline;justify-content:space-between;gap:12px;padding:6px 12px;background:#fff;border:0;border-right:1px solid var(--line-weak);border-radius:0;box-shadow:none}
.tile:last-child{border-right:0}
.tile span{font-size:12.5px;font-weight:400;color:var(--fg-head)}
.tile b{font-size:17px;line-height:1.3;letter-spacing:0;font-variant-numeric:tabular-nums}
.tile b small{font-size:12px;font-weight:400;margin-left:2px}

/* 종류로 건너뛰기 · 조회조건 줄 */
.jump{margin:8px 0 0}
.chips{gap:4px;padding:0}
.chip{min-height:24px;border-radius:3px;padding:0 8px;font-size:12.5px;font-weight:400;border-color:var(--field);background:#fff}
.chip:hover{border-color:var(--accent);background:var(--hover);color:var(--navy)}
.chip em{border-radius:2px;font-size:12px;font-weight:700;padding:0 5px}
/* 종류로 건너뛰기 — 판정별 표: 왼쪽 판정, 오른쪽 종류 이름과 오른쪽 맞춘 숫자(칸마다 누르면 그 묶음으로) */
.kgrid{border:1px solid var(--line);background:#fff}
.krow{display:flex;border-bottom:1px solid var(--line-weak)}
.krow:last-child{border-bottom:0}
.krow:not(:has(.chip:not([hidden]))){display:none}
.kh{flex:none;width:92px;display:flex;align-items:center;justify-content:center;background:var(--head);border-right:1px solid var(--line-weak);font-size:12.5px;font-weight:700;color:var(--fg-head)}
.kh.red{color:var(--red)}.kh.orange{color:var(--orange)}.kh.blue{color:var(--blue)}
.kc{flex:1;min-width:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}
.kgrid .chip{display:flex;justify-content:space-between;gap:8px;min-height:27px;padding:0 10px;border:0;border-right:1px solid var(--line-weak);border-radius:0;background:#fff;white-space:nowrap;overflow:hidden}
.kgrid .chip:hover{background:var(--hover);color:var(--navy)}
.kgrid .chip:focus-visible{outline-offset:-2px}
.kgrid .chip em{background:none;padding:0;font-size:13px;font-variant-numeric:tabular-nums}
@media (max-width:520px){.kh{width:64px}.kc{grid-template-columns:1fr}.kgrid .chip{min-height:30px;border-right:0;border-bottom:1px solid var(--line-weak)}.kgrid .chip:last-child{border-bottom:0}}
.toolbar{top:0;margin:8px 0 0;padding:4px 8px;gap:6px;background:var(--stripe);border:1px solid var(--line);backdrop-filter:none;-webkit-backdrop-filter:none}
.toolbar::before{content:"조회조건";align-self:stretch;display:flex;align-items:center;margin:-4px 2px -4px -8px;padding:0 10px;background:var(--head);border-right:1px solid var(--line-weak);font-size:12.5px;font-weight:700;color:var(--fg-head)}
.chip.toggle{order:2;color:var(--orange);border-color:var(--orange-line)}
.chip.toggle input{width:14px;height:14px}
.chip.toggle.new{color:var(--red);border-color:#eccfcb}
/* ‘새로’ — 지난 검진에 없던 곳. 작은 빨간 꼬리표(화면 목록·상세 패널·인쇄 공통) */
.nw{display:inline-block;margin-right:5px;padding:0 5px;border:1px solid #eccfcb;border-radius:2px;background:var(--red-bg);color:var(--red);font-size:11px;font-style:normal;font-weight:700;line-height:1.5;vertical-align:1px;white-space:nowrap;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.new-line{margin:8px 0 0;padding:5px 10px;border:1px solid var(--line);background:#fff;font-size:13px;color:var(--fg-head)}
.new-line>b:first-child{margin-right:10px;color:var(--navy)}
.new-line .n{color:var(--red);font-variant-numeric:tabular-nums}
.new-line .nw{margin:0 2px}
.toolbar select{order:1;height:24px;min-height:24px;padding:0 6px;border-radius:3px;border-color:var(--field);font-size:12.5px;background:#fff}
.toolbar .q{order:1;flex:0 1 300px;min-width:180px;height:24px;padding:0 8px;border:1px solid var(--field);border-radius:3px;background:#fff;color:var(--fg);font:inherit;font-size:12.5px}
.toolbar .q::placeholder{color:#626d7e}
.toolbar .q:hover{border-color:#94a3ba}
.toolbar .q:focus{border-color:var(--accent);outline:0;box-shadow:0 0 0 2px rgba(47,90,168,.2)}
.toolbar>.sub{order:1}
.toolbar .count{order:3;font-size:12.5px;color:var(--navy);font-weight:700}
.chip.fold-all{order:4;margin-left:auto;font-size:12.5px;font-weight:400}
.totop{border-radius:3px;min-height:30px;padding:0 12px;font-size:12.5px;font-weight:400;border-color:var(--field);box-shadow:none}
.empty-note{margin:10px 0;padding:14px;border:1px dashed var(--line);background:var(--stripe);text-align:center;font-size:13px}

/* 종류별 묶음 — 옅은 머리 띠 + 흰 몸 */
section[data-sec],#t-gap,#t-terms,#t-directive,#t-self{margin-top:10px}
details.sec>summary{gap:8px;padding:5px 10px;background:var(--head);border:1px solid var(--line)}
details.sec>summary h2{font-size:14px;line-height:1.5;letter-spacing:0;margin:0;gap:8px;color:var(--navy)}
details.sec>summary h2 .sub{font-weight:400}
details.sec>summary::after{margin:0 4px 2px 0;width:7px;height:7px;border-width:1.5px}
details.sec[open]>summary::after{margin-bottom:-3px}
details.sec:not([open])>summary{opacity:1}
details.sec>summary:hover{background:#e9eef6}
.fix-how{margin:0;padding:6px 10px;max-width:none;border:1px solid var(--line);border-top:0;border-radius:0;background:var(--stripe);color:var(--fg-head);font-size:12.5px;line-height:1.6}
.fix-how b{display:inline;margin:0 6px 0 0;font-size:12.5px;color:var(--navy)}
.fix-how b[style]::before{content:"\\A";white-space:pre}
h3{font-size:13.5px}
h3.grp{gap:8px;margin:10px 0 0;padding:5px 10px;border:1px solid var(--line);border-bottom:0;background:#fff;color:var(--navy);font-size:13.5px}
h3.grp::before{content:"";flex:none;width:3px;height:12px;border-radius:1px;background:var(--accent)}
h3.grp .name{color:var(--navy)}
.section-lead{margin:0;padding:4px 10px 6px;max-width:none;border:1px solid var(--line);border-width:0 1px;font-size:12.5px}
details.sec>p.sub,details.sec>.ok-line{margin:0;padding:6px 10px;border:1px solid var(--line);border-top:0}
.ok-line{font-size:13px}

/* 표시 */
.tag{border-radius:2px;font-size:12px;padding:0 7px}
.check{gap:4px;border-radius:2px;font-size:12px;padding:0 7px 0 3px;vertical-align:0}
.check i,.callout b i{width:14px;height:14px;border-radius:2px;font-size:10.5px}
.callout{margin:8px 0 0;padding:8px 10px;border-radius:0;font-size:13px}
.callout b{font-size:12.5px;margin-bottom:2px}
.quote{margin:8px 0 0;padding:8px 10px;border-radius:0;background:var(--stripe);border-left:3px solid #a9bbdb;font-size:13.5px;line-height:1.75}

/* 목록 — 스크립트 없이·인쇄할 때는 카드가 한 단으로 이어진다 */
.glist{border:1px solid var(--line);background:#fff}
details.sec>.glist,.fix-how+.glist{border-top:0}
.ghead{display:none}
.card{margin:0;padding:10px 12px;border:0;border-bottom:1px solid var(--line-weak);border-radius:0;box-shadow:none;background:#fff}
.glist>.card:last-child{border-bottom:0}
.card.needs{border-color:var(--line-weak);border-left:3px solid var(--orange)}
.card.must{border-left:3px solid var(--red)}
.card header{gap:2px 8px}
.card header .name{font-size:14px;color:var(--navy)}
.card header .no{min-width:22px;height:20px;padding:0 5px;border-radius:2px;background:var(--head);color:var(--fg-head);font-size:12px}
.card header .dept{font-size:12.5px}
.state{margin:4px 0 2px;font-size:13.5px}
.card>p.sub{margin:4px 0 0}
.card>.fix-how{margin:8px 0 0;border:1px solid var(--line-weak);border-left:3px solid var(--accent);background:#fff;color:var(--fg);font-size:13px}
.card>.fix-how b{display:block;margin:0 0 2px}
.quote[data-label]::before{content:attr(data-label);display:block;margin:0 0 2px;color:var(--sub);font-size:12px}
/* 접힌 칸 · 줄글 묶음(용어·충돌, 조례 안 인용) */
details.fold{margin:8px 0 0}
details.fold>summary{gap:8px;padding:5px 10px;border-radius:0;background:var(--stripe);font-size:13px;font-weight:700;color:var(--navy)}
details.fold>summary:hover{background:var(--hover)}
details.fold>summary::after{width:7px;height:7px;border-width:1.5px}
.fold-title .sub{font-size:12.5px;margin-top:0}
details.fold>ul{margin:0;padding:8px 10px 8px 28px;border:1px solid var(--line);border-top:0}
details.fold>.glist{border-top:0}
.refrow{margin:0;padding:8px 10px;background:#fff;border:1px solid var(--line);border-top:0;border-radius:0;font-size:13px}
h3.grp+.refrow{border-top:1px solid var(--line-weak)}
.refrow .state{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 2px;font-size:13px}
.refrow .quote{margin-top:6px;font-size:13px}
/* 주민에게 의무·불이익을 주는 조항 — 세 단(빨강 ! / 노랑 ? / 회색 i). 색만으로 가르지 않고 이름을 함께 적는다 */
.rt-sum{display:flex;align-items:center;gap:12px;margin:0;padding:10px 12px;border:1px solid var(--line);border-top:0;background:#fff;font-size:13.5px;line-height:1.6}
.rt-sum.t1{border-left:4px solid var(--red);background:var(--red-bg)}
.rt-sum.t1 b{color:var(--red)}
.rt-big{flex:none;color:var(--red);font-size:14px;font-weight:700;white-space:nowrap}
.rt-big b{font-size:30px;line-height:1;font-variant-numeric:tabular-nums;margin-right:2px}
.rt-help{border:1px solid var(--line);border-top:0;background:var(--stripe);font-size:12.5px;line-height:1.65;color:var(--fg-head)}
.rt-help>summary{padding:5px 12px;cursor:pointer;color:var(--blue);font-weight:700}
.rt-help>p{margin:0;padding:0 12px 8px}
.rt-tier{margin:10px 0 0;border-left:4px solid var(--field)}
.rt-tier.t1{border-left-color:var(--red)}
.rt-tier.t2{border-left-color:#d9a514}
.rt-tier.t3{border-left-color:#b8c0cc}
.rt-head,.rt-tier>summary{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0;padding:7px 10px;border:1px solid var(--line);border-left:0;font-size:14px;color:var(--navy)}
.rt-tier.t1>.rt-head{background:var(--red-bg)}
.rt-tier.t2>summary{background:#fdf7e3}
.rt-tier.t3>summary{background:var(--head)}
.rt-tier>summary{cursor:pointer;list-style:none}
.rt-tier>summary::-webkit-details-marker{display:none}
.rt-tier>summary:hover{filter:brightness(.97)}
.rt-open{margin-left:auto;padding:1px 10px;border:1px solid var(--field);border-radius:3px;background:#fff;font-size:12.5px;font-weight:400;color:var(--navy)}
.rt-open::after{content:" ▾"}
.rt-tier[open]>summary .rt-open{display:none}
.rt-n{font-weight:700;font-variant-numeric:tabular-nums}
.rt-desc{margin:0;padding:6px 10px;border:1px solid var(--line);border-top:0;border-left:0;background:#fff;font-size:13px;color:var(--fg-head)}
.rt-tier h3.grp{margin-top:0;border-left:0}
.rt-tier .refrow{border-left:0}
.rt-badge{display:inline-flex;align-items:center;gap:5px;padding:0 8px 0 3px;border-radius:10px;font-size:12px;font-weight:700;line-height:1.7;white-space:nowrap;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rt-badge i{display:inline-block;width:15px;height:15px;border-radius:50%;color:#fff;font-size:11px;font-style:normal;font-weight:700;line-height:15px;text-align:center}
.rt-badge.t1{background:var(--red-bg);color:var(--red);border:1px solid #eccfcb}.rt-badge.t1 i{background:var(--red)}
.rt-badge.t2{background:#fdf7e3;color:#7a5600;border:1px solid #ead9a0}.rt-badge.t2 i{background:#b8860b}
.rt-badge.t3{background:var(--head);color:#5b6675;border:1px solid var(--line)}.rt-badge.t3 i{background:#8792a2}
.rt-why{margin:2px 0 0;font-size:13px;line-height:1.6;color:var(--fg)}
.rt-todo{margin:6px 0 0;padding:5px 10px;border-left:3px solid var(--red);background:var(--red-bg);font-size:12.5px;line-height:1.6}
.rt-todo b{margin-right:6px;color:var(--red)}
.rt-tier.t3 .refrow{color:#5b6675}
.rt-tier.t3 .refrow .quote{opacity:.8}
footer{margin-top:20px;padding-top:8px;border-top:1px solid var(--line-weak);font-size:12.5px}
a:focus-visible,button:focus-visible,select:focus-visible,summary:focus-visible,input:focus-visible,.card:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}

@media screen{
/* 표처럼 — 카드 한 장이 한 줄. 머리 줄과 같은 칸 너비(--cols)를 쓴다 */
.ck .glist{--cols:44px minmax(180px,2.2fr) minmax(76px,.8fr) 112px minmax(200px,3fr) 112px}
.ck .glist.nodept{--cols:44px minmax(180px,2.2fr) minmax(76px,.8fr) 112px minmax(200px,3fr)}
.ck .glist.gap{--cols:44px minmax(220px,2fr) 156px minmax(200px,3fr)}
.ck .glist:not(:has(.card:not([hidden]))){display:none}
.ck .ghead,.ck .glist>.card{display:grid;grid-template-columns:var(--cols);align-items:center}
.ck .ghead{background:var(--head);border-bottom:1px solid var(--line);font-size:12.5px;font-weight:700;color:var(--fg-head);text-align:center}
.ck .ghead span{padding:3px 6px;border-right:1px solid var(--line-weak);white-space:nowrap;overflow:hidden}
.ck .ghead span:last-child{border-right:0}
.ck .glist>.card{min-height:28px;padding:0;border-left:0;font-size:13px;cursor:pointer;scroll-margin:44px 0 8px}
.ck .glist>.card[hidden]{display:none!important}
.ck .glist>.card:hover{background:var(--hover)}
.ck .glist>.card.sel{background:var(--blue-bg);box-shadow:inset 3px 0 0 var(--accent);color:#10244a}
.ck .glist>.card>*{display:none}
.ck .glist>.card>header,.ck .glist>.card header .hd{display:contents}
.ck .glist>.card header .no,.ck .glist>.card header a,.ck .glist>.card header>b,.ck .glist>.card header>.dept,.ck .glist>.card>.state,.ck .glist.gap>.card>.quote{display:block;grid-row:1;min-width:0;margin:0;padding:3px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px;font-weight:400;line-height:1.6}
.ck .glist>.card header .no{grid-column:1;height:auto;background:none;border-radius:0;text-align:center;color:var(--sub);font-size:12.5px;font-variant-numeric:tabular-nums}
.ck .glist>.card header a{grid-column:2;color:inherit;pointer-events:none;text-decoration:none}
.ck .glist>.card header .name{font-size:13px;font-weight:400;color:inherit}
.ck .glist>.card header>b{grid-column:3;text-align:center}
.ck .glist>.card header>.sub{display:none}
.ck .glist>.card header>.check,.ck .glist>.card header>.tag,.ck .glist>.card[data-lv]:not(.needs)>header::after{grid-row:1;grid-column:4;justify-self:center;margin:0}
.ck .glist>.card header>.check{background:none;border:0;padding:0;color:var(--orange)}
/* 표시가 없는 줄의 판정 — 빨간 묶음은 “고칠 것”, 참고 묶음은 “참고” */
.ck .glist>.card[data-lv]:not(.needs)>header::after{content:"고칠 것";padding-left:13px;font-size:12px;font-weight:700;color:var(--red);white-space:nowrap;background:linear-gradient(currentColor,currentColor) 1px 50%/7px 7px no-repeat}
.ck .glist>.card[data-lv=low]:not(.needs)>header::after{content:"참고";color:var(--blue);font-weight:400}
.ck .glist>.card[data-lv=medium]:not(.needs)>header::after{content:"확인할 것";color:var(--orange)}
.ck .glist>.card>.state{grid-column:5}
.ck .glist>.card>.state a{color:inherit;pointer-events:none;text-decoration:none}
.ck .glist>.card>.state .sub{font-size:12.5px}
.ck .glist>.card header>.dept{grid-column:6;color:var(--sub);font-size:12.5px;text-align:center}
.ck .glist.nodept>.card header>.dept{display:none}
.ck .glist.gap>.card header>.check,.ck .glist.gap>.card header>.tag{grid-column:3}
.ck .glist.gap>.card>.quote{grid-column:4;background:none;border:0;color:var(--fg-head)}

/* 오른쪽 상세 패널 + 손잡이 */
.dp{position:fixed;z-index:8;top:0;right:0;bottom:0;width:42%;display:flex;flex-direction:column;background:#fff;border-left:1px solid var(--line)}
.dp-head{flex:none;display:flex;align-items:center;gap:6px;min-height:32px;padding:4px 6px 4px 12px;background:var(--head);border-bottom:1px solid var(--line);box-shadow:inset 0 2px 0 var(--accent);color:var(--navy);font-size:13px}
.dp-head h2{display:block;min-width:0;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;letter-spacing:0;color:var(--navy)}
.dp-head h2:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.dp-pos{flex:none;margin-left:auto;padding:0 4px;color:var(--sub);font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}
.dp-b{flex:none;appearance:none;width:28px;height:28px;padding:0;border:1px solid transparent;border-radius:3px;background:transparent;color:var(--sub);font:inherit;font-size:10px;line-height:1;cursor:pointer}
.dp-b:hover{background:#dfe6f1;color:var(--navy)}
.dp-b[aria-disabled=true]{opacity:.35;cursor:default;background:transparent}
.dp-x{font-size:16px}
.dp-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:10px 14px 16px}
.dp-blk{margin:0 0 10px}
.dp-lab{margin:0 0 2px;color:var(--sub);font-size:12px}
.dp-val{font-size:13.5px}
.dp-val .nm{font-size:15px;font-weight:700;color:var(--navy)}
.dp-val .state{margin:0;font-size:13.5px;font-weight:700}
.dp-val p{margin:0}.dp-val p+p{margin-top:4px}
.dp-val .sub{font-size:12.5px}
.dp-body .quote{margin:0;padding:10px 12px;font-size:14px;line-height:1.8}
.dp-body .quote[data-label]::before{content:none}
.dp-body mark{background:var(--mark);color:inherit;border-radius:2px;padding:1px 2px;box-shadow:inset 0 -2px 0 #e9b93a}
.dp-body .callout{margin:0 0 10px}
.dp-body .fix-how{margin:0 0 10px;padding:8px 10px;border:1px solid var(--line-weak);border-left:3px solid var(--accent);background:#fff;font-size:13px;color:var(--fg)}
.dp-body .fix-how b{display:block;margin:0 0 2px;font-size:12.5px}
.dp-body .fix-how b[style]::before{content:none}
.dp-btn{display:flex;flex-wrap:wrap;gap:6px;padding-top:10px;border-top:1px solid var(--line-weak)}
.dp-link{display:inline-flex;align-items:center;min-height:28px;padding:0 12px;border:1px solid var(--field);border-radius:3px;background:#fff;color:var(--fg);font-size:13px}
.dp-link:hover{border-color:var(--accent);background:var(--hover);color:var(--navy);text-decoration:none}
.dp-handle{position:fixed;z-index:9;top:50%;right:calc(42% + 4px);width:24px;height:52px;margin-top:-26px;padding:0;appearance:none;border:1px solid var(--line);border-radius:3px;background:#fff;color:var(--sub);font:inherit;font-size:9px;line-height:1;cursor:pointer}
.dp-handle:hover{border-color:var(--accent);background:var(--blue-bg);color:var(--accent)}
body.p-open main{width:58%;max-width:none;margin:0;padding-right:36px}
body.p-open .totop{right:calc(42% + 28px)}
/* 패널이 열리면 덜 중요한 칸(담당 부서)을 감춘다. ◀로 목록을 반으로 접으면 상태 칸도 감춘다 */
body.p-open .glist,body.p-open .glist.nodept{--cols:40px minmax(120px,2fr) minmax(64px,.8fr) 104px minmax(110px,2fr)}
body.p-open .glist>.card header>.dept,body.p-open .ghead span:nth-child(6){display:none}
body.p-open .glist.gap{--cols:40px minmax(150px,2fr) 150px minmax(110px,2fr)}
body.p-fold .dp{width:71%}
body.p-fold main{width:29%}
body.p-fold .dp-handle{right:calc(71% + 4px)}
body.p-fold .totop{display:none}
body.p-fold .glist,body.p-fold .glist.nodept{--cols:34px minmax(0,1fr) 100px}
body.p-fold .glist:not(.gap)>.card header .no,body.p-fold .glist:not(.gap)>.card header>.check,body.p-fold .glist:not(.gap)>.card header>.tag,body.p-fold .glist:not(.gap)>.card[data-lv]:not(.needs)>header::after{grid-row:1/3}
body.p-fold .glist:not(.gap)>.card header>.check,body.p-fold .glist:not(.gap)>.card header>.tag,body.p-fold .glist:not(.gap)>.card[data-lv]:not(.needs)>header::after{grid-column:3}
body.p-fold .glist>.card header a{white-space:normal;padding-bottom:0}
body.p-fold .glist.gap>.card header a{padding-bottom:3px}
body.p-fold .glist:not(.gap)>.card header>b{grid-column:2;grid-row:2;padding-top:0;text-align:left;color:var(--sub);font-size:12.5px}
body.p-fold .glist:not(.gap) .ghead span:nth-child(3){display:none}
body.p-fold .glist>.card>.state,body.p-fold .ghead span:nth-child(5){display:none}
body.p-fold .glist.gap{--cols:34px minmax(0,1fr) 140px}
body.p-fold .glist.gap>.card>.quote,body.p-fold .glist.gap .ghead span:nth-child(4){display:none}
body.p-fold .toolbar::before{display:none}
}
/* 좁은 화면 — 옆 패널 대신 아래에서 올라오는 상세 칸 */
@media screen and (max-width:899px){
.ck .glist,.ck .glist.nodept,body.p-open .glist,body.p-open .glist.nodept{--cols:34px minmax(0,1fr) 100px}
html.ck body .glist:not(.gap)>.card header .no,html.ck body .glist:not(.gap)>.card header>.check,html.ck body .glist:not(.gap)>.card header>.tag,html.ck body .glist:not(.gap)>.card[data-lv]:not(.needs)>header::after{grid-row:1/3}
html.ck body .glist:not(.gap)>.card header>.check,html.ck body .glist:not(.gap)>.card header>.tag,html.ck body .glist:not(.gap)>.card[data-lv]:not(.needs)>header::after{grid-column:3}
html.ck body .glist>.card header a{white-space:normal;padding-bottom:0}
html.ck body .glist.gap>.card header a{padding-bottom:3px}
html.ck body .glist:not(.gap)>.card header>b{grid-column:2;grid-row:2;padding-top:0;text-align:left;color:var(--sub);font-size:12.5px}
html.ck body .glist:not(.gap) .ghead span:nth-child(3){display:none}
.ck .glist.gap,body.p-open .glist.gap{--cols:34px minmax(0,1fr) 140px}
.ck .glist>.card>.state,.ck .glist>.card header>.dept,.ck .glist.gap>.card>.quote,.ck .ghead span:nth-child(n+5),.ck .glist.gap .ghead span:nth-child(4){display:none}
.ck .glist>.card{min-height:32px}
main{padding:10px 10px 56px}
body.p-open main,body.p-fold main{width:auto;padding-right:10px;padding-bottom:70vh}
.dp,body.p-fold .dp{top:auto;left:0;width:auto;height:66%;border-left:0;border-top:2px solid var(--accent)}
.dp-head{box-shadow:none}
.dp-handle{display:none!important}
.dp-b{width:32px;height:32px}
body.p-open .totop{display:none}
.toolbar::before{display:none}
.chip.fold-all{margin-left:0}
}
@media print{
.dp,.dp-handle,.ghead,.hints{display:none!important}
.memo[hidden]{display:block!important}
.memo{margin:6px 0 0;padding:0;border:0;background:none}
.counts+.filter-note+.tiles{margin-top:8px}
main{max-width:none;width:auto!important;padding:0!important}
.card,.refrow{break-inside:avoid}
.tile b{font-size:17px}
}
/* 자가진단 목록: 등급 칸에는 등급 하나만(건강검진 보고서와 같은 점+글자), 점검 항목은 ‘무엇이 문제인지’ 칸 윗줄에 작게. 건강검진용 등급 글(::after)은 붙이지 않는다 */
.ck .glist>.card header>.tag.lvm{padding:0 0 0 13px;background:linear-gradient(currentColor,currentColor) 1px 50%/7px 7px no-repeat;font-size:12px}
.ck .glist>.card header>.tag.lvm.chk{color:var(--orange)}
.ck .glist>.card header>.tag.lvm.ref{color:var(--sub);font-weight:400}
.ck .glist.sc>.card>.state .sc-no{display:block;font-size:12px;font-weight:700;color:var(--blue);margin-bottom:1px}
.ck .glist.sc>.card[data-lv]>header::after{content:none;display:none}
`;

/**
 * 줄을 누르면 오른쪽 패널에 그 카드 내용을 펼친다. 카드 안의 내용을 그대로 옮겨 보여 주므로(복제) 판정·문구는 건드리지 않는다.
 * 틀 안(iframe sandbox, 부모 접근·저장소 없음)에서도, 따로 열어도 똑같이 돈다.
 */
export const CHECKUP_JS = `${HINT_JS}
(() => {
  if (!document.documentElement.classList.contains('ck')) return;
  const rows = [...document.querySelectorAll('.glist > .card')];
  if (!rows.length) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const dp = el('aside', 'dp'); dp.id = 'dp'; dp.hidden = true; dp.setAttribute('role', 'region'); dp.setAttribute('aria-labelledby', 'dp-title');
  dp.innerHTML = '<div class="dp-head"><h2 id="dp-title" tabindex="-1">상세 내용</h2><span class="dp-pos" id="dp-pos" aria-live="polite"></span>'
    + '<button type="button" class="dp-b" id="dp-prev" title="이전 항목 (↑)" aria-label="이전 항목">▲</button>'
    + '<button type="button" class="dp-b" id="dp-next" title="다음 항목 (↓)" aria-label="다음 항목">▼</button>'
    + '<button type="button" class="dp-b dp-x" id="dp-x" title="닫기 (Esc)" aria-label="상세 내용 닫기">×</button></div><div class="dp-body" id="dp-body"></div>';
  const handle = el('button', 'dp-handle', '◀'); handle.type = 'button'; handle.hidden = true;
  document.body.append(handle, dp);
  const $ = (id) => document.getElementById(id);
  const body = $('dp-body');
  const setHandle = () => { const f = document.body.classList.contains('p-fold'); handle.textContent = f ? '▶' : '◀'; handle.title = f ? '목록 펴기' : '목록 반으로 접기'; handle.setAttribute('aria-label', handle.title); handle.setAttribute('aria-pressed', String(f)); };
  setHandle();
  for (const c of rows) {
    c.tabIndex = -1; c.setAttribute('role', 'button'); c.setAttribute('aria-expanded', 'false'); c.setAttribute('aria-controls', 'dp');
    for (const a of c.querySelectorAll('a[href]')) { a.dataset.href = a.getAttribute('href'); a.removeAttribute('href'); }
    for (const t of c.querySelectorAll('header .name, header > b, header > .dept, :scope > .state, :scope > .quote')) t.title = t.textContent.trim();
  }
  // 처음에는 고칠 곳·확인할 곳 묶음을 펼쳐 목록이 바로 보이게 (위임 공백·참고 묶음은 접힌 채)
  if (!location.hash.startsWith('#t-')) for (const d of document.querySelectorAll('section[data-sec] > details.sec')) d.open = true;

  const rowLinks = [...document.querySelectorAll('.glist > .card a[data-href]')];
  addEventListener('beforeprint', () => { for (const a of rowLinks) a.setAttribute('href', a.dataset.href); });
  addEventListener('afterprint', () => { for (const a of rowLinks) a.removeAttribute('href'); });
  let cur = null;
  // 보이는 줄 — 거르기로 감춘 것, 접힌 묶음 안의 것은 뺀다 (접힌 details 안은 offsetParent 로는 알 수 없다)
  const shown = (c) => !c.closest('[hidden]') && !c.closest('details:not([open])');
  const blk = (label, ...nodes) => { const d = el('div', 'dp-blk'); if (label) d.append(el('div', 'dp-lab', label)); const v = el('div', 'dp-val'); v.append(...nodes.filter(Boolean)); d.append(v); return d; };
  const copy = (n) => { const c = n.cloneNode(true); c.removeAttribute('title'); c.removeAttribute('style'); for (const a of c.querySelectorAll('a[data-href]')) { a.setAttribute('href', a.dataset.href); delete a.dataset.href; } return c; };
  // 조문 문장에서 인용한 법령 이름을 노랗게
  const hilite = (node, word) => {
    if (!word) return;
    const tw = document.createTreeWalker(node, NodeFilter.SHOW_TEXT); const hits = [];
    while (tw.nextNode()) if (tw.currentNode.nodeValue.includes(word)) hits.push(tw.currentNode);
    for (const t of hits) { const parts = t.nodeValue.split(word); const f = document.createDocumentFragment(); parts.forEach((p, i) => { if (i) f.append(el('mark', '', word)); if (p) f.append(p); }); t.replaceWith(f); }
  };
  const link = (a, text) => { const href = a && (a.dataset.href || a.getAttribute('href')); if (!href) return null; const b = el('a', 'dp-link', text + ' ↗'); b.setAttribute('href', href); b.setAttribute('aria-label', text + ' (새 창)'); b.target = '_blank'; b.rel = 'noopener'; return b; };
  const fill = (card) => {
    const list = card.closest('.glist'), gap = list.classList.contains('gap');
    const hd = card.querySelector(':scope > header');
    const nameA = hd.querySelector('a'), name = hd.querySelector('.name')?.textContent ?? '';
    const art = hd.querySelector(':scope > b')?.textContent ?? '', ttl = hd.querySelector(':scope > .sub')?.textContent ?? '', dept = hd.querySelector(':scope > .dept')?.textContent ?? '';
    const badge = hd.querySelector(':scope > .check, :scope > .tag');
    const state = card.querySelector(':scope > .state'), quotes = [...card.querySelectorAll(':scope > .quote')];
    const L = list.dataset;
    const peers = [...list.querySelectorAll(':scope > .card')].filter(shown);
    $('dp-title').textContent = list.dataset.title || '상세 내용';
    $('dp-pos').textContent = (peers.indexOf(card) + 1) + ' / ' + peers.length;
    const out = [];
    const nm = el('p'); if ('new' in card.dataset) nm.append(el('em', 'nw', '새로')); nm.append(el('span', 'nm', name)); if (art) nm.append(' ', el('b', '', art)); if (ttl) nm.append(' ', el('span', 'sub', ttl));
    out.push(blk(gap ? '법령 · 조항' : L.lName || '자치법규 · 조', nm, dept ? el('p', 'sub', '담당 부서: ' + dept) : null));
    const tag = el('span', 'tag ' + (L.tone || ''), L.tag || ''); const kind = el('p'); if (L.tag) kind.append(tag, ' ', L.title || '');
    if (badge && !(badge.classList.contains('tag') && badge.textContent === tag.textContent)) kind.append(' ', copy(badge));
    if (kind.childNodes.length) out.push(blk(gap ? '구분' : L.lKind || '문제 종류 · 판정', kind));
    if (state) out.push(blk(L.lState || '지금 상태', copy(state), ...[...card.querySelectorAll(':scope > p.sub')].map(copy)));
    for (const quote of quotes) { const q = copy(quote); hilite(q, (state?.textContent.match(/^\\s*「([^」]+)」/) ?? [])[1]); out.push(blk(quote.dataset.label || (gap ? '법령 문장' : '조례 문장'), q)); }
    if (!state) for (const p of card.querySelectorAll(':scope > p.sub')) out.push(blk('', copy(p)));
    for (const c of card.querySelectorAll(':scope > .callout, :scope > .fix-how')) out.push(copy(c));
    // 그 묶음의 “이렇게 고치세요”
    const how = card.closest('details.sec')?.querySelector(':scope > .fix-how'); if (how) out.push(copy(how));
    const btn = el('div', 'dp-btn'); btn.append(...[link(nameA, gap ? '법령 원문' : '자치법규 원문'), gap ? null : link(state?.querySelector('a'), '법령 원문')].filter(Boolean));
    if (btn.children.length) out.push(btn);
    body.replaceChildren(...out); body.scrollTop = 0;
    const i = rowsShown().indexOf(card); $('dp-prev').setAttribute('aria-disabled', String(i <= 0)); $('dp-next').setAttribute('aria-disabled', String(i < 0 || i >= rowsShown().length - 1));
  };
  const rowsShown = () => rows.filter(shown);
  // 목록마다 Tab 이 닿는 줄은 하나 — 마지막으로 초점이 간 줄(없거나 감춰졌으면 보이는 첫 줄)
  const rove = (card) => { for (const c of card.closest('.glist').querySelectorAll(':scope > .card')) c.tabIndex = c === card ? 0 : -1; };
  const fixRove = () => { for (const l of document.querySelectorAll('.glist')) { const cs = [...l.querySelectorAll(':scope > .card')]; const on = cs.find((c) => c.tabIndex === 0 && !c.hidden) ?? cs.find((c) => !c.hidden); for (const c of cs) c.tabIndex = c === on ? 0 : -1; } };
  fixRove();
  document.addEventListener('focusin', (e) => { const c = e.target.closest?.('.glist > .card'); if (c && e.target === c) rove(c); });
  const show = (card, into) => {
    if (cur) { cur.classList.remove('sel'); cur.setAttribute('aria-expanded', 'false'); }
    cur = card; card.classList.add('sel'); card.setAttribute('aria-expanded', 'true');
    dp.hidden = false; handle.hidden = false; document.body.classList.add('p-open');
    fill(card); rove(card); card.scrollIntoView({ block: 'nearest' });
    if (into) $('dp-title').focus({ preventScroll: true }); // 패널 안으로 초점 — Tab 으로 ▲▼×와 원문 단추에 닿는다
  };
  const close = (focus) => {
    if (!cur) return; const c = cur; cur = null;
    c.classList.remove('sel'); c.setAttribute('aria-expanded', 'false');
    dp.hidden = true; handle.hidden = true; document.body.classList.remove('p-open', 'p-fold'); setHandle();
    if (shown(c)) { if (focus) c.focus({ preventScroll: true }); c.scrollIntoView({ block: 'nearest' }); }
  };
  const step = (from, d) => { const v = rowsShown(); const i = v.indexOf(from); return i < 0 ? null : v[i + d] ?? null; };
  document.addEventListener('click', (e) => {
    if (dp.contains(e.target) || handle.contains(e.target)) return;
    const card = e.target.closest?.('.glist > .card'); if (!card) return;
    if (String(getSelection?.() ?? '')) return; // 글자를 끌어 고르는 중이면 그대로 둔다
    e.preventDefault(); if (card === cur) close(false); else show(card, true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && cur) { e.preventDefault(); close(true); return; }
    const card = e.target.closest?.('.glist > .card'); if (!card || e.target !== card) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(card, true); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') { const v = rowsShown(); const n = e.key === 'Home' ? v[0] : e.key === 'End' ? v[v.length - 1] : step(card, e.key === 'ArrowDown' ? 1 : -1); if (n) { e.preventDefault(); n.focus(); if (cur) show(n); } }
  });
  $('dp-x').addEventListener('click', () => close(true));
  $('dp-prev').addEventListener('click', () => { const n = cur && step(cur, -1); if (n) show(n); });
  $('dp-next').addEventListener('click', () => { const n = cur && step(cur, 1); if (n) show(n); });
  handle.addEventListener('click', () => { document.body.classList.toggle('p-fold'); setHandle(); cur?.scrollIntoView({ block: 'nearest' }); });
  // 거르거나 묶음을 접어 고른 줄이 안 보이게 되면 패널을 닫는다
  const recheck = () => setTimeout(() => { fixRove(); if (!cur) return; if (shown(cur)) fill(cur); else close(false); });
  document.addEventListener('change', recheck);
  for (const d of document.querySelectorAll('details')) d.addEventListener('toggle', recheck);
  // 알림판 ‘바뀐 것’의 줄을 누르면(#new=이름표) 그 줄이 든 묶음을 펼치고 그 줄을 고른 채로 연다
  const pick = () => {
    const m = location.hash.match(/^#new=([a-z0-9]+)$/); if (!m) return;
    const c = rows.find((r) => (r.dataset.ids ?? '').split(' ').includes(m[1])); if (!c || c.hidden) return;
    for (let d = c.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
    show(c, false); c.scrollIntoView({ block: 'center' });
  };
  pick(); addEventListener('hashchange', pick);
})();`;
