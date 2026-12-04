// 시작점: 클릭·키보드 이벤트를 한 곳에서 받아 화면별 동작으로 나눠요.
// 버튼은 data-route(화면 이동) · data-scroll(홈 섹션으로) · data-buy(진단 신청) · data-open(프로젝트 열기) · data-tab(마이페이지 탭) · data-act(그 밖의 동작)
import { be, S, loadMe } from './store';
import { modal, ui, go, render } from './router';
import { SUPABASE_SQL } from './data';
import { initScrollFx } from './scope';
import { reducedMotion } from './util';

initScrollFx(); // 하단 사업자 정보 줄은 빌드 때 HTML에 미리 들어가요(src/biz.ts)

/** 노바링크 카카오톡 채널 1:1 상담 (공홈과 같은 채널) */
const KAKAO_CHAT = 'https://pf.kakao.com/_xmZLmX/chat';

/** data-act 이름별 동작 */
const ACTS: Record<string, (t: HTMLElement) => void> = {
  // 휴대폰(터치 화면)은 바로 전화 걸기, PC는 번호를 보여 줌
  qtel: t => { if (matchMedia('(pointer: coarse)').matches) location.href = 'tel:07075370823'; else inquiryMsg(t.dataset.act!); },
  qkakao: () => { window.open(KAKAO_CHAT, '_blank', 'noopener'); },
  qmail() { location.href = 'mailto:connect@novalink.co.kr'; },
  async logout() {
    await be.logout();
    S.user = null; S.projects = []; S.admin = [];
    ui.sel = null; ui.adSel = null; ui.tab = 'projects';
    go('home');
  },
  back() { ui.sel = null; render(); },
  toProject() { ui.tab = 'projects'; go('mypage'); },
  close() { modal.innerHTML = ''; },
  copySql(t) { navigator.clipboard?.writeText(SUPABASE_SQL).then(() => { t.textContent = '복사했어요'; setTimeout(() => (t.textContent = '복사'), 1600); }); },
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
  else if (d.open) { ui.sel = d.open; render(); window.scrollTo(0, 0); }
  else if (d.tab) { ui.tab = d.tab; ui.sel = null; render(); }
  else ACTS[d.act!]?.(t);
});

document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.innerHTML) modal.innerHTML = ''; });

addEventListener('hashchange', () => void render());
// 로그인 상태부터 확인한 뒤 첫 화면을 그림 (서버 쿠키 → 회원 정보)
loadMe().then(render);
