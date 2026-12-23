// 홈 · 결과물: 우리 보고서가 어떻게 생겼는지 샘플 보고서 네 쪽으로 보여 주는 섹션
// - 위: 라벨·제목·설명
// - 가운데: 쪽 탭(01~04) + 샘플 보고서 한 쪽(실제 보고서 디자인 tools/report/template.html 을 글자로, 뒤에 종이 두 장)
//   ① 한눈에 보는 결과 ② 항목별 결과 ③ 발견 사항 F-001 ④ 직접 해야 할 일
//   쪽마다 문서 아래에 검은 설명 상자를 얹음: 판정 기준 / 점검 방법 / 발견 사항은 이렇게 적어 드려요 / 할 일만 따로 모아 드려요
//   오른쪽 메모는 쪽마다 바뀌고, PC 는 문서 오른쪽 끝에서 메모까지 곧은 선(measure → render)
// - PC(폭 861·높이 640 이상): 섹션이 화면에 고정(제목·메모·아래 띠는 다른 섹션과 같은 크기), 스크롤 450px 마다 한 쪽.
//   문서는 한 쪽 전체가 한눈에 보이게 줄임(fit). 오른쪽 칸(제목·설명 + 메모 + 버튼)은 한 묶음으로 문서 칸 세로 가운데, 네 쪽 모두 같은 자리
//   좁은 화면: 고정 없이 탭을 눌러 넘김, 메모는 문서 아래 목록
// - 버튼: 신청 + 샘플 전체 보기(크게 보기 1~5쪽 이미지), 메모 아래
// 내용은 tools/report/sample.json 기준.
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.

import { lightFx, reducedMotion } from '../lib/util';
import { quietScroll } from '../lib/header';


type Note = [target: string, title: string, text: string, line?: boolean];
const TABS = ['한눈에 보는 결과', '항목별 결과', '발견 사항', '직접 해야 할 일'];

/* ── 쪽 머리·꼬리 ── */
const run = `<div class="rp-run"><img src="/nl-logo.webp" alt="NOVALINK" width="120" height="20" loading="lazy"><span>보안 점검 보고서 · <b>NL-SR-2026-1125-01</b></span></div>`;
const foot = (n: number): string => `<div class="rp-foot"><span>노바링크 기술진단팀 · 샘플 보고서</span><span>${n} / 5</span></div>`;
const sec = (n: number, t: string): string => `<h4 class="rp-sec"><i>0${n}</i><span>${t}</span></h4>`;
const sev = (s: string): string => `<span class="rp-sv ${({ 긴급: 'c', 높음: 'h', 보통: 'm', 참고: 'i' } as Record<string, string>)[s]}">${s}</span>`;

/* ── ① 한눈에 보는 결과 ── */
const page1 = `${run}
<p class="rp-svc">동네 원데이클래스 예약 서비스<small>Lovable · 2026년 11월 25일 점검</small></p>
${sec(1, '한눈에 보는 결과')}
<div class="rp-vd" id="rpA1"><div class="rp-vdh">종합 판정</div>
<div class="rp-vdb"><span class="rp-vdp">공개 보류</span><p>로그인하지 않은 사람도 수강 신청자의 이름과 연락처를 볼 수 있는 문제가 있습니다. 아래 "먼저 고칠 것"을 해결하기 전까지는 <mark class="rp-hl">공개하지 않는 것을 권합니다</mark>.</p></div>
<div class="rp-cnt" id="rpA2">${[['긴급', 1], ['높음', 2], ['보통', 1], ['참고', 1]].map(([s, n]) => `<div>${sev(String(s))}<b>${n}<small>건</small></b></div>`).join('')}</div></div>
<p class="rp-sub" id="rpA3">먼저 고칠 것 3가지</p>
<ol class="rp-first">
<li><i>1</i><span><mark class="rp-hl">로그인하지 않은 사람도 수강 신청자 명단 전체를 볼 수 있는 문제</mark></span>${sev('긴급')}</li>
<li><i>2</i><span>일반 회원도 관리자 화면에서 수업을 지울 수 있는 문제</span>${sev('높음')}</li>
<li><i>3</i><span>결제 금액을 브라우저에서 바꿔 적게 낼 수 있는 문제</span>${sev('높음')}</li>
</ol>
${foot(1)}`;

