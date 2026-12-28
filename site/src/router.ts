// 화면 전환 (주소: /login, /mypage … lib/route.ts) 과 상단 계정 영역
import { S, be, me, startMe } from './store';
import { esc, $ } from './lib/util';
import { entry, restore } from './lib/scroll-pos';
import { route, urlOf } from './lib/route';
import { home } from './home/home';
import { login, signup, find, findEmail } from './pages/auth';
import { checkout, payDone, payFail } from './pages/checkout';
import { mypage } from './pages/mypage';
import { POLICY, policy } from './pages/policy';

export const view = $('view');
export const modal = $('modal');
/** 빌드 때 미리 넣은 홈 마크업 (다른 화면에 갔다가 홈으로 돌아올 때 다시 씀) */
export const HOME_HTML = view.innerHTML;

/** 화면 가운데 확인 창 (브라우저 기본 confirm 대신). 제목·설명·버튼 둘. 확인이면 true
    Esc·바깥 누르기·취소 버튼은 false. 열릴 때 취소 버튼에 초점(실수로 Enter 눌러 나가지 않게) */
/** 창 바깥(어두운 배경)을 눌렀을 때만 닫기. 누르기 시작한 곳도 바깥이어야 함:
    입력 칸에서 글자를 끌어 선택하다 바깥에서 손을 떼면 브라우저는 바깥 클릭으로 보내서, 적던 창이 갑자기 닫혔어요 */
export function onBackdrop(bg: HTMLElement, close: () => void): void {
  let downOnBg = false;
  bg.addEventListener('pointerdown', e => { downOnBg = e.target === bg; });
  bg.addEventListener('click', e => { if (e.target === bg && downOnBg) close(); downOnBg = false; });
}

/** cancel 을 비우면 버튼 하나짜리 알림 창 */
export function ask(title: string, desc: string, ok: string, cancel: string): Promise<boolean> {
  return new Promise(done => {
    const before = document.activeElement as HTMLElement | null;
    modal.innerHTML = `<div class="modal ask" role="alertdialog" aria-modal="true" aria-labelledby="askT" aria-describedby="askD"><div>
      <h3 id="askT">${esc(title)}</h3><p id="askD">${esc(desc)}</p>
      <div class="ask-b">${cancel ? `<button type="button" class="btn ghost" data-ask="0">${esc(cancel)}</button>` : ''}<button type="button" class="btn" data-ask="1">${esc(ok)}</button></div></div></div>`;
    const box = modal.firstElementChild as HTMLElement;
    const end = (v: boolean) => { removeEventListener('keydown', key, true); modal.innerHTML = ''; before?.focus?.({ preventScroll: true }); done(v); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); end(false); }
      else if (e.key === 'Tab') { // 창 안에서만 초점 이동
        const b = [...box.querySelectorAll<HTMLElement>('button')], i = b.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus();
      }
    };
    addEventListener('keydown', key, true);
    onBackdrop(box, () => end(false));
    box.addEventListener('click', e => {
      const b = (e.target as Element).closest<HTMLElement>('[data-ask]');
      if (b) end(b.dataset.ask === '1');
    });
    box.querySelector<HTMLElement>(cancel ? '[data-ask="0"]' : '[data-ask="1"]')!.focus();
  });
}

/** 화면 사이에서 공유하는 상태 */
export const ui = {
  /** 로그인 후 돌아갈 화면 */
  after: null as string | null,
  /** 로그인이 끝나 로그인 화면으로 보냈으면 true (로그인 화면이 안내 한 줄) */
  expired: false,
  /** 마이페이지에서 연 프로젝트 id */
  sel: null as string | null,
  /** 마이페이지 탭 */
  tab: 'projects',
  /** 관리자: 연 신청 id, 목록 필터 */
  adSel: null as string | null,
  adTab: 'paid',
};

/** 다음 화면을 다 그린 뒤 맨 위로 (먼저 올리면 데이터를 받는 동안 이전 화면의 맨 위가 잠깐 보임) */
let toTop = false;
/** 지금 그려진 화면 이름 (main.ts 가 뒤로 가기에서 주소가 바뀌었는지 볼 때) */
export const nav = { here: route() };
export const go = (r: string): void => {
  toTop = true;
  if (route() !== r) history.pushState(null, '', urlOf(r));
  nav.here = r;
  void render();
};
/** 지금 화면을 기록에서 바꿔 끼움 (로그인·가입 화면처럼 뒤로 가기로 돌아오면 안 되는 화면에서 나갈 때) */
export const goReplace = (r: string): void => {
  toTop = true;
  if (route() !== r) history.replaceState(null, '', urlOf(r));
  nav.here = r;
  void render();
};

/* 상세 화면(마이페이지 프로젝트·관리자 신청)은 주소가 같아서 그냥 열면 브라우저 기록에 안 남아요.
   그래서 뒤로 가기를 누르면 목록이 아니라 그 전 화면(로그인 등)으로 가 버렸어요.
   열 때 기록에 한 칸 남기고(openDetail), 뒤로 가기가 그 칸을 지우면 main.ts popstate 가 목록으로 되돌려요 */
export const openDetail = (): void => { if (!history.state?.detail) history.pushState({ detail: 1 }, '', location.href); };
/** 화면 안 「← 목록」 버튼: 기록에 남긴 칸이 있으면 브라우저 뒤로 가기와 똑같이 (true). 없으면 false → 직접 닫기 */
export const closeDetail = (): boolean => {
  if (!history.state?.detail) return false;
  history.back();
  return true;
};

