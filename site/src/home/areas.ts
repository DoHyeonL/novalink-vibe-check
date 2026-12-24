/* 홈 · 진단 영역(「실무 개발자가 보는 것」, 어두운 섹션 #scope): 마크업 + 스크롤 연출 + 자동 넘김
   박스 7개의 문구는 shared/data.ts 의 AREAS, 섹션 제목·설명은 아래 areasHtml

   진단 영역 (홈에 있을 때만 동작)
   1. 문 열림: 섹션 윗변이 화면 맨 아래 → 화면 10% 지점으로 오는 동안, 화면에 보이는 다크 영역 정가운데의 좁은 틈(폭 48px·높이 70%)이 가로·세로로 화면 가득 펼쳐짐
   2. 위 제목 띠·아래 문의 띠·왼쪽 알약은 CSS sticky로 고정, 오른쪽 박스는 그냥 스크롤(브라우저가 움직임)
   3. 두 띠 사이 칸의 가운데에 가장 가까운 박스와 그 알약을 켬
   4. 2초 동안 스크롤·누르기가 없으면 다음 박스로 자동 넘김(아래 AUTO) */
import { lightFx, reducedMotion } from '../lib/util';
import { quietScroll } from '../lib/header';
import { AREAS } from '../shared/data';

// 마크업 ─────────────────────────────────────────────
// 문구는 아래 HTML 을 고치면 돼요. 빌드할 때 그대로 페이지에 들어가요(검색 노출).
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.

/** 왼쪽 알약 7개(2·3·2줄) */
const pillsHtml = (): string =>
  [[0, 1], [2, 3, 4], [5, 6]]
    .map(r => `<div class="sc-row">${r.map(i => `<button type="button" data-area="${i}"><b>${AREAS[i][0]}</b><small>${AREAS[i][1]}</small></button>`).join('')}</div>`)
    .join('');

/** 오른쪽 내용 박스 7개 */
const boxesHtml = (): string =>
  '<div class="sc-stage">' + AREAS.map((a, i) => `<article class="panel sc-it" id="area${i}"><p class="wn">${a[0]}</p><h3>${a[2]}</h3><ul class="ex">${a[3].map(x => `<li>${x}</li>`).join('')}</ul></article>`).join('') + '</div>';

export const areasHtml = (): string => `<section class="inv" id="scope" data-view-end="view2">
<div class="sc-bg" aria-hidden="true"><canvas id="scBg"></canvas></div>
<div class="sc-hw" id="scHw"><div class="sc-hb" id="scHead"><div class="wrap head">
<span class="lab">출시 전 점검 범위</span>
<h2 class="t">돌아가는 것과<br><span class="t2">출시해도 되는 것은 다릅니다</span></h2>
<p class="lead">AI가 짠 코드가 실제 사용자 앞에서도 안전한지, <br class="pc-only">실무 개발자가 일곱 영역에 걸쳐 직접 확인합니다.</p>
</div></div></div>
<div class="wrap sc" id="scGrid">
<div class="sc-l"><nav class="sc-pills" id="scPills" aria-label="진단 영역">${pillsHtml()}</nav></div>
<div class="sc-r" id="scItems">${boxesHtml()}</div>
</div>
<div class="sc-fw" id="scFw"><div class="sc-fb" id="scFoot"><div class="wrap">
<p class="more">위 내용은 자주 발견되는 문제 중 일부입니다. 서비스마다 다른 부분은 개발자가 직접 확인합니다.</p>
<div class="close"><p><b>같은 문제도 출시 전에 찾으면</b><br>훨씬 쉽고 적은 비용으로 고칠 수 있습니다.</p><button class="btn" data-buy data-pixel="form2">내 서비스도 확인받기</button></div>
</div></div></div>
</section>`;

// 동작 ─────────────────────────────────────────────

