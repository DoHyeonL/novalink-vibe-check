// 구글 애널리틱스(GA4) + 구글 광고 태그. 공홈(novalink-web google-ads.tsx)과 같은 ID·같은 방식 (마케팅팀 요청, 2026.12.28)
// 공홈과 기록이 한곳에 쌓이므로 GA4 에서는 주소(vibe.novalink.co.kr)로 걸러 봐요. 실서비스 빌드 + 운영 도메인에서만 켜요
// 이름·이메일·휴대폰·주문번호는 보내지 않아요. 바꾸면 처리방침(pages/policy.ts)과 CSP(deploy/apache-site.conf)도 같이 고치기
import { GA_ID, GOOGLE_ADS_ID } from '../shared/data';
import { route } from './route';

export function loadGoogle(): void {
  if (import.meta.env.VITE_API !== '1' || location.hostname !== 'vibe.novalink.co.kr') return;
  // 구글은 지금 주소를 같이 보내므로, 결제에서 돌아온 주소의 주문번호가 넘어가지 않게. 관리자 화면으로 바로 들어온 방문도 뺌
  if (new URLSearchParams(location.search).has('order') || route() === 'admin') return;
  const w = window as unknown as { dataLayer: unknown[] };
  w.dataLayer ??= [];
  // 구글 태그는 배열이 아니라 arguments 모양만 알아들음
  const gtag: (...a: unknown[]) => void = function () { w.dataLayer.push(arguments); };
  gtag('js', new Date());
  gtag('config', GOOGLE_ADS_ID);
  gtag('config', GA_ID);
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GOOGLE_ADS_ID;
  document.head.appendChild(s);
}
