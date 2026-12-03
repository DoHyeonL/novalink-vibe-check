// 홈 결과물 섹션: 샘플 보고서 미리 보기 + 목차 (마크업은 index.html #rs)
// - 2초마다 다음 목차로 넘어가며 왼쪽 쪽 이미지도 바뀜
//   마우스를 올린 동안만 멈추고, 마우스가 나가면 그때부터 다시 2초 간격(크게 보기 중·화면 밖이면 넘기지 않음). 움직임 줄이기 설정이면 자동으로 안 넘김
// - 쪽 이미지를 누르면 크게 보기: 샘플 1쪽부터 5쪽 전체 (큰 이미지는 이때만 받음, ‹ ›·방향키로 넘기고 Esc로 닫음)
import { reducedMotion } from './util';

const STEP = 2000;
const PAGES = 5;

let timer = 0;

export function reportFx(): void {
  clearInterval(timer); // 홈을 다시 그릴 때 예전 타이머 정리
  const rs = document.getElementById('rs');
  if (!rs) return;
  const shot = document.getElementById('rsShot') as HTMLButtonElement;
  const imgs = [...shot.querySelectorAll('img')];
  const rows = [...rs.querySelectorAll<HTMLButtonElement>('[data-rs]')];
  let cur = 0, hold = false, seen = false;

  const pick = (i: number): void => {
    cur = i;
    imgs.forEach((im, k) => im.classList.toggle('on', k === i));
    rows.forEach((r, k) => (k === i ? r.setAttribute('aria-current', 'true') : r.removeAttribute('aria-current')));
  };
  const start = (): void => {
    clearInterval(timer);
    if (reducedMotion()) return;
    timer = window.setInterval(() => {
      if (!rs.isConnected) return clearInterval(timer); // 다른 화면으로 갔으면 끝
      if (seen && !lbOpen() && !document.hidden) pick((cur + 1) % rows.length);
    }, STEP);
  };

  rows.forEach((r, i) => r.addEventListener('click', () => { pick(i); if (!hold) start(); }));
  rs.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hold = true; clearInterval(timer); } });
  rs.addEventListener('pointerleave', () => { if (hold) { hold = false; start(); } }); // 나가자마자 새로 2초 세기
  shot.addEventListener('click', () => openLb(1, shot));

  if (window.IntersectionObserver) new IntersectionObserver(es => { seen = es[0].isIntersecting; }, { threshold: 0.3 }).observe(rs);
  else seen = true;
  start();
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

document.addEventListener('keydown', e => {
  if (!lbOpen()) return;
  if (e.key === 'Escape') closeLb();
  else if (e.key === 'ArrowLeft') show(page - 1);
  else if (e.key === 'ArrowRight') show(page + 1);
  else if (e.key === 'Tab') { // 크게 보기 안에서만 초점이 돌게
    const bs = [...lb!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const i = bs.indexOf(document.activeElement as HTMLButtonElement);
    if (e.shiftKey ? i <= 0 : i === bs.length - 1) { e.preventDefault(); bs[e.shiftKey ? bs.length - 1 : 0].focus(); }
  }
});
