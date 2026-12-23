// 메타(페이스북·인스타그램) 픽셀. 위치는 마케팅팀 피그마 「바이브코딩」 픽셀 시안 기준 (2026.12.23)
// 공홈·해커톤과 같은 픽셀·같은 이벤트 이름을 쓰고, site = 'vibe' 로 구분해요. 메타는 이름이 다르면 다른 이벤트로 보니 철자를 바꾸지 않기
//
//   피그마 표기          메타 이벤트              content_name   언제
//   cv_view1~5           ViewContent              view1~5        구간 끝까지 봤을 때, 사이트를 열고 한 번씩 (섹션의 data-view-end)
//   cv_form1_배너        FormNavigated (맞춤)     form1          떠 있는 신청 버튼 (data-pixel)
//   cv_form2_진행상황    FormNavigated (맞춤)     form2          홈 섹션 안 신청 버튼 6개 (data-pixel)
//   등록완료             CompleteRegistration     signup         회원가입이 서버에서 끝난 뒤
//   잠재고객             Lead                     payment        카드 결제 완료 화면. 무통장입금은 관리자가 입금 확인할 때 서버가 보냄(server/src/metaCapi.ts)
//
// 모든 이벤트는 브라우저 + 서버(server/src/metaCapi.ts) 두 길로 보내요: 아이폰 추적 방지·광고 차단으로 브라우저 것이 막혀도 남게.
// 같은 번호(eventID)를 붙여서 둘 다 도착하면 메타가 한 건으로 합쳐요. 가입·결제는 서버가 직접 보내므로 화면은 그 번호만 받아 써요.
// 실서비스 빌드 + 운영 도메인에서만 켜요 (로컬 테스트가 광고 데이터에 섞이지 않게). 개발 서버에서는 콘솔에 [픽셀] 로 찍혀요.
// 이름·연락처·이메일·주문번호는 보내지 않아요. 보내는 내용을 바꾸면 처리방침 7조(pages/policy.ts)와 CSP(deploy/apache-site.conf)도 같이 고치기
import { META_PIXEL_ID as PIXEL_ID } from '../shared/data';
import { readVisit } from './visit';

const HOST = 'vibe.novalink.co.kr';
const on = () => import.meta.env.VITE_API === '1' && location.hostname === HOST;

type Fbq = { (...a: unknown[]): void; callMethod?: (...a: unknown[]) => void; queue: unknown[]; push: unknown; loaded: boolean; version: string; disablePushState: boolean };
declare global {
  interface Window { fbq?: Fbq; _fbq?: Fbq }
}

/** 사이트를 열 때 한 번: 이벤트를 줄 세울 준비 + 첫 PageView. 메타 스크립트는 loadPixel 이 받음 */
export function initPixel(): void {
  if (!on() || window.fbq) return;
  const f = ((...a: unknown[]) => { f.callMethod ? f.callMethod(...a) : f.queue.push(a); }) as Fbq;
  f.queue = []; f.push = f; f.loaded = true; f.version = '2.0';
  f.disablePushState = true; // 주소가 바뀔 때마다 PageView 를 스스로 또 보내는 것 막기
  window.fbq = window._fbq = f;
  ensureCookies();
  f('set', 'autoConfig', false, PIXEL_ID); // 자동 이벤트 감지·입력 칸 내용 수집 끄기
  f('init', PIXEL_ID);
  const id = newId();
  f('track', 'PageView', {}, { eventID: id });
  relay('PageView', id, '', page());
}

/** 첫 화면을 그린 뒤 메타 스크립트 받기. 메타는 지금 주소를 같이 보내므로, 결제에서 돌아온 주소의 주문번호가 지워지기 전에는 받지 않음 */
export function loadPixel(): void {
  if (!on() || new URLSearchParams(location.search).has('order')) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(s);
}

const page = () => location.hash.slice(1) || 'home';
const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; // 예전 브라우저는 randomUUID 가 없음

