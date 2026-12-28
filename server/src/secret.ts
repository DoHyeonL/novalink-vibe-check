// 저장할 때 암호화하는 값: 환불 계좌(refundReq.account · refund.account), 점검용 계정(info.accounts)
// 계좌번호는 「개인정보의 안전성 확보조치 기준」 제7조의 암호화 대상이고, 점검용 계정에는 고객 서비스의 비밀번호가 들어 있어요.
// DB(와 매일 S3 로 올라가는 백업)에는 암호문만 남고, 관리자가 신청 하나를 열었을 때(orders.ts toAdminDetail)만 풀어서 보내요.
// 키는 DATA_KEY(.env). 잃어버리면 저장된 값을 풀 수 없으니 서버 밖 안전한 곳에도 보관해요.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from './config.ts';
import { maskAccount } from '../../shared/validate.ts';
import type { OrderDoc } from './types.ts';

const MARK = 'enc1:'; // 앞에 붙는 표시 (암호화 방식이 바뀌면 숫자를 올림)
export const isSealed = (v: string) => v.startsWith(MARK);

/** AES-256-GCM 암호화. 주문번호를 함께 묶어(AAD) 암호문을 다른 주문에 옮겨 붙이면 풀리지 않게 해요 */
export function seal(plain: string, orderId: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', config.dataKey, iv);
  c.setAAD(Buffer.from(orderId));
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return MARK + Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}

/** 풀기. 암호화 전에 저장된 옛 값은 그대로 돌려줘요. 키가 다르거나 값이 바뀌었으면 오류 */
export function open(v: string, orderId: string): string {
  if (!isSealed(v)) return v;
  const b = Buffer.from(v.slice(MARK.length), 'base64');
  const d = createDecipheriv('aes-256-gcm', config.dataKey, b.subarray(0, 12), { authTagLength: 16 });
  d.setAAD(Buffer.from(orderId));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

/** 화면에 보여 줄 값으로 풀기. 못 풀면(키가 바뀜) 화면 전체가 멈추지 않게 안내 문구 */
export function openOr(v: string | undefined, orderId: string): string | undefined {
  if (v === undefined) return undefined;
  try {
    return open(v, orderId);
  } catch {
    console.error('[암호화] 값을 풀지 못함 (DATA_KEY 확인)', orderId);
    return '(암호를 풀지 못했습니다. 서버의 DATA_KEY 를 확인해 주세요)';
  }
}

/* ───── 결제 확인 표시 (routes/orders.ts pay/return → 화면) ─────
   결제를 마치고 다른 탭·다른 브라우저 앱으로 돌아온 사람에게 "결제가 완료되었습니다"를 알려 주려고 돌아가는 주소에 붙여요.
   주문번호와 만료 시각을 서버 키로 서명해서 주소를 직접 쳐서는 만들 수 없음. 이것만으로 로그인되지는 않아요 */
const PAY_MARK_MS = 10 * 60_000;
const paySig = (orderId: string, exp: number) =>
  createHmac('sha256', createHmac('sha256', config.dataKey).update('pay-return').digest()).update(`${orderId}\n${exp}`).digest('hex');
export const payMark = (orderId: string, now = Date.now()): string => `${now + PAY_MARK_MS}.${paySig(orderId, now + PAY_MARK_MS)}`;
export function checkPayMark(mark: string, orderId: string, now = Date.now()): boolean {
  const m = /^(\d{13})\.([0-9a-f]{64})$/.exec(mark);
  return !!m && Number(m[1]) > now && timingSafeEqual(Buffer.from(m[2], 'hex'), Buffer.from(paySig(orderId, Number(m[1])), 'hex'));
}

/** 암호화 전에 저장된 값 바꾸기 (서버가 켜질 때 한 번, 바뀐 게 있으면 true).
    처리 기록 문장에 그대로 적혀 있던 계좌도 가려요 (이미 가린 문장은 건너뜀) */
export function sealOld(o: OrderDoc): boolean {
  let changed = false;
  for (const r of [o.refundReq, o.refund]) {
    if (!r?.account || isSealed(r.account)) continue;
    r.account = seal(r.account, o.id);
    changed = true;
  }
  if (o.info?.accounts && !isSealed(o.info.accounts)) {
    o.info.accounts = seal(o.info.accounts, o.id);
    changed = true;
  }
  for (const l of o.log) {
    const what = l.what.replace(/(\(환불 계좌 |\(계좌로 직접 이체: )([^)]*)/, (all, a: string, acc: string) => (acc.includes('*') ? all : a + maskAccount(acc)));
    if (what !== l.what) { l.what = what; changed = true; }
  }
  return changed;
}
