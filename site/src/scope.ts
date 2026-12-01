/* 홈 스크롤 연출 — 진단 영역(#scope)과 흐르는 문구 줄(.mq)

   진단 영역 (홈에 있을 때만 동작)
   1. 문 열림: 섹션 윗변이 화면 맨 아래 → 화면 10% 지점으로 오는 동안, 화면에 보이는 다크 영역 정가운데의 좁은 틈(폭 48px·높이 70%)이 가로·세로로 화면 가득 펼쳐짐
   2. 위 제목 띠·아래 문의 띠·왼쪽 알약은 CSS sticky로 고정, 오른쪽 박스는 그냥 스크롤(브라우저가 움직임)
   3. 두 띠 사이 칸의 가운데에 가장 가까운 박스와 그 알약을 켬 */
import { reducedMotion } from './util';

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
export function scFit(): void {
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

export function scopeFx(): void {
  const sec = document.getElementById('scope');
  if (!sec) return;
  const vh = innerHeight;
  // 진단 영역이 화면에서 멀리 있으면 계산하지 않음(스크롤마다 하는 일 줄이기)
  {
    const r = sec.getBoundingClientRect();
    if (r.bottom < -vh || r.top > vh * 2) return;
  }
  if (!reducedMotion()) {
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
  if (st && !scMob()) best = Math.min(its.length - 1, Math.max(0, Math.round((SC_HEAD + scH('scHead') - document.getElementById('scItems')!.getBoundingClientRect().top) / st)));
  its.forEach((el, i) => el.classList.toggle('on', i === best));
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

export function scGo(i: number): void {
  const el = document.getElementById('area' + i);
  if (!el) return;
  if (scMob()) { scSel = i; scopeFx(); return; }
  const st = scStep();
  // 고정 화면: 그 박스 차례 위치로 바로 이동(박스가 스르륵 바뀜). 쌓이는 화면: 박스를 칸 가운데로 부드럽게 스크롤
  if (st) {
    const top = document.getElementById('scItems')!.getBoundingClientRect().top;
    scrollTo({ top: scrollY + top - SC_HEAD - scH('scHead') + i * st, behavior: 'instant' });
    return;
  }
  scLock = i;
  clearTimeout(scLockT);
  scLockT = setTimeout(scUnlock, 1500);
  scopeFx();
  const b = el.getBoundingClientRect(), behavior: ScrollBehavior = reducedMotion() ? 'auto' : 'smooth';
  scrollTo({ top: scrollY + b.top + b.height / 2 - scMid(), behavior });
}

let fxRaf = 0;
const fxQueue = () => {
  if (!fxRaf) fxRaf = requestAnimationFrame(() => { fxRaf = 0; scopeFx(); });
};

// 흐르는 문구 줄 채우기: 원래 문구(aria-hidden 아닌 것)를 화면 폭 이상이 될 때까지 반복 → 그 묶음을 한 번 더 붙임.
// 반복분은 aria-hidden(화면 읽기 프로그램은 한 번만 읽음). 속도: 기본 40px/초, .rev 35, .slow 30
export function mqFill(): void {
  document.querySelectorAll<HTMLElement>('.mq .row').forEach(row => {
    if (!row.dataset.src) row.dataset.src = [...row.children].filter(q => !q.hasAttribute('aria-hidden')).map(q => q.outerHTML).join('');
    row.innerHTML = row.dataset.src;
    const src = [...row.children], need = row.parentElement!.clientWidth + 200;
    let w = row.scrollWidth;
    for (let k = 0; w < need && k < 20; k++) {
      src.forEach(q => {
        const c = q.cloneNode(true) as Element;
        c.setAttribute('aria-hidden', 'true');
        row.appendChild(c);
      });
      w = row.scrollWidth;
    }
    [...row.children].forEach(q => {
      const c = q.cloneNode(true) as Element;
      c.setAttribute('aria-hidden', 'true');
      row.appendChild(c);
    });
    const speed = row.classList.contains('slow') ? 30 : row.classList.contains('rev') ? 35 : 40;
    row.style.animationDuration = (row.scrollWidth / 2 / speed).toFixed(1) + 's';
  });
}

/** 스크롤·화면 크기 이벤트 연결 (시작할 때 한 번) */
export function initScrollFx(): void {
  addEventListener('scrollend', scUnlock);
  (['wheel', 'touchstart', 'keydown'] as const).forEach(t => addEventListener(t, scUnlock, { passive: true }));
  if (document.fonts) document.fonts.ready.then(() => { scFit(); scopeFx(); });
  addEventListener('resize', () => { scFit(); fxQueue(); });
  addEventListener('scroll', fxQueue, { passive: true });
  addEventListener('resize', fxQueue);
  let mqT = 0;
  addEventListener('resize', () => { clearTimeout(mqT); mqT = setTimeout(mqFill, 200); });
}
