// 홈 · 결과물: 우리 보고서가 어떻게 생겼는지 샘플 보고서 다섯 쪽으로 보여 주는 섹션
// - 위: 라벨·제목·설명
// - 가운데: 쪽 탭(01~05) + 샘플 보고서 한 쪽(뒤에 종이 두 장)
//   ① 앱 화면·코드(F-001 상세 설명) ② 항목별 점검 결과 ③ 점검 결과 요약 ④ 발견 사항 F-001 ⑤ 조치 사항
//   실제 보고서를 그대로 찍은 이미지예요. 공문서 글꼴은 웹 글꼴로 올릴 수 없어(라이선스) 글자로 그리지 않아요.
//   보고서가 바뀌면 node tools/report/site-images.mjs 로 다시 만들어요
//   쪽마다 문서 아래에 검은 설명 상자를 얹음: 이렇게 확인해요 / 점검 방법 / 판정 기준 / 발견 사항은 이렇게 적어 드려요 / 할 일만 따로 모아 드려요
//   오른쪽 메모는 쪽마다 바뀌고, PC 는 문서 오른쪽 끝에서 메모까지 곧은 선(measure → render)
// - PC(폭 861·높이 640 이상): 섹션이 화면에 고정(제목·메모·아래 띠는 다른 섹션과 같은 크기), 스크롤 450px 마다 한 쪽.
//   문서는 한 쪽 전체가 한눈에 보이게 줄임(fit). 오른쪽 칸(제목·설명 + 메모 + 버튼)은 한 묶음으로 문서 칸 세로 가운데, 다섯 쪽 모두 같은 자리
//   좁은 화면: 고정 없이 탭을 눌러 넘김, 메모는 문서 아래 목록
// - 버튼: 신청 + 샘플 전체 보기(크게 보기, 모든 쪽 이미지), 메모 아래
// 내용은 tools/report/sample.json 기준.
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.

import { reducedMotion } from '../lib/util';
import { quietScroll } from '../lib/header';


type Note = [target: string, title: string, text: string, line?: boolean];
const TABS = ['앱 화면·코드', '항목별 점검 결과', '점검 결과 요약', '발견 사항', '조치 사항'];

/* ── 샘플 보고서 다섯 쪽 ── */
const ALTS = [
  '샘플 보고서 발견 사항 F-001 상세 설명: 이름과 휴대폰 번호를 입력하는 수강 신청 화면과, 비로그인 사용자의 열람을 허용한 코드에 빨간 상자로 표시',
  '샘플 보고서 항목별 점검 결과: 15개 항목 중 양호 7개, 취약 4개, 참고 3개, 확인 필요 1개',
  '샘플 보고서 점검 결과 요약: 종합 판정 공개 보류, 긴급 1건, 높음 2건, 보통 1건, 참고 1건과 우선 조치 대상 3건',
  '샘플 보고서 발견 사항 F-001: 비로그인 사용자의 수강 신청자 명단 전체 열람 가능, 위험도 긴급, 조치 난이도 간단',
  '샘플 보고서 조치 사항: 의뢰인 조치 사항, 후속 지원 안내, 작성 및 검토, 용어 정의',
];
/** 형광펜 자리 [왼쪽, 위, 폭, 높이] %. site-images.mjs 가 재서 알려 줘요 */
const MARKS: [number, number, number, number][][] = [
  [[42.7, 16.29, 28.78, 1.57], [64.81, 62.48, 24.45, 1.57]],
  [[17.29, 35.97, 29.56, 1.45], [17.29, 41.57, 28.05, 1.45], [17.29, 72.94, 18.94, 1.45], [17.29, 76.3, 26.54, 1.45]],
  [[54.32, 52.47, 27.14, 1.57], [16.88, 82.33, 38.71, 2.05]],
  [[65.92, 46.75, 23.35, 1.57], [28.28, 62.4, 13.64, 1.57]],
  [[49.39, 18.31, 35.38, 1.93], [28.98, 25.26, 44.03, 1.93]],
];
const PAGES_HTML = ALTS.map((alt, i) => `<img src="/report-s${i + 1}.webp" alt="${alt}" width="794" height="830" loading="lazy">${MARKS[i].map(([x, y, w, h]) => `<i class="rp-hl" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></i>`).join('')}`);

