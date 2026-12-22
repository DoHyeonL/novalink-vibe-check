// 홈(랜딩) 섹션 순서. 섹션 하나 = 파일 하나 (문구는 각 파일에서 고쳐요)
// 빌드할 때(vite.config.ts) 이 HTML 을 <main id="view"> 에 미리 넣어요 → JS 를 실행하지 않는 검색 수집기도 홈 내용을 읽어요
// 화면을 그릴 때는 이 함수를 쓰지 않고 미리 넣은 HTML 을 그대로 씀(router.ts HOME_HTML) → 문구가 JS 에 두 번 실리지 않음
import { heroHtml } from './hero';
import { selfCheckHtml } from './self-check';
import { areasHtml } from './areas';
import { reportHtml } from './report';
import { aboutHtml } from './about';
import { pricingHtml } from './pricing';
import { processHtml } from './process';
import { faqHtml } from './faq';
import { finalCtaHtml } from './final-cta';
import { floatingCtaHtml } from './floating-cta';

export const homeHtml = (): string =>
  '\n' +
  [
    heroHtml(),      // 히어로
    selfCheckHtml(), // 셀프체크 (실제 문의 사례)
    areasHtml(),     // 진단 영역 (실무 개발자가 보는 것)
    reportHtml(),    // 결과물 (샘플 보고서)
    aboutHtml(),     // 운영사
    pricingHtml(),   // 가격
    processHtml(),   // 진행 과정
    faqHtml(),       // FAQ
    finalCtaHtml(),  // 마지막 신청
  ].join('\n\n') +
  '\n' + floatingCtaHtml() + '\n'; // 떠 있는 신청 버튼
