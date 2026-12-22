// 홈 · 히어로(첫 화면): 제목 · 설명 · 신청 버튼 · 보고서 이미지 · 숫자 3개
// 문구는 아래 HTML 을 고치면 돼요. 빌드할 때 그대로 페이지에 들어가요(검색 노출).
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.

export const heroHtml = (): string => `<section class="hz">
<div class="wrap hero">
<div class="hl">
<span class="lab">AI로 다 만들었는데, 이대로 올려도 될까요?</span>
<h1>AI로 만든 웹·앱,<br><mark>출시 전에 실무 개발자가</mark><br>진단해 드립니다.</h1>
<p class="lead">Claude Code, Cursor, Lovable로 만든 서비스를<br>실제 운영 경험이 있는 개발자가 직접 확인합니다.<br>출시해도 되는지, 무엇부터 고칠지 보고서로 알려 드립니다.</p>
<div class="cta"><button class="btn" data-buy>110,000원에 진단 신청하기 <span aria-hidden="true">→</span></button></div>
<p class="fine">VAT 별도(결제 금액 121,000원), 운영사 노바링크</p>
</div>
<div class="rep"><img class="rep-in rep-l" src="/hero-report.webp" alt="진단 보고서 예시 1쪽: 쇼츠 대본 자동 생성 앱 서비스, 종합 판정 공개 가능" width="470" height="534" style="position:absolute;left:0;top:0;width:82.75%;height:auto;filter:drop-shadow(0 18px 40px rgba(20,40,90,.12))"><img class="rep-in rep-r" src="/hero-report-mbti.webp" alt="진단 보고서 예시 1쪽: 연애 궁합 MBTI 웹 서비스" width="470" height="534" decoding="async" style="position:absolute;left:35%;top:-8%;width:70%;height:auto;filter:drop-shadow(0 18px 40px rgba(20,40,90,.14))"><img class="rep-in rep-u" src="/hero-report-2.webp" alt="진단 보고서 예시 2쪽: 항목별 결과" width="410" height="466" style="position:absolute;left:27.82%;top:19.79%;width:72.18%;height:auto;filter:drop-shadow(0 2px 6px rgba(16,24,40,.08)) drop-shadow(0 24px 48px rgba(20,40,90,.18))"></div>
</div>
<div class="wrap"><div class="stats">
<div><p class="sn">110,000<em>원</em></p><p class="sl">진단 비용</p><p class="sd">VAT 별도 · 결제 금액 121,000원</p></div>
<div><p class="sn">0<em>원</em></p><p class="sl"><span class="pc-only">추가 계약 의무</span><span class="m-only">추가 계약 없음</span></p><p class="sd">진단만 받고 끝내도 됩니다</p></div>
<div><p class="sn">1<em>:</em>1</p><p class="sl"><span class="pc-only">실무 개발자 직접 검토</span><span class="m-only">1:1 직접 검토</span></p><p class="sd">자동 점검 도구가 놓치는 부분까지 사람이 봅니다</p></div>
</div></div>
</section>`;
