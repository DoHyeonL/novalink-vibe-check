// 홈 화면 그리기: 미리 넣은 섹션 HTML 을 쓰고(검색 노출용, sections.ts) 섹션별 동작을 연결해요
import { AREAS } from '../shared/data';
import { view, HOME_HTML } from '../router';
import { $ } from '../lib/util';
import { initHero } from './hero';
import { fillMarquee, initSelfCheckEvents } from './self-check';
import { fitAreas, goToArea, updateAreas, initDoor, startAreasAuto, initAreasEvents } from './areas';
import { drawAreasBg } from './areas-bg';
import { initReport } from './report';
import { initProcess } from './process';
import { initAbout } from './about';
import { initFaq } from './faq';
import { initFloatingCta } from './floating-cta';
import { initPixelViews } from '../lib/pixel';

let first = true;

export function home(): void {
  // 처음 열 때만 미리 들어간 홈을 그대로 쓰고, 그 뒤로는 매번 새로 넣기
  // (홈에서 로고·로그아웃을 누르면 다시 불리는데, 그대로 두면 클릭 동작이 겹쳐 붙어 FAQ가 열렸다 바로 닫힘)
  if (!first || !document.getElementById('scope')) view.innerHTML = HOME_HTML;
  first = false;

  initHero();        // 히어로: 앱 화면이 스캔선을 지나 보고서로 바뀜

  // 셀프체크: 흐르는 문구 줄을 화면 폭만큼 채움 (글꼴을 받으면 폭이 바뀌어 한 번 더)
  fillMarquee();
  if (document.fonts) document.fonts.ready.then(fillMarquee);

  // 진단 영역: 알약 누르기 · 스크롤 연출 · 배경 · 2초 자동 넘김
  $('scope').style.setProperty('--k', String(AREAS.length - 1));
  $('scPills').addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-area]');
    if (b) goToArea(+b.dataset.area!);
  });
  fitAreas();
  updateAreas();
  drawAreasBg();
  startAreasAuto();

  initReport();
  initDoor();        // 휴대폰: 다크 섹션 한 번 펼치기 (initReport 뒤)
  initProcess();      // 결과물: 쪽 넘김 · 샘플 보고서 크게 보기
  initAbout();       // 운영사: 약속 박스 세 개 차례로 나타남
  initFaq();         // FAQ: 답 열고 닫기
  initFloatingCta(); // 떠 있는 신청 버튼
  initPixelViews();  // 광고 픽셀: 구간 끝까지 봤는지
}

/** 스크롤·화면 크기 이벤트 (사이트를 열 때 한 번, main.ts) */
export function initHomeEvents(): void {
  initAreasEvents();
  initSelfCheckEvents();
}