/* ── 쪽마다 오른쪽 메모 아래에 붙는 검은 설명 상자 ── */
const darkBox = (id: string, title: string, body: string, extra = ''): string =>
  `<div class="rp-ai" id="${id}"><div class="rp-aih"><span>${title}</span>${extra}</div>${body}</div>`;
const BOXES = [
  darkBox('rpS4', '이렇게 확인해요', `<ol class="rp-how">
<li><span>문제가 생기는 <u class="rp-u">화면을 찾아요</u>.</span></li>
<li><span>코드에서 <u class="rp-u">원인이 되는 줄을 짚어요</u>.</span></li>
<li><span>직접 요청을 보내 <u class="rp-u">실제로 뚫리는지 확인해요</u>.</span></li></ol>`),
  darkBox('rpB4', '점검 방법', `<ol class="rp-how">
<li><span>받은 코드와 설정을 <u class="rp-u">자동 점검으로 먼저 살펴요</u>.</span></li>
<li><span><u class="rp-u">담당 개발자가 고정 점검 항목을 하나씩</u> 직접 확인해요.</span></li>
<li><span><u class="rp-u">실제로 문제가 되는 것만 골라</u> 보고서로 정리해요.</span></li></ol>`),
  darkBox('rpA4', '판정 기준', `<ul class="rp-def">
<li><i class="g"></i><b>공개 가능</b>지금 상태로 공개해도 괜찮아요.</li>
<li><i class="y"></i><b>조건부 공개</b>표시한 몇 가지를 고치면 공개할 수 있어요.</li>
<li><i class="r"></i><b>공개 보류</b>고치기 전에는 공개하지 않는 게 좋아요.</li></ul>`),
  darkBox('rpC4', '발견 사항은 이렇게 적어 드려요', `<p class="rp-intro">찾은 문제마다 표로 따로 정리해, 무엇이 문제이고 어디를 고치면 되는지 적어 드려요.</p>
<ul class="rp-res"><li>위험도와 조치 난이도를 맨 위에</li><li>발견한 위치와 기술 근거까지 함께</li><li>고칠 범위를 미리 알 수 있게</li></ul>`),
  darkBox('rpD4', '할 일만 따로 모아 드려요', `<p class="rp-intro">직접 해야 할 일부터 수정을 맡기는 방법까지, 한 쪽에 정리해서 알려 드려요.</p>
<ul class="rp-opt"><li><b>해야 할 일</b>피해를 막는 임시 조치와 고치는 순서</li><li><b>수정을 맡길 때</b>견적 방법과 문의처</li><li><b>용어 정의</b>보고서에 나온 개발 용어의 뜻</li></ul>`),
];

// 문구 기준: 보고서에 뭐가 적혔는지보다, 돈 내고 받는 고객이 왜 믿어도 되는지를 말해요 (사이트·약관에 있는 약속만)
const NOTES: Note[][] = [
  [['rpS1', '실무 개발자가 직접 확인해요', '자동 점검 결과만 옮기지 않고, 화면과 코드를 하나씩 열어 봐요.'],
   ['rpS2', '문제마다 근거를 보여 드려요', '이 샘플은 로그인 없이 명단을 볼 수 있게 한 코드 9번 줄을 찾았어요.'],
   ['rpS3', '운영 중인 서비스는 건드리지 않아요', '받은 코드로 따로 만든 환경에서 재현해요.']],
  [['rpB1', '누구에게나 같은 기준으로 봐요', '정해진 15개 항목을 하나씩 확인하고 결과를 모두 적어요.'],
   ['rpB2', '문제없는 항목도 알려 드려요', '무엇을 확인했고 어디가 괜찮은지 한눈에 볼 수 있어요.'],
   ['rpB3', '모르는 건 모른다고 적어요', '받은 자료로 판단하기 어려우면 ‘확인 필요’로 남겨요.']],
  [['rpA1', '출시해도 되는지부터 답해요', '공개 가능, 조건부 공개, 공개 보류 중 하나로 분명하게 적어요.'],
   ['rpA2', '왜 그런 판정인지 알 수 있어요', '판정한 이유와 위험도별 문제 개수를 같이 적어요.'],
   ['rpA3', '급한 것부터 추려 드려요', '다 고칠 시간이 없을 때 먼저 볼 문제를 따로 모아요.']],
  [['rpC1', '어떤 피해가 생기는지 알려 드려요', '누가 무엇을 가져갈 수 있는지 실제 상황으로 설명해요.'],
   ['rpC2', '다른 개발자에게 보여 줘도 통해요', '문제가 있는 파일과 설정값까지 근거로 적어요.'],
   ['rpC3', '고치기 쉬운지도 적어요', '조치 난이도를 보고 직접 고칠지 맡길지 정할 수 있어요.']],
  [['rpD1', '당장 할 일부터 알려 드려요', '고치기 전까지 피해를 막는 임시 조치를 먼저 적어요.'],
   ['rpD2', '두 번 확인하고 보내요', '담당 개발자가 작성하고, 책임 개발자가 검토해요.'],
   ['rpD3', '받은 뒤에도 물어볼 수 있어요', '궁금한 점은 마이페이지에서 바로 질문하세요.']],
];

