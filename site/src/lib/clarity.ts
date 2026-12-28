// Microsoft Clarity: 화면 녹화·히트맵. 화면 주소별 방문·이탈도 볼 수 있어요 (마케팅팀 요청, 2026.12.28)
// 공홈과 같은 프로젝트 ID 를 써요 (shared/data.ts CLARITY_ID). Clarity 에서 주소 vibe.novalink.co.kr 로 걸러 봐요
// 입력 칸 내용은 Clarity 가 항상 가려요. 고객 정보가 보이는 화면(신청·결제·마이페이지·계정 찾기·관리자)은 글자까지 모두 가려요.
// 바꾸면 처리방침(pages/policy.ts)과 CSP(deploy/apache-site.conf)도 같이 고치기
import { CLARITY_ID } from '../shared/data';
import { route } from './route';

/** 글자가 녹화에 보여도 되는 화면. 새 화면은 여기 넣지 않으면 가려짐 */
const OPEN = ['home', 'login', 'signup', 'terms', 'privacy', 'refund'];

export function loadClarity(): void {
  const ok = import.meta.env.VITE_API === '1' && location.hostname === 'vibe.novalink.co.kr';
  // 결제에서 돌아온 주소의 주문번호가 넘어가지 않게, 고객 정보 화면으로 바로 들어온 방문은 아예 켜지 않음
  if (!ok || !CLARITY_ID || new URLSearchParams(location.search).has('order') || ['mypage', 'admin'].includes(route())) return;
  maskPrivate();
  const w = window as unknown as { clarity?: { (...a: unknown[]): void; q?: unknown[] } };
  w.clarity ??= Object.assign((...a: unknown[]) => { (w.clarity!.q ??= []).push(a); }, {});
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.clarity.ms/tag/' + CLARITY_ID;
  document.head.appendChild(s);
}

/** 화면이 새로 그려질 때마다 가림 표시(data-clarity-mask, 자식까지 적용)를 붙임. Clarity 보다 먼저 등록해야 녹화되기 전에 붙음 */
function maskPrivate(): void {
  const view = document.getElementById('view')!;
  const mark = () => {
    if (OPEN.includes(route())) return;
    for (const el of view.children) el.setAttribute('data-clarity-mask', 'true');
  };
  new MutationObserver(mark).observe(view, { childList: true });
  mark();
}
