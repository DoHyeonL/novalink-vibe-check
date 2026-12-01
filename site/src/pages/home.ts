// 홈(랜딩). 마크업은 index.html의 <template id="t-home">
import { AREAS, FAQ } from '../data';
import { view } from '../router';
import { scFit, scGo, scopeFx, mqFill } from '../scope';
import { $, reducedMotion } from '../util';

export function home(): void {
  view.innerHTML = $<HTMLTemplateElement>('t-home').innerHTML;
  // 진단 영역: 왼쪽 알약 7개(2·3·2줄) + 오른쪽 내용 박스 7개
  const pills = $('scPills');
  pills.innerHTML = [[0, 1], [2, 3, 4], [5, 6]]
    .map(r => `<div class="sc-row">${r.map(i => `<button type="button" data-area="${i}"><b>${AREAS[i][0]}</b><small>${AREAS[i][1]}</small></button>`).join('')}</div>`)
    .join('');
  $('scItems').innerHTML = '<div class="sc-stage">' + AREAS.map((a, i) => `<article class="panel sc-it" id="area${i}"><p class="wn">${a[0]}</p><h3>${a[2]}</h3><ul class="ex">${a[3].map(x => `<li>${x}</li>`).join('')}</ul></article>`).join('') + '</div>';
  $('scope').style.setProperty('--k', String(AREAS.length - 1));
  pills.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-area]');
    if (b) scGo(+b.dataset.area!);
  });
  scFit();
  scopeFx();
  mqFill();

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
  if (document.fonts) document.fonts.ready.then(mqFill);

  const faq = $('faqList');
  faq.innerHTML = FAQ.map(f => `<details><summary>${f[0]}</summary><div class="fa"><p>${f[1]}</p></div></details>`).join('');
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