/** 돋보기 (PC 에서 문서에 마우스를 올리면 뜨는 「눌러서 크게 보기」 알약) */
const LENS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/></svg>';

export const reportHtml = (): string => `<section class="band" id="report">

<div class="rp-scroll" id="rpScroll"><div class="rp-pin">
<div class="wrap rp-body" id="rpBody">
<svg class="rp-lines" id="rpLines" aria-hidden="true"></svg>
<div class="head rp-h"><span class="lab">진단 보고서</span>
<h2 class="t">출시 판단에 필요한 A to Z<br><span class="t2">처음부터 끝까지 담았습니다</span></h2>
<p class="lead">무엇이 문제인지, 실제로 어떤 피해가 생길 수 있는지, <br class="pc-only">어디부터 고쳐야 하는지 순서대로 정리합니다.</p>
</div>
<div class="rp-win"><div class="rp-x">
<div class="rp-tabs rp-tabm" role="tablist">${TABS.map((t, i) => `<button type="button" role="tab" data-rp="${i}"${i ? '' : ' aria-selected="true"'}><span>0${i + 1}</span><em>${t}</em></button>`).join('')}</div>
<div class="rp-stage">${PAGES_HTML.map((h, i) => `<div class="rp-pg${i ? '' : ' on'}" data-pg="${i}"><div class="rp-paper"><article class="rp-doc" aria-label="샘플 보고서 ${TABS[i]}">\n${h}\n</article><button type="button" class="rp-zoom" aria-label="샘플 보고서 ${TABS[i]} 크게 보기"><span>${LENS}눌러서 크게 보기</span></button></div></div>`).join('\n')}</div>
</div></div>
<div class="rp-side">${NOTES.map((ns, i) => `<ol class="rp-notes${i ? '' : ' on'}" data-pg="${i}">${ns.map(([f, b, s, line]) => `<li data-for="${f}"${line === false ? ' class="nl"' : ''}><b>${b}</b><span>${s}</span></li>`).join('')}</ol>`).join('')}<div class="rp-bxs">${BOXES.map((b, i) => `<div class="rp-bx${i ? '' : ' on'}" data-pg="${i}">${b}</div>`).join('')}</div><div class="rp-acts"><button class="btn" data-buy data-pixel="form2">내 프로젝트도 보고서로 받기</button><button type="button" class="rp-more" id="rpMore">샘플 보고서 전체 보기</button></div></div>
</div>
<div class="rp-idx" role="group" aria-label="샘플 보고서 쪽">${TABS.map((t, i) => `<button type="button" data-rp="${i}" aria-label="${t}" aria-selected="${!i}"></button>`).join('')}</div>
</div></div>
</section>`;

const PAGES = 12;
/** 섹션을 화면에 고정하고 스크롤로 쪽을 넘기는 조건 (styles.css 와 같게) */
const PIN = '(min-width: 861px) and (min-height: 640px)';
let cur = 0;

/* ── PC 배치 ──────────────────────────────────────────────────────────────
   위치는 measure() 가 한 번만 재서 geo 에 담고(화면 크기·글꼴이 바뀔 때만),
   쪽을 넘길 때는 render() 가 geo 값만 씀 → 스크롤·쪽 전환 중에 다시 재지 않아 값이 틀어지지 않음.
   좌표는 모두 #rpBody 기준(px). 쪽이 미끄러지는 중이어도 움직임을 뺀 최종 자리로 잼. */