/* ── ② 항목별 결과 ── */
const CHECKS: [string, string, string?][] = [
  ['비밀키가 누구에게나 보이는가', '통과'],
  ['남의 회원 정보를 보거나, 로그인 없이 쓸 수 있는가', '문제 있음', 'F-001'],
  ['일반 회원이 관리자 기능을 쓸 수 있는가', '문제 있음', 'F-002'],
  ['업로드한 파일이 공개되어 있는가', '통과'],
  ['서비스 설정이 안전하게 되어 있는가', '통과'],
  ['오래되거나 위험한 부품을 쓰는가', '참고', 'F-005'],
  ['비밀번호와 민감한 정보를 안전하게 보관·전송하는가', '통과'],
  ['입력값을 검사하는가', '통과'],
  ['금액이나 포인트를 조작할 수 있는가', '문제 있음', 'F-003'],
  ['외부 서비스 요금이 폭주할 수 있는가', '문제 있음', 'F-004'],
  ['로그인과 비밀번호 재설정이 안전한가', '통과'],
  ['외부에서 받은 데이터를 확인하고 쓰는가', '통과'],
  ['문제가 생기면 운영자가 알 수 있는가', '참고'],
  ['오류가 나면 내부 정보가 보이거나 엉뚱하게 동작하는가', '참고'],
  ['개인정보를 필요 이상으로 받는가', '확인 필요'],
];
const resCls = (r: string): string => ({ 통과: 'rp-ok', '문제 있음': 'rp-bad' } as Record<string, string>)[r] || 'rp-etc';
const page2 = `${run}
${sec(2, '항목별 결과')}
<p class="rp-sum" id="rpB1"><span class="rp-ok">통과 7</span><span class="rp-bad">문제 있음 4</span><span class="rp-etc">참고 3</span><span class="rp-etc">확인 필요 1</span></p>
<ol class="rp-chk">${CHECKS.map(([t, r, f], i) => `<li${i === 0 ? ' id="rpB2"' : i === 1 ? ' id="rpB3"' : ''}><i>${i + 1}</i><span>${r === '문제 있음' ? `<mark class="rp-hl">${t}</mark>` : t}</span><em class="${resCls(r)}">${r}${f ? `<small>${f}</small>` : ''}</em></li>`).join('')}</ol>
${foot(2)}`;

/* ── ③ 발견 사항 ── */
const page3 = `${run}<div class="rp-clip">
<div class="rp-fh"><span class="rp-tag">긴급</span><span class="rp-id">F-001</span><span>점검 항목 2번</span></div>
<h3>로그인하지 않은 사람도 수강 신청자 명단 전체를 볼 수 있음</h3>
<dl class="rp-rows">
<dt id="rpC1">무슨 문제인가요</dt><dd>수강 신청 내역이 저장된 표에 "누가 볼 수 있는지" 규칙이 없습니다. <mark class="rp-hl">잠금장치가 없는 서랍과 같아서</mark>, 앱 화면에 보이지 않아도 주소만 알면 누구나 열 수 있습니다.</dd>
<dt id="rpC2">실제로 일어날 수 있는 일</dt><dd>서비스 주소를 아는 사람이 브라우저 개발자 도구만으로 <mark class="rp-hl">모든 신청자의 이름, 전화번호, 신청한 수업</mark>을 내려받을 수 있습니다.</dd>
<dt>어디서 발견했나요</dt><dd>수강 신청 화면 / 수강 신청 내역 표(bookings)</dd>
</dl>
<div class="rp-fix" id="rpC3"><div class="rp-fxh"><b>수정이 필요한 범위</b><span>수정 난이도 <b>간단</b></span></div><p><mark class="rp-hl">수강 신청 내역 표의 데이터 권한 규칙 1곳</mark>. 신청서 작성·조회·수정 권한을 역할별로 나눠야 합니다.</p></div>
<p class="rp-evh">발견 근거</p>
<pre class="rp-ev">public.bookings: rowsecurity = false
anon 역할로 SELECT 가능 (supabase/migrations/20261102_bookings.sql)
권한 설정 화면 캡처에서도 정책 0개 확인</pre>
<div class="rp-fh rp-next"><span class="rp-tag rp-tag-h">높음</span><span class="rp-id">F-002</span><span>점검 항목 3번</span></div>
<h3>일반 회원도 관리자 화면에서 수업을 지울 수 있음</h3>
<dl class="rp-rows">
<dt>무슨 문제인가요</dt><dd>관리자 메뉴를 화면에서만 숨기고 있습니다. 데이터 쪽에서는 로그인한 회원이면 누구나 수업 정보를 고치거나 지울 수 있게 되어 있습니다.</dd>
<dt>실제로 일어날 수 있는 일</dt><dd>일반 회원 계정이 있는 사람이 관리자 화면 주소로 직접 들어가거나 요청을 보내 수업을 삭제하거나 가격을 바꿀 수 있습니다.</dd>
<dt>어디서 발견했나요</dt><dd>관리자 화면 / 수업 표(classes)</dd>
</dl>
</div>${foot(3)}`;
/* ── 쪽마다 오른쪽 메모 아래에 붙는 검은 설명 상자 ── */
const darkBox = (id: string, title: string, body: string, extra = ''): string =>
  `<div class="rp-ai" id="${id}"><div class="rp-aih"><span>${title}</span>${extra}</div>${body}</div>`;
