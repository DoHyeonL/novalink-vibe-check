// 시작점: 클릭·키보드 이벤트를 한 곳에서 받아 화면별 동작으로 나눠요.
// 버튼은 data-route(화면 이동) · data-scroll(홈 섹션으로) · data-buy(진단 신청) · data-open(프로젝트 열기) · data-tab(마이페이지 탭) · data-act(그 밖의 동작)
import { be, S, startMe } from './store';
import { initHeader } from './lib/header';
import { modal, ui, go, render, openDetail, closeDetail } from './router';
import { SUPABASE_SQL } from './shared/data';
import { initHomeEvents } from './home/home';
import { reducedMotion } from './lib/util';
import { leave, mustAsk, discard, mailForm } from './pages/mypage';
import { EXPIRED } from './api/backend';
import { captureVisit } from './lib/visit';
import { initPixel, loadPixel, pixelClick } from './lib/pixel';

captureVisit(); // 유입 경로 (진단 신청 때 같이 보냄 → 구글 시트)
initPixel(); // 메타 픽셀 (운영 도메인에서만)
initHomeEvents(); // 홈 스크롤·화면 크기 이벤트 (홈 섹션 HTML·하단 사업자 정보는 빌드 때 미리 들어가요)

/** 노바링크 카카오톡 채널 1:1 상담 (공홈과 같은 채널) */
const KAKAO_CHAT = 'https://pf.kakao.com/_xmZLmX/chat';

/** data-act 이름별 동작 */
const ACTS: Record<string, (t: HTMLElement) => void> = {
  // 휴대폰(터치 화면)은 바로 전화 걸기, PC는 번호를 보여 줌
  qtel: t => { if (matchMedia('(pointer: coarse)').matches) location.href = 'tel:07075370823'; else inquiryMsg(t.dataset.act!); },
  qkakao: () => { window.open(KAKAO_CHAT, '_blank', 'noopener'); },
  // 메일 앱이 없는 PC 에서는 mailto 가 아무 일도 안 해서, 사이트 안 문의 양식으로 보냄
  qmail() { mailForm(); },
  async logout() {
    await be.logout();
    S.user = null; S.projects = []; S.admin = []; S.adminOne = null;
    ui.sel = null; ui.adSel = null; ui.tab = 'projects';
    go('home');
  },
  // 「← 진단 프로젝트 내역」: 열 때 남긴 기록 칸이 있으면 브라우저 뒤로 가기와 같게 (popstate 가 목록으로)
  back() { if (!closeDetail()) { ui.sel = null; render(); } },
  toProject() { ui.tab = 'projects'; go('mypage'); },
  close() { modal.innerHTML = ''; },
  retry(t) { (t as HTMLButtonElement).disabled = true; void render(); },
  copySql(t) {
    const done = (m: string) => { t.textContent = m; setTimeout(() => (t.textContent = '복사'), 2000); };
    // 복사가 막힌 브라우저면 직접 고를 수 있게 안내
    (navigator.clipboard ? navigator.clipboard.writeText(SUPABASE_SQL) : Promise.reject()).then(() => done('복사했어요'), () => done('직접 선택해 복사해 주세요'));
  },
};

function inquiryMsg(a: string): void {
  const m = {
    qtel: '전화 문의: 070-7537-0823 (평일 운영 시간에 연결됩니다)',
  }[a];
  document.getElementById('qmsg')!.innerHTML = `<p class="ok">${m}</p>`;
}


document.addEventListener('click', e => {
  const t = (e.target as Element).closest<HTMLElement>('[data-route],[data-scroll],[data-buy],[data-act],[data-open],[data-tab]');
  if (!t) return;
  const d = t.dataset;
  if (d.pixel) pixelClick(d.pixel);
  // 자료 보내기에 적던 내용이 있거나 ZIP 을 올리는 중이면 다른 화면으로 가기 전에 한 번 묻기 (폼 안의 버튼은 제외)
  const leaves = d.route || d.scroll || t.hasAttribute('data-buy') || d.open || d.tab || d.act === 'back' || d.act === 'logout';
  if (leaves && !t.closest('#ff') && mustAsk()) return leave(() => run(t));
  run(t);
});

