// 홈 · FAQ: 질문을 누르면 답이 스르륵 열리고 닫힘
// 질문·답 문구는 shared/data.ts 의 FAQ (검색엔진용 구조화 데이터도 같은 값을 씀), 섹션 제목은 아래 faqHtml
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.
import { FAQ } from '../shared/data';
import { reducedMotion } from '../lib/util';

const itemsHtml = (): string =>
  FAQ.map(f => `<details><summary>${f[0]}</summary><div class="fa"><p>${f[1]}</p></div></details>`).join('');

export const faqHtml = (): string => `<section class="band alt" id="faq">
<div class="wrap faq">
<div class="fh"><h2 class="t">자주 묻는 <br><span class="t2">질문</span></h2><p class="lead">더 궁금한 점은 로그인 후 마이페이지에서 문의할 수 있습니다.</p></div>
<div class="fl" id="faqList">${itemsHtml()}</div>
</div>
</section>`;

/** 홈을 그릴 때마다: 질문 누르기 연결 */
export function initFaq(): void {
  document.getElementById('faqList')?.querySelectorAll('summary').forEach(s => s.addEventListener('click', e => { e.preventDefault(); toggle(s.parentElement as HTMLDetailsElement); }));
}

/** 답 열고 닫기 (높이 + 투명도). 움직임 줄이기 설정이면 바로 열고 닫음 */
function toggle(d: HTMLDetailsElement): void {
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