const BOXES = [
  darkBox('rpA4', '판정 기준', `<ul class="rp-def">
<li><i class="g"></i><b>공개 가능</b>지금 상태로 공개해도 괜찮아요.</li>
<li><i class="y"></i><b>조건부 공개</b>표시한 몇 가지를 고치면 공개할 수 있어요.</li>
<li><i class="r"></i><b>공개 보류</b>고치기 전에는 공개하지 않는 게 좋아요.</li></ul>`),
  darkBox('rpB4', '점검 방법', `<ol class="rp-how">
<li><span>받은 코드와 설정을 <u class="rp-u">자동 점검으로 먼저 살펴요</u>.</span></li>
<li><span><u class="rp-u">담당 개발자가 고정 점검 항목을 하나씩</u> 직접 확인해요.</span></li>
<li><span><u class="rp-u">실제로 문제가 되는 것만 골라</u> 쉬운 말로 정리해요.</span></li></ol>`),
  darkBox('rpC4', '발견 사항은 이렇게 적어 드려요', `<p class="rp-intro">찾은 문제마다 한 쪽씩 따로 정리해, 무엇이 문제이고 어떻게 고치면 되는지 끝까지 읽히게 써 드려요.</p>
<ul class="rp-res"><li>개발 용어 대신 쉬운 말과 비유로</li><li>위험도와 발견한 위치까지 함께</li><li>고칠 범위와 난이도를 미리 알 수 있게</li></ul>`),  darkBox('rpD4', '할 일만 따로 모아 드려요', `<p class="rp-intro">직접 해야 할 일부터 점검한 것과 점검하지 않은 부분까지, 한 쪽에 정리해서 알려 드려요.</p>
<ul class="rp-opt"><li><b>해야 할 일</b>피해를 막는 임시 조치와 고치는 순서</li><li><b>점검한 것</b>받은 자료와 확인한 항목</li><li><b>점검하지 않은 것</b>이번 진단에서 보지 않은 범위</li></ul>`),];

