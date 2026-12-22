// 상단 머리줄: 내릴 때는 위로 들어가고, 올릴 때만 다시 나옴 (공홈 site-header 와 같은 규칙)
// - 맨 위 80px 안에서는 늘 보임, 6px 넘게 움직였을 때만 방향을 판단(손 떨림·관성 무시)
// - 맨 위에 있을 때는 .top (모바일에서 투명)
// - 자동으로 하는 스크롤(진단 영역 자동 넘김 등)은 quietScroll() 로 알려 주면 머리줄을 건드리지 않음
let lastY = 0, quiet = false;

/** 코드가 직접 스크롤하기 바로 전에 부름: 그 스크롤로는 머리줄을 숨기거나 꺼내지 않음 */
export function quietScroll(): void { quiet = true; }

export function initHeader(): void {
  const hd = document.querySelector('header');
  if (!hd) return;
  lastY = scrollY;
  // 맨 위(스크롤 전)에서는 머리줄을 투명하게(.top) → 모바일에서 히어로 바탕이 화면 맨 위까지 이어짐 (styles.css)
  const atTop = (): void => { hd.classList.toggle('top', scrollY < 8); };
  atTop();
  addEventListener('scroll', () => {
    const y = scrollY;
    atTop();
    if (quiet) { quiet = false; lastY = y; return; }
    if (y < 80) hd.classList.remove('hide');
    else if (y - lastY > 6) hd.classList.add('hide');
    else if (lastY - y > 6) hd.classList.remove('hide');
    if (Math.abs(y - lastY) > 6 || y < 80) lastY = y;
  }, { passive: true });
}