const SC_HEAD = 72;
// 모바일(600px 이하)에서는 알약이 탭: 고른 박스 하나만 보임(scSel)
const scMob = () => matchMedia('(max-width:600px)').matches;
let scSel = 0;
const scH = (id: string): number => {
  const el = document.getElementById(id);
  return el && getComputedStyle(el).position === 'sticky' ? el.offsetHeight : 0;
};
// 박스 하나가 바뀌는 스크롤 거리(px). 박스가 제자리에 고정된 화면에서만 값이 있고, 쌓이는 화면은 0
const scStep = (): number => {
  const s = document.querySelector('#scItems .sc-stage');
  return s && getComputedStyle(s).position === 'sticky'
    ? parseFloat(getComputedStyle(document.getElementById('scope')!).getPropertyValue('--step')) || 0
    : 0;
};
const scMid = (): number => {
  const t = SC_HEAD + scH('scHead'), b = innerHeight - scH('scFoot');
  return (t + b) / 2;
};

// 두 띠의 높이를 CSS 변수로 넘김(알약 고정 위치·박스 위아래 여백 계산용). 홈 진입·화면 크기 바뀔 때만
export function fitAreas(): void {
  const sec = document.getElementById('scope');
  if (!sec) return;
  const hh = scH('scHead'), fh = scH('scFoot'), hw = document.getElementById('scHw')!;
  sec.style.setProperty('--hh', hh + 'px');
  sec.style.setProperty('--fh', fh + 'px');
  const fw = document.getElementById('scFw')!;
  hw.style.height = hw.style.marginBottom = fw.style.height = fw.style.marginTop = '';
  if (!hh) return;
  // 고정 구간 길이 = 박스 줄 높이 − 두 띠 사이 칸 높이
  const d = Math.max(0, document.getElementById('scGrid')!.offsetHeight - (innerHeight - SC_HEAD - hh - fh));
  hw.style.height = hh + d + 'px';
  hw.style.marginBottom = -d + 'px';
  fw.style.height = fh + d + 'px';
  fw.style.marginTop = -d + 'px';
}

export function updateAreas(): void {
  const sec = document.getElementById('scope');
  if (!sec) return;
  const vh = innerHeight;
  // 진단 영역이 화면에서 멀리 있으면 계산하지 않음(스크롤마다 하는 일 줄이기)
  // 단, 아직 고른 영역이 없으면(홈을 막 그렸을 때) 멀리 있어도 첫 영역(보안)은 켜 둠: 휴대폰은 스크롤로 다시 부르지 않아 빈 채로 남음
  if (sec.querySelector('[data-area].on')) {
    const r = sec.getBoundingClientRect();
    if (r.bottom < -vh || r.top > vh * 2) return;
  }
  if (lightFx()) sec.style.clipPath = ''; // 휴대폰은 initDoor 가 한 번만 엶
  else if (!reducedMotion()) {
    const st = sec.getBoundingClientRect().top,
      p = Math.min(1, Math.max(0, (vh - st) / (vh * 0.9))),
      e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    if (e >= 0.999) sec.style.clipPath = '';
    else {
      const W = sec.clientWidth, H = sec.offsetHeight,
        vis = Math.max(0, vh - st),
        w = p <= 0 ? 0 : 48 + (W - 48) * e,
        h = vis * (0.7 + 0.3 * e),
        x = (W - w) / 2,
        top = (vis - h) / 2,
        bot = Math.max(0, H - (vis + h) / 2),
        r = Math.min(28, w / 2) * (1 - e);
      sec.style.clipPath = `inset(${top.toFixed(1)}px ${x.toFixed(1)}px ${bot.toFixed(1)}px ${x.toFixed(1)}px round ${r.toFixed(1)}px)`;
    }
  }
  const its = [...document.querySelectorAll<HTMLElement>('#scItems .sc-it')], mid = scMid();
  let best = 0, bd = Infinity;
  if (scMob()) best = scSel;
  else its.forEach((el, i) => {
    const b = el.getBoundingClientRect(), d = Math.abs(b.top + b.height / 2 - mid);
    if (d < bd) { bd = d; best = i; }
  });
  // 띠가 고정된 화면: 박스는 제자리(.sc-stage). 스크롤한 거리 ÷ 한 칸(--step)으로 몇 번째 박스인지 정함
  const st = scStep();
  if (st && !scMob()) {
    const rel = SC_HEAD + scH('scHead') - document.getElementById('scItems')!.getBoundingClientRect().top;
    best = Math.min(its.length - 1, Math.max(0, Math.round(rel / st)));
    // 고정 지점 전: 자동 넘김이 고른 박스를 보여 줌(스크롤은 그대로). 고정 구간에 들어오면 스크롤 위치가 다시 정함
    if (!pinned(rel, st, its.length) && autoIdx !== null) best = autoIdx;
    else autoIdx = null;
  }
  its.forEach((el, i) => el.classList.toggle('on', i === best));
  scCur = best;
  const pick = scLock ?? best;
  sec.querySelectorAll<HTMLElement>('[data-area]').forEach(b => {
    const on = +b.dataset.area! === pick;
    b.classList.toggle('on', on);
    b.toggleAttribute('aria-current', on);
  });
}