type Box = { top: number; bottom: number; left: number; right: number };
type Geo = {
  pages: { paper: Box; dark: Box | null }[]; // 쪽마다 흰 문서·검은 상자 자리
  headShift: number;  // 오른쪽 메모 묶음을 내리는 양
  sideTop: number;    // 메모 칸 윗선
  sideLeft: number;   // 메모 칸 왼쪽(선이 끝나는 곳)
  notes: number[][];  // 쪽마다 메모 top(메모 칸 기준)
  boxTop: number;     // 검은 상자 top(메모 칸 기준)
  actsTop: number;    // 버튼 묶음 top(메모 칸 기준). 낮은 화면이면 제목 오른쪽(음수)
};
let geo: Geo | null = null;

const NOTE_GAP = 20, NOTE_GAP_MIN = 8; // 메모 사이
const BOX_GAP = 20;                     // 마지막 메모 ~ 검은 상자
const ACTS_LIFT = 40;                   // 버튼 묶음을 문서 아랫변보다 이만큼 위로
const ACTS_GAP = 28;                    // 마지막 메모 ~ 버튼 위 구분선
const LINE_Y = 24;
const SIDE_MIN = 380;                     // 문서 옆 메모 칸 최소 폭                      // 메모 윗선 ~ 선 높이

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T | null => root.querySelector<T>(sel);
const rel = (r: DOMRect, o: DOMRect, dy = 0): Box => ({ top: r.top - o.top - dy, bottom: r.bottom - o.top - dy, left: r.left - o.left, right: r.right - o.left });
/** 쪽이 미끄러지는 중이면 그 거리(화면 px) */
function slideY(pg: HTMLElement): number {
  const t = getComputedStyle(pg).transform;
  return t === 'none' ? 0 : new DOMMatrix(t).m42 * (parseFloat(pg.style.zoom) || 1);
}

/** 문서 크기(쪽마다 zoom) → 자리 재기 → 그리기. 화면 크기·글꼴이 바뀔 때만 */
function fit(): void {
  const body = $('#rpBody'), win = body && $('.rp-win', body);
  if (!body || !win) return;
  const pgs = [...body.querySelectorAll<HTMLElement>('.rp-pg')];
  pgs.forEach(p => { p.style.zoom = ''; p.style.removeProperty('--z'); });
  if (matchMedia(PIN).matches) {
    // 쪽 전체가 문서 칸 높이에 들어가게, 오른쪽 메모 칸 폭(SIDE_MIN)은 남기고
    const cs = getComputedStyle(body);
    const room = body.clientWidth - parseFloat(cs.paddingLeft) * 2 - (parseFloat(cs.columnGap) || 0) - SIDE_MIN;
    const H = win.clientHeight;
    pgs.forEach(p => {
      const z = String(Math.min(1, H / (p.offsetHeight + 8), room / p.offsetWidth));
      p.style.zoom = z;
      p.style.setProperty('--z', z); // 크게 보기 알약은 문서를 줄여도 원래 크기로 (styles.css .rp-zoom)
    });
  }
  measure();
  render();
}

