// 나이스페이 결제 승인·취소 (서버 승인 방식).
// 흐름: 화면이 결제창(AUTHNICE.requestPay)을 열고 → 나이스페이가 인증 결과를 /api/pay/return 으로 보내면
//       → 서버가 비밀 키로 승인 API 를 불러 금액·주문번호를 확인한 뒤에만 주문을 "결제완료"로 바꿔요.
// mock: 개발 전용(실서비스에서는 config.ts 가 켜지 못하게 막음). 키를 받으면 sandbox 로 먼저 확인.
import { config, nicepayApi } from './config.ts';

type Result = { ok: true } | { ok: false; msg: string };

const auth = () => 'Basic ' + Buffer.from(`${config.nicepay.clientId}:${config.nicepay.secretKey}`).toString('base64');

async function call(path: string, body?: object): Promise<{ resultCode?: string; resultMsg?: string; [k: string]: unknown }> {
  const r = await fetch(nicepayApi() + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: auth(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  return r.json() as never;
}

/** 결제 승인: 나이스페이가 돌려준 금액·주문번호가 우리 주문과 같아야 성공.
    승인은 됐는데(돈이 빠짐) 주문 정보가 다르면 우리 주문으로 받을 수 없으니 그 자리에서 취소해요 */
export async function approve(tid: string, orderId: string, amount: number): Promise<Result> {
  if (config.nicepay.mode === 'mock') return { ok: true };
  const r = await call(`/v1/payments/${encodeURIComponent(tid)}`, { amount });
  if (r.resultCode !== '0000') return { ok: false, msg: r.resultMsg || '승인 실패' };
  if (r.orderId !== orderId || Number(r.amount) !== amount) {
    const c = await cancel(tid, String(r.orderId ?? orderId), '주문 정보 불일치로 자동 취소').catch(e => ({ ok: false as const, msg: String(e) }));
    return { ok: false, msg: `주문 정보 불일치 (나이스페이 주문 ${String(r.orderId)} · 금액 ${String(r.amount)}) → 자동 취소 ${c.ok ? '성공' : `실패: ${c.msg}`}` };
  }
  return { ok: true };
}

/** 전액 취소(환불) */
export async function cancel(tid: string | undefined, orderId: string, reason: string): Promise<Result> {
  if (config.nicepay.mode === 'mock') return { ok: true };
  if (!tid) return { ok: false, msg: '거래 번호 없음' };
  const r = await call(`/v1/payments/${encodeURIComponent(tid)}/cancel`, { reason, orderId });
  return r.resultCode === '0000' ? { ok: true } : { ok: false, msg: r.resultMsg || '취소 실패' };
}

/** 거래가 이미 취소돼 있는지 (거래 조회 API). 취소 요청이 실패했을 때 "이미 취소된 거래"였는지 확인하는 데 써요.
    조회도 실패하면 false (모르면 취소 안 된 것으로 봄 → 관리자가 다시 시도) */
export async function isCancelled(tid: string | undefined): Promise<boolean> {
  if (config.nicepay.mode === 'mock' || !tid) return false;
  const r = await call(`/v1/payments/${encodeURIComponent(tid)}`).catch(() => null);
  return r?.resultCode === '0000' && r.status === 'cancelled';
}
