// 나이스페이 결제 승인·취소 (서버 승인 방식).
// 흐름: 화면이 결제창(AUTHNICE.requestPay)을 열고 → 나이스페이가 인증 결과를 /api/pay/return 으로 보내면
//       → 서버가 비밀 키로 승인 API 를 불러 금액·주문번호를 확인한 뒤에만 주문을 "결제완료"로 바꿔요.
// mock: 개발 전용(실서비스에서는 config.ts 가 켜지 못하게 막음). 키를 받으면 sandbox 로 먼저 확인.
import { config, nicepayApi } from './config.ts';

type Result = { ok: true } | { ok: false; msg: string };

const auth = () => 'Basic ' + Buffer.from(`${config.nicepay.clientId}:${config.nicepay.secretKey}`).toString('base64');

async function call(path: string, body: object): Promise<{ resultCode?: string; resultMsg?: string; [k: string]: unknown }> {
  const r = await fetch(nicepayApi() + path, {
    method: 'POST',
    headers: { Authorization: auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  return r.json() as never;
}

/** 결제 승인: 나이스페이가 돌려준 금액·주문번호가 우리 주문과 같아야 성공 */
export async function approve(tid: string, orderId: string, amount: number): Promise<Result> {
  if (config.nicepay.mode === 'mock') return { ok: true };
  const r = await call(`/v1/payments/${encodeURIComponent(tid)}`, { amount });
  if (r.resultCode !== '0000') return { ok: false, msg: r.resultMsg || '승인 실패' };
  if (r.orderId !== orderId || Number(r.amount) !== amount) return { ok: false, msg: '주문 정보 불일치' };
  return { ok: true };
}

/** 전액 취소(환불) */
export async function cancel(tid: string | undefined, orderId: string, reason: string): Promise<Result> {
  if (config.nicepay.mode === 'mock') return { ok: true };
  if (!tid) return { ok: false, msg: '거래 번호 없음' };
  const r = await call(`/v1/payments/${encodeURIComponent(tid)}/cancel`, { reason, orderId });
  return r.resultCode === '0000' ? { ok: true } : { ok: false, msg: r.resultMsg || '취소 실패' };
}
