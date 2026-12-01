// 홈(랜딩). 마크업은 index.html의 <template id="t-home">
import { AREAS, FAQ } from '../data';
import { view } from '../router';
import { scFit, scGo, scopeFx, mqFill } from '../scope';
import { $ } from '../util';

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

  $('faqList').innerHTML = FAQ.map(f => `<details><summary>${f[0]}</summary><p>${f[1]}</p></details>`).join('');
}