/* ── ④ 직접 해야 할 일 ── */
const page4 = `${run}<div class="rp-clip">
${sec(4, '직접 해야 할 일')}
<ol class="rp-todo">
<li id="rpD1"><i>1</i><p><b>신청 기능을 잠시 닫아 두세요.</b> 긴급 항목이 고쳐질 때까지 <mark class="rp-hl">이미 받은 신청자 정보가 계속 노출되는 것을 막는</mark> 임시 조치입니다.</p></li>
<li id="rpD2"><i>2</i><p><b><mark class="rp-hl">긴급 → 높음 → 보통 순서로 고치세요.</mark></b> 직접 고치시거나 수정을 맡기실 수 있습니다.</p></li>
<li><i>3</i><p><b>점검용 테스트 계정 2개를 삭제하세요.</b></p></li>
</ol>
<div class="rp-scope" id="rpD3">
<div><b>점검한 것</b><p>11월 24일 받은 코드 ZIP과 데이터 권한 설정 화면 캡처 2장. 고정 점검 항목 15개를 자동 점검과 담당자 검수로 확인했습니다.</p></div>
<div><b>점검하지 않은 것</b><p><mark class="rp-hl">실제 서비스 침투 테스트, 자료를 받지 않은 호스팅 관리 화면 설정</mark>, 점검 이후 바뀐 코드, 받지 않은 자료.</p></div>
</div>
${sec(5, '용어 풀이')}
<dl class="rp-rows">
<dt>데이터 권한 규칙(RLS)</dt><dd>누가 어떤 데이터를 보고 고칠 수 있는지 정하는 규칙입니다.</dd>
<dt>서버 함수</dt><dd>사용자 브라우저가 아니라 서버에서 실행되는 코드입니다. 금액 계산처럼 조작되면 안 되는 일은 여기서 합니다.</dd>
</dl>
${sec(6, '발행 이력')}
<dl class="rp-rows"><dt>1판 · 2026.11.26</dt><dd>최초 발행</dd></dl>
</div>${foot(5)}`;

