// 홈 · 마지막 신청: 페이지 끝 어두운 신청 섹션
// 문구는 아래 HTML 을 고치면 돼요. 빌드할 때 그대로 페이지에 들어가요(검색 노출).
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.

export const finalCtaHtml = (): string => `<section class="band inv fin">
<div class="wrap head center">
<span class="lab">첫 고객을 받기 전에</span>
<h2 class="t">직접 만든 서비스,<br><span class="t2">이제 실제 고객에게 보여줄 차례입니다.</span></h2>
<p class="lead">출시 전 마지막 확인, 실무 개발자에게 맡기세요.</p>
<div class="cta" style="justify-content:center"><button class="btn two" data-buy><span>110,000원으로</span> <span>출시 전 진단 신청하기</span></button></div>
<p class="fine">VAT 별도(결제 금액 121,000원) · 진단만 받아도 됩니다</p>
</div>
</section>`;
