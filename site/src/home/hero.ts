// 홈 · 히어로(첫 화면): 제목 · 설명 · 신청 버튼 · 앱 화면 → 보고서 전환 · 숫자 3개
// 문구는 아래 HTML 을 고치면 돼요. 빌드할 때 그대로 페이지에 들어가요(검색 노출).
// 이 파일은 빌드 도구(Node)도 읽어요 → 파일 맨 바깥에서 document·window 를 쓰지 않아요.

/** 앱 화면 → 문서 스캔 전환 켜기·끄기 (2026.12.24: 공문서 디자인과 안 어울려 끔, 다음 주 회의에서 다시 정함).
 *  false: 앱 화면만 고정 / true: 스캔선이 지나가며 보고서로 바뀜. 이 값만 바꾸면 되돌아감 */
const SCAN: boolean = false;

export const heroHtml = (): string => `<section class="hz" data-view-end="view1">
<div class="wrap hero">
<div class="hl">
<span class="lab">바이브코딩 1:1 진단</span>
<h1>내가 만든 AI 앱·웹<br><mark>출시 전, 마지막 점검</mark><br>실무 개발자가 함께합니다</h1>
<p class="lead">Claude Code, Cursor, Lovable로 만든 서비스를<br>실제 운영 경험이 있는 개발자가 직접 확인합니다.<br>출시해도 되는지, 무엇부터 고칠지 보고서로&nbsp;알려&nbsp;드립니다.</p>
<div class="cta"><button class="btn" data-buy data-pixel="form2">110,000원에 진단 신청하기 <span aria-hidden="true">→</span></button></div>
<p class="fine">VAT 별도(결제 금액 121,000원), 운영사 노바링크</p>
</div>
<div class="rep${SCAN ? '' : ' still'}" id="heroScan">
<div class="hs-app" aria-hidden="true">
<img class="hs-w1" src="/hero-app-pilates.webp?v=2" srcset="/hero-app-pilates-2x.webp?v=2 2x" alt="" width="417" height="301" loading="lazy">
<img class="hs-w2" src="/hero-app-class.webp" srcset="/hero-app-class-2x.webp 2x" alt="" width="407" height="288" loading="lazy">
<img class="hs-m1" src="/hero-app-study.webp" srcset="/hero-app-study-2x.webp 2x" alt="" width="191" height="349" loading="lazy">
<img class="hs-m2" src="/hero-app-mbti.webp" srcset="/hero-app-mbti-2x.webp 2x" alt="" width="183" height="336" loading="lazy">
</div>
${SCAN ? `<div class="hs-doc">
<img class="hs-d1" src="/hero-report.webp" alt="진단 보고서 예시: 쇼츠 대본 자동 생성 앱 서비스 첫 장, 종합 판정 공개 가능" width="508" height="593" loading="lazy">
<img class="hs-d2" src="/hero-report-mbti.webp" alt="진단 보고서 예시: 연애 궁합 MBTI 웹 서비스 첫 장" width="430" height="502" loading="lazy">
<img class="hs-d3" src="/hero-report-2.webp" alt="진단 보고서 예시: 항목별 점검 결과" width="410" height="490" loading="lazy">
</div>
<div class="hs-line" aria-hidden="true"></div>
` : ''}</div>
</div>
<div class="wrap"><div class="stats">
<div><p class="sn">110,000<em>원</em></p><p class="sl">진단 비용</p><p class="sd">VAT 별도 · 결제 금액 121,000원</p></div>
<div><p class="sn">0<em>원</em></p><p class="sl">추가 계약 의무</p><p class="sd">진단만 받고 끝내도 됩니다</p></div>
<div><p class="sn">1<em>:</em>1</p><p class="sl">실무 개발자 직접 검토</p><p class="sd">자동 점검 도구가 놓치는 부분까지 사람이 봅니다</p></div>
</div></div>
</section>`;

/** 앱 화면 → 스캔선 → 보고서 전환 시작 (움직임은 styles.css 의 hs- 규칙, 한 번만 하고 보고서에서 멈춤)
 *  이미지를 다 받은 뒤 시작하고, 화면 밖에 있으면 멈춤. 휴대폰은 이 자리가 없어 아무것도 안 함 */
export function initHero(): void {
  if (!SCAN) return;
  const el = document.getElementById('heroScan');
  if (!el || !el.offsetWidth) return;
  // 가려진 보고서 이미지는 브라우저가 받기를 미루므로 여기서 바로 받게 함 (휴대폰은 위에서 끝나 안 받음)
  const imgs = [...el.querySelectorAll('img')].map(i => { i.loading = 'eager'; return i.decode().catch(() => undefined); });
  const wait = new Promise(r => setTimeout(r, 4000));
  void Promise.race([Promise.all(imgs), wait]).then(() => el.classList.add('play'));
  new IntersectionObserver(([e]) => el.classList.toggle('off', !e.isIntersecting)).observe(el);
}