// 알약을 누르면 그 박스가 보이는 칸 가운데 오도록 스크롤
// 이동하는 동안에는 지나가는 알약을 켜지 않고 누른 알약만 켜 둠. 스크롤이 멈추거나 사용자가 직접 스크롤하면 풀림
let scLock: number | null = null, scLockT = 0;
const scUnlock = () => {
  if (scLock === null) return;
  scLock = null;
  clearTimeout(scLockT);
  fxQueue();
};

export function goToArea(i: number): void {
  const el = document.getElementById('area' + i);
  if (!el) return;
  autoArm(); // 누른(또는 자동으로 넘긴) 자리에서 다시 2초
  if (scMob()) { scSel = i; updateAreas(); return; }
  const st = scStep();
  // 고정 화면: 그 박스 차례 위치로 바로 이동(박스가 스르륵 바뀜). 쌓이는 화면: 박스를 칸 가운데로 부드럽게 스크롤
  if (st) {
    const top = document.getElementById('scItems')!.getBoundingClientRect().top;
    quietScroll(); // 자동 넘김·알약 누르기로 움직인 건 머리줄을 숨기거나 꺼내지 않음
    scrollTo({ top: scrollY + top - SC_HEAD - scH('scHead') + i * st, behavior: 'instant' });
    return;
  }
  scLock = i;
  clearTimeout(scLockT);
  scLockT = setTimeout(scUnlock, 1500);
  updateAreas();
  const b = el.getBoundingClientRect(), behavior: ScrollBehavior = reducedMotion() ? 'auto' : 'smooth';
  scrollTo({ top: scrollY + b.top + b.height / 2 - scMid(), behavior });
}

/* 자동 넘김: 섹션에 머문 채 2초 동안 스크롤·누르기가 없으면 다음 박스로.
   - PC(박스가 제자리에 고정된 화면): 박스가 화면 위쪽까지 들어와 있으면 다음 박스 차례 위치로 스크롤(알약 누르기와 같음).
     아직 고정 지점 전이면 스크롤은 건드리지 않고 박스만 바꿈(autoIdx). 마지막(오류 처리) 다음은 처음(보안)으로 돌아감
     (고정 구간 안에서는 다음 차례 위치로 스크롤해도 박스·알약이 고정돼 있어 화면이 움직이지 않음)
   - 모바일(탭): 박스가 화면에 보이면 다음 탭, 마지막 다음은 처음
   - 다른 탭을 보는 동안은 넘기지 않음, 움직임 줄이기 설정이면 없음
     (박스 위 마우스로 멈추던 것은 뺌: 박스 칸이 오른쪽에 스크롤 길이만큼 깔려 있어 PC 에선 늘 멈춰 있었음)
   - 박스가 차례로 쌓이는 화면(860px 이하·낮은 화면)은 화면이 움직여 버려서 넣지 않음 */
