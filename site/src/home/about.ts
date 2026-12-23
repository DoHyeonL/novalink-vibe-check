// 홈 · 운영사: 노바링크 소개 + 맡긴 코드·정보를 다루는 3단계 약속
// 문구는 아래 HTML 을 고치면 돼요. 빌드할 때 그대로 페이지에 들어가요(검색 노출).
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.

export const aboutHtml = (): string => `<section class="band alt" id="about" data-view-end="view3">
<div class="wrap head">
<span class="lab">맡겨 주신 코드, 이렇게 다뤄요</span>
<h2 class="t">실제 서비스를 만들고 운영하는<br><span class="t2">실무 개발팀이 함께 진단합니다.</span></h2>
<p class="lead">필요한 만큼만 보고, 끝나면 남기지 않습니다.<br>노바링크의 원칙입니다.</p>
</div>
<div class="wrap"><ol class="cv"><li class="vs-st"><span class="vs-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><rect x="4" y="17" width="16" height="4" rx="1.5"/></svg></span><h3>코드를 받을 때</h3><ul><li><b>코드는 읽기만 해요</b><span>진단에 필요한 권한만 받고, 코드를 고치거나 올리지 않아요.</span></li><li><b>원하면 NDA(비밀유지 약속)부터 맺어요</b><span>진단을 시작하기 전에 비밀유지 동의서를 먼저 써요.</span></li></ul></li><li class="vs-st"><span class="vs-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg></span><h3>진단하는 동안</h3><ul><li><b>진단과 후속 작업에만 써요</b><span>받은 코드와 정보는 다른 곳에 쓰지 않아요.</span></li><li><b>운영 중인 서비스는 건드리지 않아요</b><span>실제 서비스와 고객 데이터에는 손대지 않아요.</span></li></ul></li><li class="vs-st"><span class="vs-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg></span><h3>진단이 끝나면</h3><ul><li><b>열어 준 권한을 닫는 방법을 알려 드려요</b><span>보고서와 함께 초대 해제 방법을 안내해요.</span></li><li><b>180일이 지나면 자료를 지워요</b><span>보고서를 전달하고 180일이 지나면 코드와 접근 정보를 파기해요.</span></li></ul></li></ol></div>
</section>`;

/** 약속 박스 세 개: 화면에 들어오면 왼쪽부터 차례로 위에서 내려오며 나타남(한 번만). JS 가 없으면 그냥 보임 */
export function initAbout(): void {
  const cv = document.querySelector<HTMLElement>('#about .cv');
  if (!cv || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  cv.querySelectorAll<HTMLElement>(':scope > li').forEach((li, i) => li.style.setProperty('--i', String(i)));
  const sec = cv.closest<HTMLElement>('#about');
  cv.classList.add('cv-anim');
  sec?.classList.add('ab-anim'); // 바탕 파랑 빛도 함께 밝아짐
  const io = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting)) return;
    cv.classList.add('cv-in');
    sec?.classList.add('ab-in');
    io.disconnect();
  }, { threshold: 0.25 });
  io.observe(cv);
}