function measure(): void {
  const body = $('#rpBody'), head = body && $('.rp-h', body), side = body && $('.rp-side', body);
  const win = body && $('.rp-win', body), acts = body && $('.rp-acts', body), pin = body?.closest<HTMLElement>('.rp-pin');
  geo = null;
  if (!body || !head || !side || !win || !acts || !pin) return;
  const onSide = matchMedia('(min-width: 861px)').matches;
  body.classList.toggle('rp-on-side', onSide);
  head.style.transform = '';
  body.classList.remove('rp-acts-up');
  if (!onSide) return;

  const B = body.getBoundingClientRect();
  body.classList.add('rp-measure'); // 마우스를 올려 커진 문서도 원래 크기로 잼
  const pages = [...body.querySelectorAll<HTMLElement>('.rp-pg')].map(pg => {
    const dy = slideY(pg), dark = $('.rp-ai', pg);
    return { paper: rel($('.rp-paper', pg)!.getBoundingClientRect(), B, dy), dark: dark ? rel(dark.getBoundingClientRect(), B, dy) : null };
  });
  body.classList.remove('rp-measure');
  const sb = rel(side.getBoundingClientRect(), B), w = rel(win.getBoundingClientRect(), B);

  // 메모 높이: 안 보이는 쪽 목록도 잠깐 펼쳐서 잼(그리기 전에 되돌림)
  const lists = [...side.querySelectorAll<HTMLElement>('.rp-notes')];
  const heights = lists.map(l => {
    const shown = l.classList.contains('on');
    if (!shown) { l.style.display = 'block'; l.style.visibility = 'hidden'; }
    const hs = [...l.querySelectorAll<HTMLElement>('li')].map(li => li.offsetHeight);
    if (!shown) { l.style.display = ''; l.style.visibility = ''; }
    return hs;
  });
  const sum = (hs: number[]): number => hs.reduce((a, b) => a + b, 0);
  const boxH = Math.max(0, ...[...side.querySelectorAll<HTMLElement>('.rp-bx')].map(b => {
    const shown = b.classList.contains('on');
    if (!shown) { b.style.display = 'block'; b.style.visibility = 'hidden'; }
    const h = b.offsetHeight;
    if (!shown) { b.style.display = ''; b.style.visibility = ''; }
    return h;
  }));
  const bh = boxH ? boxH + BOX_GAP : 0;
  const total = (ah: number): { gap: number; notesH: number } => {
    const room = (B.height - sb.top) - ah - bh;
    const gap = Math.max(NOTE_GAP_MIN, Math.min(NOTE_GAP, ...heights.map(hs => (room - sum(hs)) / Math.max(1, hs.length - 1))));
    return { gap, notesH: Math.max(...heights.map(hs => sum(hs) + gap * (hs.length - 1))) };
  };
  let { gap, notesH } = total(acts.offsetHeight + ACTS_GAP);

  // 버튼 묶음(구분선 + 버튼 두 개)은 아랫변을 문서 아랫변에 맞춤(다섯 쪽 중 가장 아래 문서 기준)
  // 메모 + 검은 상자는 문서 윗변 ~ 버튼 묶음 사이 세로 가운데. 다섯 쪽 모두 같은 자리
  const docTop = Math.min(...pages.map(p => p.paper.top)), docBottom = Math.max(...pages.map(p => p.paper.bottom));
  let actsTop = Math.max(notesH + bh + ACTS_GAP, docBottom - sb.top - acts.offsetHeight - ACTS_LIFT);
  let end = actsTop - ACTS_GAP; // 메모 + 검은 상자가 쓸 수 있는 아래 끝
  // 낮은 화면(노트북): 버튼이 고정 화면 아래로 잘리면 제목 오른쪽 빈자리로 옮김(아랫변을 제목 아랫변에 맞춤)
  const h2 = $('h2', head), P = pin.getBoundingClientRect();
  if (h2 && matchMedia(PIN).matches && B.top + sb.top + actsTop + acts.offsetHeight > P.bottom - 4) {
    body.classList.add('rp-acts-up');
    ({ gap, notesH } = total(0));
    actsTop = rel(h2.getBoundingClientRect(), B).bottom - sb.top - acts.offsetHeight;
    end = docBottom - sb.top;
  }
  const block = notesH + bh;
  const headShift = Math.max(0, Math.min(end - block, (docTop - sb.top + end - block) / 2));
  const notes = heights.map(hs => { let y = headShift; return hs.map(h => { const t = y; y += h + gap; return t; }); });

  geo = {
    pages, headShift, notes, sideTop: sb.top, sideLeft: sb.left,
    boxTop: headShift + notesH + BOX_GAP,
    actsTop,
  };
}

/** 지금 쪽(cur)을 geo 값으로 그림: 제목·메모·버튼 자리, 문서 → 메모 선 */
function render(): void {
  const body = $('#rpBody'), svg = $('#rpLines');
  if (!body || !svg) return;
  svg.innerHTML = '';
  if (!geo) return;
  const g = geo, page = g.pages[cur];
  const acts = $('.rp-acts', body);
  if (acts) acts.style.top = `${g.actsTop}px`;
  const bxs = $('.rp-bxs', body);
  if (bxs) bxs.style.top = `${g.boxTop}px`;

  const lis = [...body.querySelectorAll<HTMLElement>('.rp-notes.on li')];
  let out = '';
  lis.forEach((li, k) => {
    const top = g.notes[cur]?.[k] ?? 0;
    li.style.top = `${top}px`;
    if (!page) return;
    // 선은 흰 문서 오른쪽 끝에서 시작, 그 높이에 검은 상자가 있으면 상자 오른쪽 끝에서
    const y = g.sideTop + top + LINE_Y, d = page.dark;
    const x1 = d && y > d.top + 1 && y < d.bottom - 1 ? Math.max(page.paper.right, d.right) : page.paper.right;
    out += `<path d="M${x1} ${y}H${g.sideLeft}"/><circle class="b" cx="${g.sideLeft}" cy="${y}" r="4"/>`;
  });
  svg.innerHTML = out;
}

