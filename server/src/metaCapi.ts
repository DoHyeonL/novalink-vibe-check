// 메타 전환 API: 브라우저 픽셀(site/src/lib/pixel.ts)과 같은 이벤트를 서버에서 한 번 더 보내요.
// 아이폰 추적 방지·광고 차단으로 브라우저 것이 막혀도 빠지지 않게. 둘에 같은 event_id 를 붙여서, 둘 다 도착하면 메타가 한 건으로 합쳐요.
//   첫 방문·구간·버튼   화면이 /api/signal 로 알려 주면 그대로 다시 보냄
//   회원가입            routes/account.ts 가 계정을 만든 뒤 (번호는 서버가 만들어 화면에 알려 줌)
//   결제 완료(Lead)     orders.ts markPaid: 카드는 승인된 뒤, 무통장입금은 관리자가 입금을 확인할 때(이때는 고객 화면이 없어 서버만)
// 결제는 신청한 때와 완료되는 때가 달라서, 광고 단서(메타 쿠키·접속 IP·브라우저)를 신청 때 주문에 적어 두고(adClue) 보낸 뒤 지워요.
// 이름·연락처·이메일·주문번호는 보내지 않아요. 보내는 내용을 바꾸면 개인정보처리방침 7조도 같이 고치기.
// 토큰(META_CAPI_ACCESS_TOKEN)이 없으면 조용히 건너뛰고, 실패해도 가입·결제는 그대로예요(가입·결제 전송 실패는 운영자에게 메일).
import { createHash, randomUUID } from 'node:crypto';
import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { META_PIXEL_ID } from '../../shared/data.ts';
import { config } from './config.ts';
import { allow, clientIp } from './auth.ts';
import { body } from './body.ts';
import { alertError } from './mail.ts';
import type { AdClue, OrderDoc } from './types.ts';

/** 메타 쿠키 모양(fb.1.시각.값)일 때만. 쿠키는 손님이 바꿀 수 있어 그대로 믿지 않음 */
const metaCookie = (v: string | undefined) => (v && /^fb\.\d\.\d+\.[\w.-]{1,500}$/.test(v) ? v : undefined);

export function adClue(c: Context, fbclid?: string): AdClue {
  // _fbc 쿠키가 없으면(픽셀이 막힌 브라우저) 처음 들어온 주소의 광고 클릭 ID 로 만듦
  const fbc = metaCookie(getCookie(c, '_fbc')) ?? (fbclid ? metaCookie(`fb.1.${Date.now()}.${fbclid}`) : undefined);
  return { fbp: metaCookie(getCookie(c, '_fbp')), fbc, ip: clientIp(c), ua: (c.req.header('user-agent') || '').slice(0, 500) };
}

/** 결제 완료 이벤트 번호. 주문마다 늘 같은 값이라 브라우저·서버가 따로 보내도 한 건. 주문번호는 알아볼 수 없게 해시로 */
export const leadEventId = (orderId: string) => createHash('sha256').update('lead:' + orderId).digest('hex').slice(0, 32);

async function send(name: string, eventId: string, ad: AdClue | undefined, page: string, content?: string): Promise<void> {
  // 단서가 없으면(이 기능 전의 신청, 30일 지난 신청) 메타가 받지 않음
  if (!config.meta.token || !ad?.ua) return;
  const event = {
    event_name: name,
    event_time: Math.floor(Date.now() / 1000), // 초 단위
    event_id: eventId,
    action_source: 'website',
    event_source_url: config.publicUrl + (page === 'home' ? '/' : '/#' + page),
    user_data: {
      client_user_agent: ad.ua,
      ...(ad.ip !== 'unknown' && { client_ip_address: ad.ip }),
      ...(ad.fbp && { fbp: ad.fbp }),
      ...(ad.fbc && { fbc: ad.fbc }),
    },
    custom_data: { ...(content && { content_name: content }), site: 'vibe', page },
  };
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${META_PIXEL_ID}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.meta.token}` },
      body: JSON.stringify({ data: [event], ...(config.meta.testCode && { test_event_code: config.meta.testCode }) }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) {
      const j: any = await r.json().catch(() => null);
      // 메타가 붙이는 추적 번호는 뺌 (문구가 매번 달라지면 같은 오류 메일이 계속 감)
      throw new Error(`메타 응답 ${r.status}: ${String(j?.error?.message ?? '').slice(0, 200)}`);
    }
  } catch (e) {
    if (name === 'Lead' || name === 'CompleteRegistration') await alertError('메타 전환 전송', e);
    else console.error('[메타] 전송 실패', name, e instanceof Error ? e.message : e);
  }
}

/** 결제 완료 → 잠재고객 1건 */
export const sendLead = (o: Pick<OrderDoc, 'id'>, ad: AdClue | undefined, card: boolean) =>
  void send('Lead', leadEventId(o.id), ad, card ? 'pay-done' : 'deposit', 'payment');

/** 회원가입 → 등록완료 1건. 브라우저 픽셀도 같이 쓸 번호를 돌려줌 */
export function sendSignup(c: Context): string {
  const id = randomUUID();
  void send('CompleteRegistration', id, adClue(c), 'signup', 'signup');
  return id;
}

/** 화면이 알려 준 이벤트 다시 보내기 (app.ts POST /api/signal). 아는 이벤트만: 가입·결제는 서버가 직접 보내므로 여기서 받지 않음 */
const SIGNALS: Record<string, RegExp> = { PageView: /^$/, ViewContent: /^view[1-5]$/, FormNavigated: /^form[12]$/ };
export async function signal(c: Context) {
  const b = await body(c);
  const e = String(b.e ?? ''), id = String(b.id ?? ''), name = String(b.name ?? ''), page = String(b.page ?? '');
  const ok = Object.hasOwn(SIGNALS, e) && SIGNALS[e].test(name) && /^[\w-]{8,64}$/.test(id) && /^[a-z-]{1,30}$/.test(page);
  // 한 번 방문에 많아야 10여 개. 검색 수집기·자동화 브라우저는 세지 않음
  if (ok && allow('signal:' + clientIp(c), 200, 300_000) && !/bot|crawl|spider|headless/i.test(c.req.header('user-agent') || ''))
    void send(e, id, adClue(c, String(b.fbclid ?? '')), page, name);
  return c.body(null, 204);
}