/** 서버에서 받아 오지 못했을 때 (빈 목록과 헷갈리지 않게). 「다시 시도」는 main.ts ACTS.retry */
export const loadFailed = (): string =>
  '<h1 style="font-size:28px">불러오지 못했습니다</h1><p role="alert" style="color:var(--mut);margin-top:8px">연결이 원활하지 않습니다. 잠시 후 다시 시도해 주세요.</p><button type="button" class="btn" style="margin-top:24px" data-act="retry">다시 시도</button>';

/** 로그인이 필요한 화면: 안 돼 있으면 로그인으로 보내고 false.
   그 화면(/checkout 등)을 기록에서 로그인으로 바꿔 끼움 — 쌓으면 뒤로 가기가 그 화면으로 돌아가 다시 로그인으로 보내서 빠져나갈 수 없었어요 */
export const need = (r: string): boolean => {
  if (!me() && S.meFail) { // 로그인했는지 확인을 못 함 → 로그인 화면으로 보내지 않고 다시 시도
    view.innerHTML = `<div class="auth">${loadFailed()}</div>`;
    return false;
  }
  if (!me()) {
    ui.after = r;
    goReplace('login');
    return false;
  }
  return true;
};

export function header(): void {
  const u = me();
  const icon = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';
  // 로그인: [이름님 + 아이콘 → 마이페이지] [로그아웃]  /  로그아웃 상태: [로그인 + 아이콘 → 로그인]
  // 관리자: 이름 옆에 「관리자」 표시, 진단 신청 버튼은 숨김(관리자 계정은 신청하지 않음, styles.css .is-admin)
  document.documentElement.classList.toggle('is-admin', !!u?.admin);
  $('acct').innerHTML = u
    ? `<button class="um-btn" data-route="${u.admin ? 'admin' : 'mypage'}" aria-label="${u.admin ? '신청 관리' : '마이페이지'}">${u.admin ? '<span class="um-role">관리자</span>' : ''}<span class="um-name">${u.admin ? '노바링크' : esc(u.name)}님</span>${icon}</button><button data-act="logout">로그아웃</button>`
    : `<button class="um-btn" data-route="login" aria-label="로그인"><span class="um-name">로그인</span>${icon}</button>`;
}

// 관리자 화면 코드는 관리자가 들어갈 때만 따로 받아요 (일반 방문자는 안 받음)
// 배포 전에 열어 둔 탭은 예전 관리자 파일 이름을 기억해서(배포하면 사라짐) 못 받아요 → 한 번만 새로고침해 새 화면을 받음
const admin = () => {
  import('./pages/admin').then(m => { sessionStorage.removeItem('adminReload'); m.admin(); }, () => {
    if (sessionStorage.getItem('adminReload')) return;
    sessionStorage.setItem('adminReload', '1');
    location.reload();
  });
};

const PAGES: Record<string, () => void> = { home, login, signup, find, 'find-email': findEmail, checkout, 'pay-done': payDone, 'pay-fail': payFail, mypage, admin };

/** 화면마다 그리기 전에 받아 둘 데이터 (홈·약관은 없음 → 바로 그림) */
async function load(r: string): Promise<void> {
  S.loadFail = false;
  // 앞서 로그인 확인에 실패했으면 회원 화면·로그인 화면을 열 때 다시 확인
  if (S.meFail && ['mypage', 'checkout', 'pay-done', 'admin', 'login'].includes(r)) await startMe();
  if (!S.user) return;
  if (r === 'mypage' || r === 'checkout' || r === 'pay-done') {
    const x = await be.myOrders();
    if (x.ok) S.projects = x.orders;
    S.loadFail = !x.ok;
  } else if (r === 'admin' && S.user.admin) {
    // 신청을 연 상태면 그 신청 하나만 (환불 계좌·점검용 계정은 목록에 없음)
    if (ui.adSel) {
      const x = await be.admin.get(ui.adSel);
      S.adminOne = x.ok ? x.order : null;
      S.loadFail = !x.ok;
    } else {
      const x = await be.admin.list();
      if (x.ok) S.admin = x.orders;
      S.loadFail = !x.ok;
    }
  }
}

let seq = 0;
export async function render(): Promise<void> {
  const r = route();
  // 없는 주소로 들어오면 홈을 보여 주므로 주소도 홈으로
  if (r === 'home' && location.pathname !== '/') history.replaceState(history.state, '', '/' + location.search);
  const n = ++seq;
  const at = entry(); // 기록 칸: 처음 보는 칸이면 맨 위, 다시 온 칸(새로고침·뒤로 가기)이면 머물던 자리
  // 데이터 받는 게 0.15초를 넘으면 화면 맨 위에 얇은 진행 막대 (눌렀는데 멈춘 것처럼 보이지 않게)
  const slow = setTimeout(() => document.documentElement.classList.add('loading'), 150);
  try {
    await load(r);
  } finally {
    clearTimeout(slow);
    if (n === seq) document.documentElement.classList.remove('loading');
  }
  if (n !== seq) return; // 받는 동안 다른 화면으로 넘어갔으면 그리지 않음
  modal.innerHTML = '';
  header();
  // index.html 머리 스크립트가 홈이 아닌 주소로 바로 들어온 경우 미리 넣은 홈을 잠깐 가려 둠 → 그리기 바로 전에 풀기
  // (그린 뒤에 풀면 없는 주소처럼 홈이 나오는 주소에서 가려진 채로 크기를 재서 히어로 스캔이 시작되지 않았어요. 한 번에 그려서 깜빡이지 않음)
  document.documentElement.classList.remove('sub');
  if (POLICY[r]) policy(r);
  else (PAGES[r] || home)();
  // go() 로 왔거나 새로 들어온 화면이면 맨 위, 새로고침·뒤로 가기·앞으로 가기면 그 칸에서 머물던 자리 (lib/scroll-pos.ts)
  restore(at.id, toTop || at.fresh);
  toTop = false;
}