function setPage(i: number): void {
  if (i === cur) return;
  cur = i;
  const body = $('#rpBody');
  if (!body) return;
  body.querySelectorAll<HTMLElement>('.rp-pg').forEach(p => { const n = Number(p.dataset.pg); p.classList.toggle('on', n === i); p.classList.toggle('past', n < i); });
  body.querySelectorAll<HTMLElement>('.rp-notes, .rp-bx').forEach(l => l.classList.toggle('on', Number(l.dataset.pg) === i));
  document.querySelectorAll<HTMLElement>('#report [data-rp]').forEach(b => b.setAttribute('aria-selected', String(Number(b.dataset.rp) === i)));
  render();
  draw(i);
}
/** 쪽이 보일 때마다 그 쪽 형광펜을 왼쪽부터 차례로 그음 */
function draw(i: number): void {
  const body = document.getElementById('rpBody');
  if (!body) return;
  body.querySelectorAll('.rp-draw').forEach(p => p.classList.remove('rp-draw'));
  const pg = body.querySelector<HTMLElement>(`.rp-pg[data-pg="${i}"]`);
  if (!pg) return;
  pg.querySelectorAll<HTMLElement>('.rp-hl').forEach((m, k) => m.style.setProperty('--d', `${0.15 + k * 0.3}s`));
  void pg.offsetWidth; // 지운 상태를 한 번 그린 뒤 다시 그음
  pg.classList.add('rp-draw');
}

/* 자동 넘김: 섹션에 머문 채 2초 동안 스크롤·누르기가 없으면 다음 쪽, 마지막 다음은 처음(진단 영역과 같은 방식)
   - PC 고정 구간 안: 다음 쪽 위치로 스크롤(섹션이 고정돼 화면은 그대로, 머리줄은 건드리지 않음)
   - 고정 전·후나 좁은 화면: 섹션이 화면 가운데에 걸쳐 있으면 스크롤은 그대로 두고 쪽만 바꿈
   - 다른 탭을 보는 동안·크게 보기를 연 동안은 넘기지 않음, 움직임 줄이기 설정이면 없음 */
const AUTO = 3000;
/** 자동 넘김 켜기·끄기 (2026.12.22 사용자 요청으로 잠시 끔 → 다시 켤 때 true) */
const AUTO_ON = true;
let autoT = 0;
function autoArm(): void {
  clearTimeout(autoT);
  if (AUTO_ON && !reducedMotion()) autoT = window.setTimeout(autoTick, AUTO);
}
function autoTick(): void {
  const sc = document.getElementById('rpScroll');
  if (!sc) return; // 홈이 아님
  if (document.hidden || lbOpen() || hovering(sc)) return autoArm();
  const r = sc.getBoundingClientRect(), next = (cur + 1) % TABS.length;
  // 모바일(860 이하): 문서 줄을 다음 쪽으로 밀어 줌 → 줄의 스크롤에서 쪽 표시·메모가 함께 바뀜(initMobile)
  const stage = !matchMedia('(min-width: 861px)').matches && sc.querySelector<HTMLElement>('.rp-stage');
  if (stage) {
    if (r.top < innerHeight / 2 && r.bottom > innerHeight / 2) {
      const c = stage.children as HTMLCollectionOf<HTMLElement>;
      stage.scrollTo({ left: c[next].offsetLeft - c[0].offsetLeft, behavior: 'smooth' });
    }
    return autoArm();
  }
  if (matchMedia(PIN).matches && r.top <= 1 && r.bottom >= innerHeight - 1) {
    const len = sc.offsetHeight - innerHeight;
    quietScroll();
    scrollTo({ top: r.top + scrollY + len * (next + 0.5) / TABS.length, behavior: 'instant' });
    return; // 스크롤 이벤트에서 쪽을 바꾸고 다시 2초
  }
  if (r.top < innerHeight / 2 && r.bottom > innerHeight / 2) setPage(next);
  autoArm();
}

