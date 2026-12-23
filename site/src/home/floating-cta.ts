// 홈 · 떠 있는 신청 버튼: PC 는 오른쪽 아래 알약, 모바일은 아래 전체 폭
// - 히어로 신청 버튼이나 마지막 신청 섹션이 화면에 보이는 동안은 숨김(같은 버튼 두 개 안 겹치게)
// - 어두운 섹션(.inv: 진단 영역 등) 위를 지나는 동안은 흰 버튼
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.

export const floatingCtaHtml = (): string => `<div class="mcta" id="mcta"><button class="btn" data-buy data-pixel="form1"><span class="m-only">110,000원에 진단 신청하기</span><span class="pc-only">출시 전 진단 신청하기</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>`;

/** 홈을 그릴 때마다 */
export function initFloatingCta(): void {
  const mc = document.getElementById('mcta'), fin = document.querySelector('.fin');
  const heroCta = document.querySelector('.hero .cta'), repCta = document.querySelector('.rp-acts .btn'), seen = new Set<Element>();
  if (mc && window.IntersectionObserver) {
    const io = new IntersectionObserver(es => {
      es.forEach(e => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)));
      mc.classList.toggle('hide', seen.size > 0);
    });
    [heroCta, repCta, fin].forEach(t => t && io.observe(t));
  }
  const dark = [...document.querySelectorAll('#view section.inv')];
  if (mc && dark.length) {
    let q = 0;
    const tint = () => {
      q = 0;
      const a = mc.getBoundingClientRect();
      mc.classList.toggle('on-dark', dark.some(d => { if (d.matches('.sc-door:not(.open)')) return false; const b = d.getBoundingClientRect(); return a.bottom > b.top && a.top < b.bottom; }));
    };
    addEventListener('scroll', () => { if (!q && mc.isConnected) q = requestAnimationFrame(tint); }, { passive: true });
    tint();
  }
}