/** 메타 쿠키 _fbp(브라우저)·_fbc(광고 클릭). 원래 메타 스크립트가 심는데, 막히면 서버 이벤트를 광고와 이을 단서가 없어 먼저 심음 (공홈과 같은 방식) */
function ensureCookies(): void {
  const has = (s: string) => document.cookie.split('; ').some(c => c.startsWith(s.split('=')[0] + '=') && c.endsWith(s.split('=')[1]));
  const set = (k: string, v: string) => { document.cookie = `${k}=fb.1.${Date.now()}.${v}; path=/; domain=.novalink.co.kr; max-age=7776000; SameSite=Lax; Secure`; };
  const click = new URLSearchParams(location.search).get('fbclid');
  if (click && /^[\w-]{10,500}$/.test(click) && !has('_fbc=.' + click)) set('_fbc', click);
  if (!has('_fbp=')) set('_fbp', String(Math.floor(Math.random() * 1e10)));
}

/** 우리 서버로 같은 이벤트를 한 번 더. keepalive: 바로 다른 화면으로 가거나 창을 닫아도 끊기지 않게 */
function relay(e: string, id: string, name: string, page: string): void {
  if (!on()) return;
  void fetch('/api/signal', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ e, id, name, page, fbclid: readVisit().fbclid }) }).catch(() => {});
}

/** serverId: 서버가 이미 같은 번호로 보낸 이벤트(가입·결제). 없으면 새 번호를 만들어 서버로도 보냄 */
function send(kind: 'track' | 'trackCustom', event: string, name: string, serverId?: string): void {
  const p = { content_name: name, site: 'vibe', page: page() }, id = serverId ?? newId();
  if (import.meta.env.DEV) console.info('[픽셀]', event, p);
  try { window.fbq?.(kind, event, p, { eventID: id }); } catch { /* 집계 실패가 버튼·결제를 막지 않게 */ }
  if (!serverId) relay(event, id, name, p.page);
}

/** data-pixel 이 붙은 신청 버튼을 눌렀을 때 (main.ts 클릭 처리) */
export const pixelClick = (name: string): void => send('trackCustom', 'FormNavigated', name);

export const pixelSignup = (eventId?: string): void => send('track', 'CompleteRegistration', 'signup', eventId);

/** 결제 완료. 같은 주문으로 완료 화면을 다시 열어도 한 번만 */
export function pixelPaid(orderId: string, eventId?: string): void {
  const KEY = 'novalink:pixel-paid';
  try {
    if (sessionStorage.getItem(KEY) === orderId) return;
    sessionStorage.setItem(KEY, orderId);
  } catch { /* 저장이 막힌 브라우저는 그냥 보냄 */ }
  send('track', 'Lead', 'payment', eventId);
}

const seen = new Set<string>();
let io: IntersectionObserver | undefined;

/** 홈을 그릴 때마다: 다음 섹션이 화면에 들어오기 시작하면 앞 구간을 끝까지 본 것. view5 는 페이지 맨 끝(하단 띠 마지막 줄) */
export function initPixelViews(): void {
  io?.disconnect();
  const ends = new Map<Element, string>();
  document.querySelectorAll<HTMLElement>('#view [data-view-end]').forEach(s => { if (s.nextElementSibling) ends.set(s.nextElementSibling, s.dataset.viewEnd!); });
  const last = document.querySelector('footer .ft-c');
  if (last) ends.set(last, 'view5');
  io = new IntersectionObserver(es => es.forEach(e => {
    const v = ends.get(e.target)!;
    // 하단 띠는 모든 화면에 있어서 홈일 때만
    if (!e.isIntersecting || seen.has(v) || (location.hash.slice(1) || 'home') !== 'home') return;
    seen.add(v);
    send('track', 'ViewContent', v);
  }));
  ends.forEach((_, el) => io!.observe(el));
}