/** PC: 문서·옆 설명·쪽 표시에 마우스를 올려 둔 동안은 자동으로 넘기지 않음 (제목·빈 곳은 제외: 섹션이 화면을 꽉 채워 늘 멈춰 버림) */
const HOLD = '.rp-win, .rp-side, .rp-idx';
const hovering = (sc: HTMLElement): boolean =>
  matchMedia('(min-width: 861px) and (hover: hover)').matches && [...sc.querySelectorAll(HOLD)].some(e => e.matches(':hover'));

/** 고정 구간에서 몇 번째 쪽인지 */
function pageAt(sc: HTMLElement): number {
  const r = sc.getBoundingClientRect(), len = r.height - innerHeight;
  return Math.max(0, Math.min(TABS.length - 1, Math.floor((-r.top / Math.max(1, len)) * TABS.length)));
}

export function initReport(): void {
  if (!keysOn) { keysOn = true; document.addEventListener('keydown', lbKeys); }
  cur = 0;
  const more = document.getElementById('rpMore');
  more?.addEventListener('click', () => openLb(1, more));
  const sc = document.getElementById('rpScroll'), body = document.getElementById('rpBody');
  if (!sc || !body) return;
  sc.classList.add('on');
  document.getElementById('report')?.classList.add('rp-anim');
  // 섹션이 화면에 들어올 때마다 지금 쪽 형광펜을 새로 그음
  new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) draw(cur);
    else body.querySelectorAll('.rp-draw').forEach(p => p.classList.remove('rp-draw'));
  }), { threshold: 0.25 }).observe(body);
  body.addEventListener('pointerdown', autoArm);
  // 마우스를 빼면 그때부터 다시 2초
  sc.querySelectorAll(HOLD).forEach(e => e.addEventListener('mouseleave', autoArm));
  // PC: 문서 어디를 눌러도 그 쪽 크게 보기 (모바일은 initMobile)
  body.querySelectorAll<HTMLElement>('.rp-zoom').forEach((b, i) => b.addEventListener('click', () => openLb(LB_PAGE[i] ?? 1, b)));
  const narrow = (): boolean => !matchMedia('(min-width: 861px)').matches;
  initMobile(body, narrow);
  document.querySelectorAll<HTMLElement>('#report [data-rp]').forEach(b => b.addEventListener('click', () => {
    const i = Number(b.dataset.rp);
    autoArm();
    if (!matchMedia(PIN).matches) { setPage(i); return; }
    const len = sc.offsetHeight - innerHeight;
    scrollTo({ top: sc.getBoundingClientRect().top + scrollY + len * (i + 0.5) / TABS.length, behavior: 'smooth' });
  }));
  let raf = 0;
  const on = (): void => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!sc.isConnected) { removeEventListener('scroll', on); return; }
      if (matchMedia(PIN).matches) setPage(pageAt(sc));
    });
    autoArm(); // 스크롤이 멈춘 뒤부터 2초
  };
  addEventListener('scroll', on, { passive: true });
  let lastW = 0, lastH = 0;
  const refit = (): void => { if (innerWidth === lastW && innerHeight === lastH) return; lastW = innerWidth; lastH = innerHeight; fit(); };
  addEventListener('resize', refit);
  document.fonts?.ready.then(fit);
  refit(); on(); autoArm();
}

/* ── 모바일(860 이하) ──
   쪽 전체를 줄여 카드에 통째로 보이고, 아래에 그 쪽 메모 3개.
   문서 줄을 옆으로 밀면 쪽이 바뀌고(쪽 표시·메모가 따라 바뀜), 쪽 번호를 누르면 그 쪽으로, 문서를 누르면 크게 보기 */
