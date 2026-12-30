// 화면이 보는 데이터 (로그인한 회원, 내 신청, 관리자 목록). 화면을 그리기 전에 router.ts 가 필요한 것만 받아 둬요.
// 데이터를 바꾸는 일은 전부 be(backend) 를 거쳐요: 실서비스는 서버 API(http.ts), 서버 없이 올릴 때는 체험판(demo.ts).
import type { Backend, Me, Provider, AdminOrder } from './api/backend';
import type { Project } from './shared/types';
import { demo } from './api/demo';
import { http } from './api/http';

/** VITE_API=1 로 빌드하면 서버 연결, 아니면 체험판. 실서비스 빌드에서는 demo.ts 가 빈 자리(demo-off.ts)로 바뀜 (vite.config.ts) */
export const be: Backend = import.meta.env.VITE_API === '1' ? http : demo;

export const S = {
  user: null as Me | null,
  /** 켜진 간편 로그인 (서버에 키가 있는 것만) */
  social: [] as Provider[],
  socialSoon: [] as Provider[],
  /** 카카오·네이버에서 돌아온 결과: ok · cancel · noemail · fail (로그인 화면이 읽고 비움) */
  socialBack: '',
  projects: [] as Project[],
  admin: [] as AdminOrder[],
  /** 관리자가 연 신청 하나 (환불 계좌 전체·점검용 계정 포함) */
  adminOne: null as AdminOrder | null,
  /** 로그인했는지 서버에 물어보지 못함 (연결 끊김 등). 로그아웃과 다르게 다뤄 다시 시도하게 함 */
  meFail: false,
  /** 지금 화면의 목록을 받아 오지 못함 → 빈 목록 대신 「불러오지 못했습니다」 */
  loadFail: false,
  /** 결제창에서 돌아온 주문번호 (결제 완료 화면이 읽고 비움) */
  payOrder: null as string | null,
  /** 서버가 확인한 결제에서 돌아왔는데 로그인이 안 돼 있음 → 로그인 화면이 결제 완료를 알려 줌 */
  paidBack: false,
};

/** 로그인한 회원 (없으면 undefined) */
export const me = (): Me | undefined => S.user || undefined;

/** 로그인한 회원의 신청 목록 (최신순) */
export const myProjects = (): Project[] => S.projects;

/* ───── 탭(사이트)을 닫았다 다시 열면 로그인 끊기 ─────
   쿠키는 브라우저를 닫아야 사라지고(서버 auth.ts), 탭만 닫으면 남아요. 그래서 탭마다 따로 있는 sessionStorage 에
   "이 탭에서 로그인함" 표시를 남기고, 사이트를 새로 열었는데 표시가 없으면 로그아웃해요.
   로그인한 채 다른 탭을 연 경우(약관 「보기」 등)는 열려 있는 탭에 물어봐서(BroadcastChannel) 이어 가요 */
const TAB = 'nv-tab';
const ch = typeof BroadcastChannel === 'function' ? new BroadcastChannel('nv-tab') : null;
ch?.addEventListener('message', e => { if (e.data === 'ping' && sessionStorage.getItem(TAB)) ch.postMessage('pong'); });
/** 로그인해 둔 다른 탭이 열려 있는지 (0.3초 안에 답이 없으면 없음) */
const otherTab = (): Promise<boolean> =>
  new Promise(ok => {
    if (!ch) return ok(false);
    const end = (v: boolean) => { clearTimeout(t); ch.removeEventListener('message', on); ok(v); };
    const on = (e: MessageEvent) => { if (e.data === 'pong') end(true); };
    const t = setTimeout(() => end(false), 300);
    ch.addEventListener('message', on);
    ch.postMessage('ping');
  });

/** 회원 정보 다시 받기 (로그인·로그아웃·정보 수정 뒤). 못 받으면 알고 있던 회원을 그대로 두고, 모르면 meFail */
export const loadMe = async (): Promise<void> => {
  const r = await be.me();
  if (r.ok) S.user = r.user;
  S.meFail = !r.ok && !S.user;
  // 못 받았어도 이 탭에서 방금 로그인한 것이므로 표시를 남김 (다시 시도할 때 startMe 가 로그아웃하지 않게)
  if (S.user || S.meFail) sessionStorage.setItem(TAB, '1');
};

/* 결제창에서 돌아온 주소(/pay-done?order=주문번호&paid=확인표시). 읽자마자 주소에서 지워요:
   새로고침·공유·광고 픽셀(메타가 주소를 읽음)에 주문번호가 남지 않게 */
let payMark = '';
const takePayReturn = (): void => {
  const q = new URLSearchParams(location.search);
  if (!q.has('order')) return;
  S.payOrder = q.get('order');
  payMark = q.get('paid') || '';
  q.delete('order');
  q.delete('paid');
  const rest = q.toString();
  history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : ''));
};

/* 카카오·네이버에서 돌아온 주소(/login?social=결과). 가입 화면(join)은 새로고침해도 이어지게 주소에 남겨 둠 */
const takeSocial = (): void => {
  const q = new URLSearchParams(location.search);
  const v = q.get('social');
  if (!v || v === 'join') return;
  S.socialBack = v;
  history.replaceState(history.state, '', location.pathname);
};

/** 사이트를 열 때: 회원 정보를 받고, 이 탭에서 로그인한 게 아니면(탭을 닫았다 다시 연 경우) 로그아웃 */
export const startMe = async (): Promise<void> => {
  takePayReturn();
  takeSocial();
  const r = await be.me();
  S.meFail = !r.ok;
  if (!r.ok) return;
  const u = r.user;
  S.social = r.social || [];
  S.socialSoon = r.socialSoon || [];
  // 방금 간편 로그인하고 돌아온 탭은 (휴대폰에서 새 탭으로 열려도) 로그아웃하지 않음
  const closed = !!u && S.socialBack !== 'ok' && !sessionStorage.getItem(TAB) && !(await otherTab());
  if (!u || closed) {
    // 방금 결제하고 새 탭·다른 브라우저 앱으로 돌아온 경우: 주인의 로그인이 남아 있으면 그대로 두고, 없으면 로그인 화면이 결제 완료를 알려 줌
    const c = payMark && S.payOrder ? await be.payCheck(S.payOrder, payMark) : null;
    payMark = '';
    S.paidBack = !!c?.ok && c.paid;
    if (!(closed && c?.ok && c.mine)) {
      if (closed) await be.logout();
      S.user = null;
      return;
    }
    S.paidBack = false;
  }
  S.user = u;
  if (u) sessionStorage.setItem(TAB, '1');
};
