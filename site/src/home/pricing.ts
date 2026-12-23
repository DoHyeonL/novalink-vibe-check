// 홈 · 가격(안심가격서비스): 정찰가 박스 + 따로 견적 받는 작업 목록
// 문구는 아래 HTML 을 고치면 돼요. 빌드할 때 그대로 페이지에 들어가요(검색 노출).
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.

export const pricingHtml = (): string => `<section class="band">
<div class="wrap head">
<span class="lab">진단만, 깔끔하게</span>
<h2 class="t">노바링크 바이브코딩 진단은<br><span class="t2">추가 요금 없는 안심 정찰제입니다.</span></h2>
<p class="lead">처음부터 다시 만들자고 하지 않습니다.<br>진단만 받아도 되고, 고칠 부분만 골라&nbsp;맡겨도&nbsp;됩니다.</p>
</div>
<div class="wrap">
<div class="duo" id="price">
<div class="d-main">
<p class="d-k">견적 없이 바로 결제하는 정찰가</p>
<p class="pb-v">110,000<span>원</span><small>VAT 별도 · 결제 금액 121,000원</small></p>
<p class="pb-s">개발 계약 없이 진단만 받을 수 있습니다. 고치는 비용이 가장 적게 드는 때는 출시 전입니다.</p>
<ul class="d-inc"><li>실무 개발자 1:1 직접 검토</li><li>진단 보고서</li><li>마이페이지 진행 확인</li></ul>
<button class="btn" data-buy data-pixel="form2">진단 신청하기</button>
</div>
<div class="d-opt">
<h3>이후 견적은,<br>필요한 경우에만 진행 가능합니다</h3>
<ul class="d-list"><li>결제 연동</li><li>회원 인증</li><li>데이터 권한 설정</li><li>관리자 페이지</li><li>API 키 관리</li><li>자동 백업</li><li>에러 모니터링</li><li>서버 배포</li><li>도메인 연결</li><li>앱 마켓 출시</li></ul>
</div>
</div>
</div>
</section>`;
