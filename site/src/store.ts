// 화면이 보는 데이터 (로그인한 회원, 내 신청, 관리자 목록). 화면을 그리기 전에 router.ts 가 필요한 것만 받아 둬요.
// 데이터를 바꾸는 일은 전부 be(backend) 를 거쳐요: 실서비스는 서버 API(http.ts), 서버 없이 올릴 때는 체험판(demo.ts).
import type { Backend, Me, AdminOrder } from './api/backend';
import type { Project } from './shared/types';
import { demo } from './api/demo';
import { http } from './api/http';

/** VITE_API=1 로 빌드하면 서버 연결, 아니면 체험판. 실서비스 빌드에서는 demo.ts 가 빈 자리(demo-off.ts)로 바뀜 (vite.config.ts) */
export const be: Backend = import.meta.env.VITE_API === '1' ? http : demo;

export const S = {
  user: null as Me | null,
  projects: [] as Project[],
  admin: [] as AdminOrder[],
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

/** 회원 정보 다시 받기 (로그인·로그아웃·정보 수정 뒤) */
export const loadMe = async (): Promise<void> => {
  S.user = await be.me();
  if (S.user) sessionStorage.setItem(TAB, '1');
};

/** 사이트를 열 때: 회원 정보를 받고, 이 탭에서 로그인한 게 아니면(탭을 닫았다 다시 연 경우) 로그아웃 */
export const startMe = async (): Promise<void> => {
  const u = await be.me();
  if (u && !sessionStorage.getItem(TAB) && !(await otherTab())) {
    await be.logout();
    S.user = null;
    return;
  }
  S.user = u;
  if (u) sessionStorage.setItem(TAB, '1');
};
