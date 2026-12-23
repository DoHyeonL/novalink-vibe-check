// 홈 · 셀프체크: 고객이 실제로 문의한 고민 문장이 흐르는 줄. 읽는 사람이 "나도 해당되나" 스스로 점검하게 하는 섹션(체크 기능은 없음)
// 줄을 화면 폭만큼 채우는 동작은 아래 fillMarquee
// 문구는 아래 HTML 을 고치면 돼요. 빌드할 때 그대로 페이지에 들어가요(검색 노출).
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.

export const selfCheckHtml = (): string => `<section class="band alt sc-blue">
<div class="wrap head">
<span class="lab">잠깐, 이 중에 내 얘기도 있나요?</span>
<h2 class="t">화면은 잘 돌아가는데,<br><span class="t2">왜 출시만 하면 문제가 생길까요?</span></h2>
</div>
<div class="mq" aria-label="실제로 받은 문의">
<div class="row"><span class="q">“하나 고치면 다른 데가 깨져요.”</span><span class="q hl">“PG 결제 연결이 안 돼요.”</span><span class="q">“비밀번호 암호화가 작동을 안 해요.”</span><span class="q">“로컬에선 되는데 배포만 하면 에러가 나요.”</span><span class="q">“API 키가 코드에 그대로 있다는데, 괜찮은 건가요?”</span><span aria-hidden="true" class="q">“하나 고치면 다른 데가 깨져요.”</span><span aria-hidden="true" class="q hl">“PG 결제 연결이 안 돼요.”</span><span aria-hidden="true" class="q">“비밀번호 암호화가 작동을 안 해요.”</span><span aria-hidden="true" class="q">“로컬에선 되는데 배포만 하면 에러가 나요.”</span><span aria-hidden="true" class="q">“API 키가 코드에 그대로 있다는데, 괜찮은 건가요?”</span></div>
<div class="row rev"><span class="q hl">“개인정보보호법을 하나도 모르는데, 이대로 회원 받아도 되나요?”</span><span class="q">“결제는 됐는데 주문 내역이 안 남아요.”</span><span class="q">“Supabase 보안 경고가 계속 떠요.”</span><span class="q">“AI가 고쳤다는데 같은 에러가 또 나요.”</span><span class="q">“관리자 페이지 주소만 알면 아무나 들어와요.”</span><span aria-hidden="true" class="q hl">“개인정보보호법을 하나도 모르는데, 이대로 회원 받아도 되나요?”</span><span aria-hidden="true" class="q">“결제는 됐는데 주문 내역이 안 남아요.”</span><span aria-hidden="true" class="q">“Supabase 보안 경고가 계속 떠요.”</span><span aria-hidden="true" class="q">“AI가 고쳤다는데 같은 에러가 또 나요.”</span><span aria-hidden="true" class="q">“관리자 페이지 주소만 알면 아무나 들어와요.”</span></div>
<div class="row slow"><span class="q">“카카오 로그인 붙이다가 막혔어요.”</span><span class="q">“사용자 몇 명만 들어와도 느려져요.”</span><span class="q hl">“서버 비용이 갑자기 몇 배로 나왔어요.”</span><span class="q">“앱스토어 심사에서 계속 반려돼요.”</span><span class="q">“회원이 탈퇴하면 데이터를 어떻게 지워야 하나요?”</span><span aria-hidden="true" class="q">“카카오 로그인 붙이다가 막혔어요.”</span><span aria-hidden="true" class="q">“사용자 몇 명만 들어와도 느려져요.”</span><span aria-hidden="true" class="q hl">“서버 비용이 갑자기 몇 배로 나왔어요.”</span><span aria-hidden="true" class="q">“앱스토어 심사에서 계속 반려돼요.”</span><span aria-hidden="true" class="q">“회원이 탈퇴하면 데이터를 어떻게 지워야 하나요?”</span></div>
</div>
<div class="wrap"><div class="close"><p><b>이 중 하나라도 마음에 걸린다면</b><br>고객이 먼저 발견하기 전에, 실무 개발자가 먼저 찾아 드립니다.</p><button class="btn" data-buy data-pixel="form2">내 서비스도 확인받기</button></div></div>
</section>`;

// 흐르는 문구 줄 채우기: 원래 문구(aria-hidden 아닌 것)를 화면 폭 이상이 될 때까지 반복 → 그 묶음을 한 번 더 붙임.
// 반복분은 aria-hidden(화면 읽기 프로그램은 한 번만 읽음). 속도: 기본 40px/초, .rev 35, .slow 30
export function fillMarquee(): void {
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

/** 화면 크기가 바뀌면 다시 채움 (사이트를 열 때 한 번, main.ts) */
export function initSelfCheckEvents(): void {
  let t = 0, w = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === w) return; // 휴대폰 주소창이 접힐 때(높이만 바뀜) 문구 줄이 처음부터 다시 흐르지 않게
    w = innerWidth;
    clearTimeout(t); t = window.setTimeout(fillMarquee, 200);
  });
}