const PAGES_HTML = [page1, page2, page3, page4];
const NOTES: Note[][] = [
  [['rpA1', '판정은 세 가지 중 하나', '공개 가능, 조건부 공개, 공개 보류 중 하나로 먼저 알려 드려요.'],
   ['rpA2', '위험도별로 몇 건인지', '긴급부터 참고까지 한눈에 세어 드려요.'],
   ['rpA3', '먼저 고칠 것 3가지', '시간이 없으면 이것부터 고치면 돼요.']],
  [['rpB1', '고정된 점검 항목', '정해진 항목을 같은 순서로 확인하고 하나씩 결과를 적어요.'],
   ['rpB2', '통과한 것도 적어요', '무엇이 괜찮은지 알아야 안심하고 공개할 수 있어요.'],
   ['rpB3', '문제는 발견 사항으로', '번호를 따라가면 자세한 설명이 나와요.']],
  [['rpC1', '개발 용어 대신 비유로', '처음 듣는 분도 바로 알 수 있게 정리해요.'],
   ['rpC2', '실제로 생길 수 있는 일', '누가, 무엇을, 어떻게 가져갈 수 있는지까지 적어요.'],
   ['rpC3', '고칠 범위와 난이도', '몇 곳을 고쳐야 하는지 알려 드려요. 직접 고칠지 맡길지 정할 수 있어요.']],
  [['rpD1', '지금 당장 할 임시 조치', '고치기 전에 피해부터 막는 방법을 알려 드려요.'],
   ['rpD2', '고치는 순서', '무엇부터 손대야 하는지 정해 드려요.'],
   ['rpD3', '어디까지 봤는지 분명히', '점검하지 않은 범위도 적어서 보고서를 과신하지 않게 해요.']],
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
</div></div>
</section>`;

const PAGES = 5;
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
  // 3·4쪽(.rp-clip 있는 쪽)은 1·2쪽 중 긴 쪽 높이에 맞춰 자름. 넘치는 내용은 CSS 에서 아래로 흐려짐
  const docs = pgs.map(p => $('.rp-doc', p)!);
  docs.forEach(d => { d.style.height = ''; });
  const refH = Math.max(...docs.filter(d => !$('.rp-clip', d)).map(d => d.offsetHeight));
  if (refH > 0) docs.forEach(d => { if ($('.rp-clip', d)) d.style.height = `${refH}px`; });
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

  // 버튼 묶음(구분선 + 버튼 두 개)은 아랫변을 문서 아랫변에 맞춤(네 쪽 중 가장 아래 문서 기준)
  // 메모 + 검은 상자는 문서 윗변 ~ 버튼 묶음 사이 세로 가운데. 네 쪽 모두 같은 자리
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
  if (document.hidden || lbOpen()) return autoArm();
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

/** 고정 구간에서 몇 번째 쪽인지 */
function pageAt(sc: HTMLElement): number {
  const r = sc.getBoundingClientRect(), len = r.height - innerHeight;
  return Math.max(0, Math.min(TABS.length - 1, Math.floor((-r.top / Math.max(1, len)) * TABS.length)));
}

/* 진단 영역(어두운 섹션) → 결과물: 두 섹션이 같은 색 하나(--fd-*)를 함께 써서, 화면 전체가 경계 없이 검정 → 흰색으로 물듦.
   결과물 섹션 윗변이 화면 아래 90% → 위 10% 를 지나는 동안(화면 높이 80% 스크롤) smoothstep 으로. 글자색도 반대로 함께.
   휴대폰은 스크롤마다 색을 다시 계산하면 끊겨서, 결과물이 화면 절반쯤 올라왔을 때 한 번에 바꾸고 CSS 가 0.6초 동안 물들임(.fd-ease)
   시작·끝 색은 화면에서 읽음 → 어두운 화면 설정이면 두 색이 같아 아무 일도 안 함 (참고: toktokhan.dev 홈 AX 섹션) */
const FD = ['--fd-bg', '--fd-fg', '--fd-mu', '--fd-p', '--fd-sub', '--fd-ln'];
function initFade(): void {
  const sec = $('#report'), scope = $('#scope'), h = sec && $('.rp-h .t', sec), lead = sec && $('.rp-h .lead', sec);
  const root = document.documentElement;
  FD.forEach(k => root.style.removeProperty(k));
  if (!sec || !scope || !h || !lead) return;
  const rgb = (c: string): number[] => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  const bg0 = rgb(getComputedStyle(scope).backgroundColor), bg1 = rgb(getComputedStyle(document.body).backgroundColor);
  if (bg0.length < 3 || bg1.length < 3 || bg0.every((v, i) => Math.abs(v - bg1[i]) < 8)) return;
  const ink = rgb(getComputedStyle(h).color), mut = rgb(getComputedStyle(lead).color);
  // [어두울 때(진단 영역 원래 색), 밝을 때(결과물 원래 색)]
  const pairs: [string, number[], number[]][] = [
    ['--fd-bg', bg0, bg1],
    ['--fd-fg', [242, 242, 239], ink],   // 제목·굵은 글자
    ['--fd-mu', [181, 181, 176], mut],   // 설명
    ['--fd-p', [214, 214, 210], mut],    // 문의 띠 글
    ['--fd-sub', [154, 154, 149], mut],  // 작은 안내
    ['--fd-ln', [44, 44, 44], [228, 231, 236]], // 구분선
  ];
  const mix = (a: number[], b: number[], n: number): string => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * n)).join(',')})`;
  let raf = 0, last = -1;
  const run = (): void => {
    raf = 0;
    if (!sec.isConnected) { removeEventListener('scroll', on); removeEventListener('resize', on); FD.forEach(k => root.style.removeProperty(k)); return; }
    const vh = innerHeight, i = Math.max(0, Math.min(1, (0.9 * vh - sec.getBoundingClientRect().top) / (0.8 * vh))), light = lightFx(), n = light ? Number(i > 0.45) : i * i * (3 - 2 * i);
    root.classList.toggle('fd-ease', light);
    if (n === last) return;
    last = n;
    pairs.forEach(([k, a, b]) => root.style.setProperty(k, mix(a, b, n)));
  };
  const on = (): void => { if (!raf) raf = requestAnimationFrame(run); };
  addEventListener('scroll', on, { passive: true });
  addEventListener('resize', on);
  run();
}

export function initReport(): void {
  if (!keysOn) { keysOn = true; document.addEventListener('keydown', lbKeys); }
  cur = 0;
  initFade();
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
const LB_PAGE = [1, 2, 3, 5]; // 탭 순서 → 크게 보기 쪽 번호(문서 아래 foot 번호와 같음)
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
  lb.innerHTML = `<div class="rlb-sc"><img alt=""></div>
<div class="rlb-bar"><span class="rlb-num"></span><button data-lb="close" aria-label="닫기">${arrow('M6 6l12 12M18 6L6 18')}</button></div>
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
  lb.querySelector('.rlb-num')!.textContent = `${p} / ${PAGES}`;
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
