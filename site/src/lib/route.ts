// 화면 주소: /login, /mypage … (홈은 /). 화면 파일은 index.html 하나이고, 아래 주소로 바로 들어와도 웹 서버가 index.html 을 줘요.
// ⚠ 화면을 추가하면 deploy/apache-site.conf 의 RewriteRule 목록에도 같은 이름을 넣기 (빠지면 새로고침할 때 404)
export const ROUTES = ['login', 'signup', 'find', 'find-email', 'checkout', 'pay-done', 'pay-fail', 'mypage', 'admin', 'terms', 'privacy', 'refund'];

/** 지금 화면 이름. 없는 주소는 홈 */
export const route = (): string => {
  const r = location.pathname.replace(/^\/+|\/+$/g, '');
  return ROUTES.includes(r) ? r : 'home';
};
export const urlOf = (r: string): string => (r === 'home' ? '/' : '/' + r);

/** 예전 주소(/#mypage)로 들어오면 새 주소(/mypage)로 바꿔 끼움. 2026.12.28 전에 보낸 메일·알림톡 링크가 계속 열리게. 바꿨으면 true */
export function fromHash(): boolean {
  const h = location.hash.slice(1).split('?')[0];
  if (location.pathname !== '/' || !(h === 'home' || ROUTES.includes(h))) return false;
  history.replaceState(history.state, '', urlOf(h) + location.search);
  return true;
}
fromHash(); // 다른 코드가 주소를 읽기 전에
