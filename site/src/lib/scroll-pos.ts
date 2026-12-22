// 스크롤 위치 기억: 브라우저 기록 칸(history 항목)마다 마지막 스크롤 위치를 적어 둠
// - 새로고침 · 뒤로 가기 · 앞으로 가기 → 그 칸에서 머물던 자리로
// - 새로 들어온 화면(처음 보는 칸) → 맨 위
// 브라우저 자동 복원은 끔: 고정 섹션(진단 영역·결과물) 높이를 JS 가 다 재기 전에 복원돼 엉뚱한 섹션으로 가던 문제
// 기록 칸 번호(sid)는 history.state 에 함께 넣음(다른 값은 그대로 둠). 위치는 탭을 닫으면 사라지는 sessionStorage 에

const KEY = 'novalink-scroll';
let pos: Record<string, number> = {};
try { pos = JSON.parse(sessionStorage.getItem(KEY) || '{}') as Record<string, number>; } catch { /* 저장소를 못 쓰면 이번 탭에서만 기억 */ }
let cur = '';      // 지금 그려진 화면의 기록 칸 번호
let n = Date.now();

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

const save = (): void => { try { sessionStorage.setItem(KEY, JSON.stringify(pos)); } catch { /* 무시 */ } };
let raf = 0;
addEventListener('scroll', () => {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; if (cur) pos[cur] = scrollY; });
}, { passive: true });
addEventListener('pagehide', () => { if (cur) pos[cur] = scrollY; save(); });

/** 지금 기록 칸 번호와, 처음 보는 칸인지. 처음 보는 칸이면 번호를 붙여 둠 */
export function entry(): { id: string; fresh: boolean } {
  const st = history.state as { sid?: string } | null;
  if (st?.sid) return { id: st.sid, fresh: false };
  const id = (n++).toString(36);
  history.replaceState({ ...(st || {}), sid: id }, '', location.href);
  return { id, fresh: true };
}

/** 화면을 다 그린 뒤 부름: 맨 위로(top) 또는 그 칸에서 머물던 자리로.
 *  고정 섹션 높이가 글꼴·다음 프레임에 확정되므로 잠시 뒤 한 번 더 맞춤(그사이 사용자가 스크롤하면 그만) */
export function restore(id: string, top: boolean): void {
  cur = id;
  const y = top ? 0 : pos[id] ?? 0;
  scrollTo(0, y);
  if (!y) return;
  let moved = false;
  const stop = (): void => { moved = true; };
  addEventListener('wheel', stop, { once: true, passive: true });
  addEventListener('touchstart', stop, { once: true, passive: true });
  addEventListener('keydown', stop, { once: true });
  const again = (): void => { if (!moved && cur === id) scrollTo(0, y); };
  requestAnimationFrame(() => requestAnimationFrame(again));
  document.fonts?.ready.then(() => requestAnimationFrame(again));
  setTimeout(again, 400);
}