/** 버튼 동작 */
function run(t: HTMLElement): void {
  const d = t.dataset;
  if (d.route) {
    if (d.route === 'mypage') { ui.sel = null; ui.tab = 'projects'; }
    if (d.route === 'admin') ui.adSel = null; // 상단 "관리자님"을 누르면 목록으로
    go(d.route);
  } else if (d.scroll) {
    const id = d.scroll;
    const s = () => document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
    if ((location.hash.slice(1) || 'home') !== 'home') { go('home'); setTimeout(s, 50); }
    else s();
  } else if (t.hasAttribute('data-buy')) go('checkout');
  else if (d.open) { ui.sel = d.open; openDetail(); void render().then(() => window.scrollTo(0, 0)); }
  else if (d.tab) { ui.tab = d.tab; ui.sel = null; render(); }
  else ACTS[d.act!]?.(t);
}

document.addEventListener('keydown', e => { // 신청·결제를 보내는 중인 창(data-lock)은 Esc 로 닫지 않음 → 끝난 줄 알고 다시 누르지 않게
  if (e.key === 'Escape' && modal.innerHTML && !modal.querySelector('[data-lock]')) modal.innerHTML = ''; });

// 브라우저 뒤로 가기도 같은 확인. 머무르기로 하면 주소를 되돌림
/** 지금 화면 주소. 홈은 #home 이 지워지므로 '' 와 같게 봄 */
const hashNow = () => (location.hash === '#home' ? '' : location.hash);
let here = hashNow(), back = false;
addEventListener('hashchange', () => {
  if (back) { back = false; return; }
  if (mustAsk()) {
    const to = location.hash;
    back = true;
    location.hash = here || 'home'; // 묻는 동안은 지금 화면 그대로
    leave(() => (location.hash = to));
    return;
  }
  here = hashNow();
  void render();
});
// 상세 화면에서 뒤로 가기: 주소는 그대로고 열 때 남긴 기록 칸(router.ts openDetail)만 빠짐 → 목록으로.
// 주소가 바뀌는 뒤로 가기는 위 hashchange 가 처리 (popstate 가 먼저 오므로 here 와 비교해 구분)
addEventListener('popstate', () => {
  // back: 위 hashchange 가 "머무르기"로 주소를 되돌리는 중. 되돌리기도 popstate 를 보내서, 무시하지 않으면 확인 창이 두 번 떴어요
  if (back || hashNow() !== here || history.state?.detail || !(ui.sel || ui.adSel)) return;
  if (mustAsk()) {
    // 자료를 적던 중이면 일단 머무르고(기록 칸 다시 남김) 물어본 뒤 나가기로 하면 목록으로
    history.pushState({ detail: 1 }, '', location.href);
    leave(() => { discard(); history.back(); });
    return;
  }
  modal.innerHTML = '';
  ui.sel = null; ui.adSel = null;
  void render().then(() => window.scrollTo(0, 0));
});
// 로그인이 끝난 채로 서버를 부르면(세션 만료·다른 기기에서 비밀번호 변경) 로그인 화면으로. 다시 로그인하면 보던 화면으로 돌아옴
addEventListener(EXPIRED, () => {
  if (!S.user) return; // 이미 로그아웃 상태로 처리함
  S.user = null; S.projects = []; S.admin = []; S.adminOne = null;
  discard(); // 적던 자료·올리던 ZIP 은 이어 갈 수 없으니 묻지 않고 넘어감
  ui.after = location.hash.slice(1) || 'mypage';
  ui.expired = true;
  go('login');
});
// 로그인 상태부터 확인한 뒤 첫 화면을 그림 (서버 쿠키 → 회원 정보. 탭을 닫았다 다시 열었으면 로그아웃, store.ts startMe)
initHeader();
startMe().then(render).then(loadPixel);
