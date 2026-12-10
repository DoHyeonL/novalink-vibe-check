// 홈(랜딩). 마크업은 index.html의 <template id="t-home"> → 빌드 때 진단 영역·FAQ까지 채워 <main id="view">에 미리 들어가요(vite.config.ts, src/prerender.ts)
import { AREAS } from '../data';
import { view, HOME_HTML } from '../router';
import { scFit, scGo, scopeFx, mqFill } from '../scope';
import { $, reducedMotion } from '../util';
import { reportFx } from '../report';
import { scopeBg } from '../scope-bg';

let first = true;

export function home(): void {
  // 처음 열 때만 미리 들어간 홈을 그대로 쓰고, 그 뒤로는 매번 새로 넣기
  // (홈에서 로고·로그아웃을 누르면 다시 불리는데, 그대로 두면 클릭 동작이 겹쳐 붙어 FAQ가 열렸다 바로 닫힘)
  if (!first || !document.getElementById('scope')) view.innerHTML = HOME_HTML;
  first = false;
  const pills = $('scPills');
  $('scope').style.setProperty('--k', String(AREAS.length - 1));
  pills.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-area]');
    if (b) scGo(+b.dataset.area!);
  });
  scFit();
  scopeFx();
  scopeBg(); // 진단 영역 배경 격자
  mqFill();
  reportFx(); // 결과물: 샘플 보고서 자동 넘김·크게 보기

  // 아래 고정 신청 버튼: 히어로 신청 버튼이나 마지막 신청 섹션이 화면에 보이는 동안은 숨김(같은 버튼 두 개 안 겹치게)
  const mc = document.getElementById('mcta'), fin = document.querySelector('.fin');
  const heroCta = document.querySelector('.hero .cta'), seen = new Set<Element>();
  if (mc && window.IntersectionObserver) {
    const io = new IntersectionObserver(es => {
      es.forEach(e => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)));
      mc.classList.toggle('hide', seen.size > 0);
    });
    [heroCta, fin].forEach(t => t && io.observe(t));
  }
  // 파란 가격 박스 위를 지나는 동안은 떠 있는 버튼을 흰색으로 (같은 파랑이 겹쳐 안 보였음)
  const blue = document.querySelector('#price .d-main');
  if (mc && blue) {
    let q = 0;
    const tint = () => { q = 0; const a = mc.getBoundingClientRect(), b = blue.getBoundingClientRect(); mc.classList.toggle('on-blue', a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right); };
    addEventListener('scroll', () => { if (!q && mc.isConnected) q = requestAnimationFrame(tint); }, { passive: true });
    tint();
  }
  if (document.fonts) document.fonts.ready.then(mqFill);

  const faq = $('faqList');
  faq.querySelectorAll('summary').forEach(s => s.addEventListener('click', e => { e.preventDefault(); faqToggle(s.parentElement as HTMLDetailsElement); }));
}

/** FAQ 답변이 스르륵 열리고 닫힘 (높이 + 투명도). 움직임 줄이기 설정이면 바로 열고 닫음 */
function faqToggle(d: HTMLDetailsElement): void {
  const a = d.querySelector<HTMLElement>('.fa')!;
  const from = a.getAnimations()[0] ? a.offsetHeight : null; // 움직이는 중에 다시 누르면 지금 높이에서 이어서
  a.getAnimations().forEach(x => x.cancel());
  const opening = !d.classList.contains('on');
  d.classList.toggle('on', opening);
  if (opening) d.open = true;
  if (reducedMotion()) { d.open = opening; return; }
  const h = a.scrollHeight;
  const anim = a.animate(
    opening
      ? [{ height: `${from ?? 0}px`, opacity: from === null ? 0 : 1 }, { height: `${h}px`, opacity: 1 }]
      : [{ height: `${from ?? h}px`, opacity: 1 }, { height: '0px', opacity: 0 }],
    { duration: opening ? 320 : 240, easing: 'cubic-bezier(.2,.7,.2,1)' },
  );
  if (!opening) anim.onfinish = () => { d.open = false; };
}
