// 화면 전환 (해시 라우팅: #login, #mypage …) 과 상단 계정 영역
import { me } from './store';
import { esc, $ } from './util';
import { home } from './pages/home';
import { login, signup } from './pages/auth';
import { checkout } from './pages/checkout';
import { mypage } from './pages/mypage';
import { POLICY, policy } from './pages/policy';

export const view = $('view');
export const modal = $('modal');

/** 화면 사이에서 공유하는 상태 */
export const ui = {
  /** 로그인 후 돌아갈 화면 */
  after: null as string | null,
  /** 마이페이지에서 연 프로젝트 id */
  sel: null as string | null,
  /** 마이페이지 탭 */
  tab: 'projects',
  /** 상담 예약 폼 열림 */
  rsv: false,
};

export const go = (r: string): void => {
  if (location.hash === '#' + r) render();
  else location.hash = r;
  window.scrollTo(0, 0);
};

/** 로그인이 필요한 화면: 안 돼 있으면 로그인으로 보내고 false */
export const need = (r: string): boolean => {
  if (!me()) {
    ui.after = r;
    go('login');
    return false;
  }
  return true;
};

export function header(): void {
  const u = me();
  const icon = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';
  $('acct').innerHTML = u
    ? `<div class="um"><button class="um-btn" data-act="umenu" aria-haspopup="menu" aria-expanded="false">${esc(u.name)}님${icon}</button><div class="um-list" role="menu" hidden><button role="menuitem" data-route="mypage">마이페이지</button><button role="menuitem" data-act="logout">로그아웃</button></div></div>`
    : `<button data-route="login">로그인</button><button class="ico" data-route="mypage" aria-label="마이페이지">${icon}</button>`;
}

const PAGES: Record<string, () => void> = { home, login, signup, checkout, mypage };

export function render(): void {
  const r = location.hash.slice(1) || 'home';
  modal.innerHTML = '';
  header();
  if (POLICY[r]) {
    policy(r);
    return;
  }
  (PAGES[r] || home)();
}