const LB_PAGE = [7, 6, 5, 7, 12]; // 탭 순서 → 크게 보기 쪽 번호(표지가 1쪽)
function initMobile(body: HTMLElement, narrow: () => boolean): void {
  const stage = $('.rp-stage', body);
  if (!stage) return;
  const step = (): number => { const c = stage.children as HTMLCollectionOf<HTMLElement>; return c.length > 1 ? c[1].offsetLeft - c[0].offsetLeft : 1; };
  let raf = 0;
  stage.addEventListener('touchstart', autoArm, { passive: true });
  stage.addEventListener('scroll', () => {
    if (raf || !narrow()) return;
    raf = requestAnimationFrame(() => { raf = 0; setPage(Math.max(0, Math.min(stage.children.length - 1, Math.round(stage.scrollLeft / step())))); });
  }, { passive: true });
  stage.addEventListener('click', e => {
    const pg = (e.target as Element).closest<HTMLElement>('.rp-pg');
    if (pg && narrow()) openLb(LB_PAGE[Number(pg.dataset.pg)] ?? 1, pg);
  });
  document.querySelectorAll<HTMLElement>('#report [data-rp]').forEach(b => b.addEventListener('click', e => {
    if (!narrow()) return;
    e.stopImmediatePropagation();
    stage.scrollTo({ left: step() * Number(b.dataset.rp), behavior: 'smooth' });
  }, { capture: true }));
}

/* ── 크게 보기 ── */
let lb: HTMLElement | null = null, back: HTMLElement | null = null, page = 1;
const lbOpen = (): boolean => !!lb?.isConnected;
const arrow = (d: string): string => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
function openLb(p: number, from: HTMLElement): void {
  back = from;
  lb = document.createElement('div');
  lb.className = 'rlb';
  lb.setAttribute('role', 'dialog');
  lb.setAttribute('aria-modal', 'true');
  lb.setAttribute('aria-label', '샘플 보고서 크게 보기');
  lb.innerHTML = `<div class="rlb-sc"><img alt=""><p class="rlb-num" aria-live="polite"></p></div>
<div class="rlb-bar"><button data-lb="close" aria-label="닫기">${arrow('M6 6l12 12M18 6L6 18')}</button></div>
<button class="rlb-prev" data-lb="prev" aria-label="이전 쪽">${arrow('M15 18l-6-6 6-6')}</button>
<button class="rlb-next" data-lb="next" aria-label="다음 쪽">${arrow('M9 18l6-6-6-6')}</button>`;
  lb.addEventListener('click', e => {
    const t = e.target as Element, a = t.closest<HTMLElement>('[data-lb]')?.dataset.lb;
    if (a === 'close' || t.classList.contains('rlb-sc')) closeLb();
    else if (a === 'prev') show(page - 1);
    else if (a === 'next') show(page + 1);
  });
  document.body.append(lb);
  document.body.style.overflow = 'hidden';
  show(p);
  lb.querySelector<HTMLElement>('[data-lb=close]')!.focus();
}

function show(p: number): void {
  if (!lb || p < 1 || p > PAGES) return;
  page = p;
  const img = lb.querySelector('img')!;
  img.style.opacity = '.3'; // 다음 쪽을 받는 동안 이전 쪽은 흐리게
  img.onload = () => { img.style.opacity = ''; };
  img.src = `/report-${p}-l.webp`;
  img.alt = `샘플 보고서 ${p}쪽`;
  lb.querySelector('.rlb-num')!.textContent = `< ${p} / ${PAGES} >`;
  lb.querySelector<HTMLButtonElement>('[data-lb=prev]')!.disabled = p === 1;
  lb.querySelector<HTMLButtonElement>('[data-lb=next]')!.disabled = p === PAGES;
  lb.querySelector('.rlb-sc')!.scrollTop = 0;
}

function closeLb(): void {
  lb?.remove();
  lb = null;
  document.body.style.overflow = '';
  back?.focus();
}

/** 크게 보기 키보드: Esc 닫기, ← → 넘기기 (홈을 처음 그릴 때 한 번 연결) */
let keysOn = false;
function lbKeys(e: KeyboardEvent): void {
  if (!lbOpen()) return;
  if (e.key === 'Escape') closeLb();
  else if (e.key === 'ArrowLeft') show(page - 1);
  else if (e.key === 'ArrowRight') show(page + 1);
  else if (e.key === 'Tab') { // 크게 보기 안에서만 초점이 돌게
    const bs = [...lb!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const i = bs.indexOf(document.activeElement as HTMLButtonElement);
    if (e.shiftKey ? i <= 0 : i === bs.length - 1) { e.preventDefault(); bs[e.shiftKey ? bs.length - 1 : 0].focus(); }
  }
}
