// 홈 · 진행 과정: 결제 → 진단 → 보고서 3단계
// 문구는 아래 HTML 을 고치면 돼요. 빌드할 때 그대로 페이지에 들어가요(검색 노출).
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.
import { reducedMotion } from '../lib/util';

export const processHtml = (): string => `<section class="band soft" data-view-end="view4">
<div class="wrap head center">
<span class="lab">기다림 없이, 7영업일</span>
<h2 class="t">결제부터 보고서까지<br><span class="t2">마이페이지에서 한눈에.</span></h2>
</div>
<div class="wrap"><ol class="tl">
<li><span class="dot">1</span><span class="badge s-paid">결제완료</span><h3>결제 후 자료 전달</h3><p>결제 후 마이페이지에서 코드와 서비스 주소를 보내 주세요.</p></li>
<li><span class="dot">2</span><span class="badge s-prep">보고서 준비중</span><h3>실무 개발자 진단</h3><p>개발자가 코드와 구조를 직접 검토합니다. 진행 상황은 마이페이지에서 볼 수 있습니다.</p></li>
<li><span class="dot">3</span><span class="badge s-done">보고서 전달완료</span><h3>보고서 받기</h3><p>마이페이지에서 보고서를 받고, 궁금한 점은 바로 질문할 수 있습니다.</p></li>
</ol></div>
</section>`;

/** 섹션에 들어올 때마다: 회색 연결선이 1번부터 3번까지 이어서 파랗게 물들고, 닿으면 3번이 켜짐 (움직임은 styles.css .tl-wait·.tl-run) */
export function initProcess(): void {
  const tl = document.querySelector<HTMLElement>('.tl');
  if (!tl || reducedMotion() || !window.IntersectionObserver) return; // 이때는 다 켜진 모습 그대로
  const last = tl.lastElementChild as HTMLElement;
  tl.classList.add('tl-wait');
  new IntersectionObserver(([e]) => {
    if (e.intersectionRatio >= 0.4) {
      // 모바일 세로 선은 3번 아래까지 이어져 있어(목록 끝에서 20px 위), 파랑은 3번에서 멈추게
      if (matchMedia('(max-width:600px)').matches) tl.style.setProperty('--tl-b', `${last.offsetHeight - 20}px`);
      else tl.style.removeProperty('--tl-b');
      tl.classList.replace('tl-wait', 'tl-run');
    }
    else if (!e.isIntersecting) tl.classList.replace('tl-run', 'tl-wait'); // 완전히 벗어나면 꺼 두고 다음에 다시
  }, { threshold: [0, 0.4] }).observe(tl);
}