const AUTO = 2000;
let scCur = 0, autoT = 0, autoIdx: number | null = null;
/** 박스가 제자리에 고정된 구간인지 (rel: 고정 지점에서 내려온 거리) */
const pinned = (rel: number, st: number, n: number): boolean => rel >= -4 && rel <= (n - 1) * st + 4;
const autoArm = (): void => {
  clearTimeout(autoT);
  if (!reducedMotion()) autoT = window.setTimeout(autoTick, AUTO);
};
function autoTick(): void {
  const items = document.getElementById('scItems');
  if (!items) return; // 홈이 아님
  if (document.hidden) return autoArm();
  const n = items.querySelectorAll('.sc-it').length, r = items.getBoundingClientRect();
  if (scMob()) {
    if (r.top < innerHeight * 0.7 && r.bottom > innerHeight * 0.3) goToArea((scSel + 1) % n);
    return; // 안 보이면 멈춤 → 스크롤하면 다시 셈
  }
  const st = scStep();
  if (!st) return;
  const pin = SC_HEAD + scH('scHead'), rel = pin - r.top; // 고정 지점에서 내려온 거리 (음수면 아직 고정 전)
  // 박스 칸(고정 지점 ~ 화면 아래)의 절반 넘게 들어와 있고, 섹션을 지나가며 박스가 화면 가운데 위로 올라가기 전까지
  if (r.top > pin + (innerHeight - pin) / 2 || r.bottom < innerHeight / 2) return;
  const next = (scCur + 1) % n;
  // 고정 구간 안: 다음 차례 위치로 스크롤(박스·알약이 고정돼 화면은 그대로)
  // 고정 전·후(조금 벗어난 상태): 스크롤하면 화면이 끌려가므로 박스만 바꿈
  if (pinned(rel, st, n)) goToArea(next);
  else { autoIdx = next; updateAreas(); autoArm(); }
}
/** 홈을 그릴 때마다: 처음 2초 세기 */
export function startAreasAuto(): void {
  autoArm();
}

/** 휴대폰 문 열림: 스크롤에 맞춰 매번 오려 내지 않고, 섹션이 화면에 들어오면 바탕 판이 한 번 펼쳐짐
 *  (transform·opacity 만 움직여 느린 휴대폰도 부드러움, styles.css .sc-door). */
export function initDoor(): void {
  const sec = document.getElementById('scope');
  if (!sec || !lightFx() || reducedMotion() || !window.IntersectionObserver) return;
  if (sec.getBoundingClientRect().top < innerHeight * 0.75) return; // 이미 보이거나 지나간 자리에서 열렸으면 그대로
  sec.classList.add('sc-door');
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    if (e.boundingClientRect.top < 0) { sec.classList.remove('sc-door'); return; } // 아래에서 올라온 경우: 효과 없이 바로
    sec.classList.add('open');
    setTimeout(() => sec.classList.remove('sc-door', 'open'), 1000); // 다 펼쳐지면 섹션 자기 바탕으로
  }, { rootMargin: '0px 0px -25% 0px' });
  io.observe(sec);
}

let fxRaf = 0;
const fxQueue = () => {
  if (!fxRaf) fxRaf = requestAnimationFrame(() => { fxRaf = 0; updateAreas(); });
  autoArm(); // 스크롤이 멈춘 뒤부터 2초
};

/** 스크롤·화면 크기 이벤트 연결 (사이트를 열 때 한 번, main.ts) */
export function initAreasEvents(): void {
  addEventListener('scrollend', scUnlock);
  (['wheel', 'touchstart', 'keydown'] as const).forEach(t => addEventListener(t, scUnlock, { passive: true }));
  if (document.fonts) document.fonts.ready.then(() => { fitAreas(); updateAreas(); });
  // 휴대폰은 주소창이 접힐 때마다 높이만 바뀌는 resize 가 옴 → 폭이 그대로면 다시 재지 않음
  let w = innerWidth;
  addEventListener('resize', () => {
    if (lightFx() && innerWidth === w) return;
    w = innerWidth;
    fitAreas();
    fxQueue();
  });
  // 탭 화면(모바일)은 스크롤로 바뀌는 게 없어 자동 넘김 시간만 다시 셈
  addEventListener('scroll', () => { if (scMob()) autoArm(); else fxQueue(); }, { passive: true });
}
