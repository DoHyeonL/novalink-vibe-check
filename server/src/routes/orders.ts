// 고객: 진단 신청(주문 만들기) · 결제 · 내 주문 · 자료 제출 · 보고서 받기
// 문의는 전화·카카오톡 채널·이메일, 그리고 마이페이지 1:1 이메일 문의(routes/account.ts /inquiry, 2026.12.09 추가)
// 권한: 주문은 주인과 관리자만. 남의 주문은 "없음"(404)으로 답해 있는지조차 알 수 없게
import { Hono, type Context } from 'hono';
import { TOOLS, STAGES, WORRIES, ZIP_MAX_MB, ZIP_MAX_TEXT, DB_SHAPE, BANK_DAYS, CANCEL_BY_USER, BANKS, ACCOUNT_DIGITS, refundHolders, holderOk, holderErr, isPdfName } from '../../../shared/data.ts';
import { checkRepo, checkUrl, checkPhone, checkEmail, checkBizNo, maskAccount, looksSecret, SECRET_MSG } from '../../../shared/validate.ts';
import type { ProjectInfo, TaxInfo } from '../../../shared/types.ts';
import { parseVisit, describeVisit } from '../../../shared/visit.ts';
import { config } from '../config.ts';
import { db } from '../db.ts';
import { body } from '../body.ts';
import { files } from '../files.ts';
import { notifyStaff, alertError } from '../mail.ts';
import { approve, cancel } from '../nicepay.ts';
import { type Vars, needUser, allow, sha256 } from '../auth.ts';
import { seal, payMark, checkPayMark } from '../secret.ts';
import { adClue } from '../metaCapi.ts';
import { today, stamp, dueDay } from '../days.ts';
import { newOrderId, logTo, toCustomer, markPaid, sendBankInfo, oneAtATime, BANK_APPLY, SUBMIT } from '../orders.ts';
import type { OrderDoc } from '../types.ts';

export const orders = new Hono<{ Variables: Vars }>();

const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max + 1);
const pick = (v: unknown, ok: string[], dflt: string) => (ok.includes(String(v)) ? String(v) : dflt);
/** 목록에 있는 값만 (중복 없이) */
const only = (v: unknown, ok: string[]) => [...new Set((Array.isArray(v) ? v : []).map(String).filter(x => ok.includes(x)))];

/** 내 주문이거나 관리자일 때만 (아니면 null) */
async function mine(c: Context<{ Variables: Vars }>, id: string) {
  const o = await db.get('orders', id);
  const u = c.var.user!;
  return o && o.status !== 'pending' && (o.email === u.email || u.admin) ? o : null;
}
const notFound = (c: Context) => c.json({ error: '신청 내역을 찾을 수 없습니다.' }, 404);

/* 진단 신청 → 결제 대기 주문. 금액은 서버가 정하고, 신청자 연락처는 화면 칸이 아니라 회원 정보에서 */
orders.post('/', needUser, async c => {
  // 관리자 계정은 진단을 신청하지 않음 (신청 관리 전용)
  if (c.var.user!.admin) return c.json({ error: '관리자 계정으로는 진단을 신청할 수 없습니다.' }, 403);
  const b = await body(c);
  const name = str(b.name, 60);
  if (!name) return c.json({ field: 'name', error: '프로젝트 이름을 입력해 주세요.' }, 400);
  if (name.length > 60) return c.json({ field: 'name', error: '프로젝트 이름은 60자까지 입력할 수 있습니다.' }, 400);
  const urlIn = str(b.svcUrl, 500), desc = str(b.desc, 1000), note = str(b.note, 1000);
  // 서비스 주소는 선택. 적었으면 화면과 같은 규칙으로 검사하고 https:// 로 정리한 값을 저장
  const su = urlIn ? checkUrl(urlIn) : null;
  if (su && !su.ok) return c.json({ field: 'svcUrl', error: su.msg }, 400);
  const svcUrl = su?.ok ? su.value : '';
  if (desc.length > 1000 || note.length > 1000) return c.json({ error: '설명과 알려 주고 싶은 점은 각각 1,000자까지 쓸 수 있습니다.' }, 400);
  const tools = only(b.tools, TOOLS);
  if (!tools.length) return c.json({ field: 'tools', error: '사용한 AI 도구를 하나 이상 골라 주세요.' }, 400);
  const worries = only(b.worries, WORRIES);
  if (!worries.length) return c.json({ field: 'worries', error: '가장 걱정되는 점을 하나 이상 골라 주세요.' }, 400);
  if ([name, urlIn, desc, note].some(looksSecret)) return c.json({ error: SECRET_MSG }, 400);
  // 화면의 필수 동의 5개를 모두 체크했을 때만 true 로 보냄
  if (b.agree !== true) return c.json({ field: 'agree', error: '필수 항목에 모두 동의해 주세요.' }, 400);
  // 무통장입금(회사 계좌로 직접): 입금자명, 고른 증빙에 필요한 정보 (화면과 같은 규칙)
  const bank = b.method === '계좌이체';
  const tax = bank ? pick(b.tax, ['없음', '현금영수증', '세금계산서'], '없음') : '없음';
  let depositor = '', taxInfo: TaxInfo | undefined;
  if (bank) {
    depositor = str(b.depositor, 20);
    if (!depositor) return c.json({ field: 'dep', error: '입금자명을 입력해 주세요.' }, 400);
    if (depositor.length > 20) return c.json({ field: 'dep', error: '입금자명은 20자까지 쓸 수 있습니다.' }, 400);
    const t = b.taxInfo ?? {};
    if (tax === '현금영수증' && t.bizNo !== undefined) {
      // 사업자 지출증빙용: 사업자등록번호로
      const no = checkBizNo(String(t.bizNo));
      if (!no.ok) return c.json({ field: 'txq', error: no.msg }, 400);
      taxInfo = { bizNo: no.value };
    } else if (tax === '현금영수증') {
      const p = checkPhone(String(t.phone ?? ''));
      if (!p.ok) return c.json({ field: 'txp', error: p.msg }, 400);
      taxInfo = { phone: p.value };
    } else if (tax === '세금계산서') {
      const bizName = str(t.bizName, 50), ceo = str(t.ceo, 30);
      if (!bizName || bizName.length > 50) return c.json({ field: 'txn', error: '상호를 50자 안으로 입력해 주세요.' }, 400);
      const no = checkBizNo(String(t.bizNo ?? ''));
      if (!no.ok) return c.json({ field: 'txb', error: no.msg }, 400);
      if (!ceo || ceo.length > 30) return c.json({ field: 'txc', error: '대표자 이름을 30자 안으로 입력해 주세요.' }, 400);
      const em = checkEmail(String(t.email ?? ''));
      if (!em.ok) return c.json({ field: 'txe', error: em.msg }, 400);
      taxInfo = { bizName, bizNo: no.value, ceo, email: em.value };
    }
    if ([depositor, taxInfo?.bizName ?? '', taxInfo?.ceo ?? ''].some(looksSecret)) return c.json({ error: SECRET_MSG }, 400);
  }
  const u = c.var.user!;
  // 한 회원이 신청을 끝없이 만들지 못하게 (무통장입금은 신청마다 고객·운영자 메일 2통 → 메일 한도·스팸, 결제창 신청은 DB 에 쌓임).
  // 가입 이메일은 인증하지 않아서, 남의 이메일로 가입해 입금 안내 메일을 계속 보내는 것도 이걸로 막아요
  // 같은 신청을 30초 안에 또 보내면 거절 (두 번 누르기·느린 연결에서 다시 누르기 → 입금 안내 2통, 두 번 입금).
  // 카드는 결제창을 닫고 바로 다시 누르는 게 정상이고 결제가 끝나야 신청이 되므로 무통장입금만. 신청 횟수를 세기 전에 확인
  const again = 'same:' + sha256(JSON.stringify([u.email, name, svcUrl, desc, note, tools, worries, b.stage, depositor, tax, taxInfo]));
  if (bank && !allow(again, 1, 30_000)) return c.json({ error: '같은 신청이 방금 접수되었습니다. 마이페이지에서 확인해 주세요.' }, 409);
  if (!allow('order:' + u.email, 10, 3600_000)) return c.json({ error: '신청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' }, 429);
  const o: OrderDoc = {
    id: newOrderId(),
    email: u.email,
    name,
    // 카드는 결제창을 거쳐야 해서 pending, 무통장입금은 바로 입금 대기(고객에게 보임)
    status: bank ? 'wait' : 'pending',
    amount: config.price.total,
    method: pick(b.method, ['카드', '계좌이체'], '카드'),
    // 현금영수증·세금계산서는 계좌이체(현금)일 때만. 카드는 카드 영수증이 증빙
    tax,
    taxInfo,
    bank: bank ? { depositor, due: stamp(Date.now() + BANK_DAYS * 86400_000) } : undefined,
    tools,
    svcUrl: svcUrl || undefined,
    desc: desc || undefined,
    stage: pick(b.stage, STAGES, STAGES[0]),
    worries,
    note: note || undefined,
    createdAt: stamp(),
    applicant: { name: u.name, email: u.email, phone: u.phone },
    visit: (() => {
      const v = parseVisit(b.visit);
      return { ...v, via: describeVisit(v, new URL(config.publicUrl).hostname, c.req.header('user-agent') || '') };
    })(),
    log: [],
  };
  o.ad = adClue(c, o.visit?.fbclid); // 결제가 끝나면 메타로 보낼 광고 단서
  if (bank) {
    logTo(o, BANK_APPLY(o.bank!.due, depositor), u.email);
    await db.put('orders', o.id, o);
    sendBankInfo(o);
    return c.json({ id: o.id, bank: true, order: toCustomer(o) }, 201);
  }
  await db.put('orders', o.id, o);
  // 결제창에 넘길 값. clientId 는 공개 값, 비밀 키는 서버에만
  return c.json({ id: o.id, amount: o.amount, goodsName: config.goodsName, clientId: config.nicepay.clientId, mode: config.nicepay.mode }, 201);
});

/* 나이스페이 결제창이 인증 결과를 보내는 곳 (다른 사이트에서 오는 폼 전송이라 Origin 검사에서 빠짐).
   승인 API 로 금액·주문번호를 확인한 뒤에만 결제완료. 끝나면 결과 화면으로 돌려보냄.
   같은 결과가 두 번 와도(새로고침·두 번 누르기) 주문마다 줄을 세워, 두 번째는 첫 번째가 끝난 뒤 "이미 결제됨"으로 성공 화면 */
orders.post('/pay/return', async c => {
  // 누구나 부를 수 있는 주소라, 형식이 깨진 요청은 오류(운영자 메일) 없이 실패 화면으로만
  const f: Record<string, unknown> = await c.req.parseBody().catch(() => ({}));
  const orderId = String(f.orderId ?? ''), tid = String(f.tid ?? '');
  const back = (ok: boolean) => c.redirect(`${config.publicUrl}/?order=${encodeURIComponent(orderId)}${ok ? `&paid=${payMark(orderId)}#pay-done` : '#pay-fail'}`, 303);
  if (!orderId) return back(false);
  return back(await oneAtATime(orderId, () => payReturn(orderId, tid, String(f.authResultCode), Number(f.amount))));
});

/* 결제를 마치고 새 탭·다른 브라우저 앱으로 돌아왔을 때 화면이 물어보는 곳 (site/src/store.ts startMe).
   paid: 서버가 붙인 표시가 맞고 정말 결제된 주문인지 → 로그인 화면에 "결제가 완료되었습니다"
   mine: 이 브라우저에 그 주문 주인의 로그인이 남아 있는지 → 새 탭이어도 로그아웃하지 않음 (표시 하나에 한 번만)
   여기서 로그인을 시켜 주지는 않아요. 주문 내용도 돌려주지 않음 */
orders.post('/pay/check', async c => {
  const b = await body(c);
  const id = String(b.order ?? ''), mark = String(b.paid ?? '');
  const o = checkPayMark(mark, id) ? await db.get('orders', id) : null;
  const paid = !!o && !o.refund && o.status !== 'pending' && o.status !== 'wait';
  const mine = paid && !!c.var.user && o.email === c.var.user.email && allow('paymark:' + mark, 1, 11 * 60_000);
  return c.json({ paid, mine });
});

/** 결제 결과 처리. 결제완료가 됐으면 true */
async function payReturn(orderId: string, tid: string, authCode: string, amount: number): Promise<boolean> {
  const o = await db.get('orders', orderId);
  if (!o) return false;
  if (o.status !== 'pending') return !!tid && o.tid === tid; // 이미 처리한 결과가 다시 온 경우
  if (authCode !== '0000' || amount !== o.amount || !tid) return false;
  let r;
  try {
    r = await approve(tid, o.id, o.amount);
  } catch (e) {
    // 승인 요청이 끊김(시간 초과 등): 나이스페이에서는 승인됐을 수 있어 취소를 걸어 둠 (승인 안 됐으면 취소도 그냥 실패)
    await cancelAfterFailure(o.id, tid, '승인 요청 오류', e);
    return false;
  }
  if (!r.ok) {
    console.warn('[결제] 승인 실패', o.id, r.msg);
    if (r.msg.startsWith('주문 정보 불일치')) void alertError('결제 승인(주문 정보 불일치)', new Error(`${o.id} tid ${tid}: ${r.msg}`), true);
    return false;
  }
  try {
    await markPaid(o, tid);
    return true;
  } catch (e) {
    // 돈은 빠졌는데 저장이 안 됐을 수 있음. 실제로 저장됐는지 다시 보고, 안 됐으면 결제를 취소해 "돈만 빠진" 상태를 남기지 않음
    const now = await db.get('orders', o.id).catch(() => null);
    if (now?.status === 'paid' && now.tid === tid) return true;
    await cancelAfterFailure(o.id, tid, '결제완료 저장 실패', e);
    return false;
  }
}

/** 승인 뒤 처리가 실패했을 때 결제 취소 + 운영자에게 결과 메일 */
async function cancelAfterFailure(orderId: string, tid: string, why: string, err: unknown) {
  const c = await cancel(tid, orderId, `${why}로 자동 취소`).catch(e => ({ ok: false as const, msg: String(e) }));
  const msg = err instanceof Error ? err.message : String(err);
  void alertError(`결제 승인(${why})`, new Error(`${orderId} tid ${tid}: ${msg} → 자동 취소 ${c.ok ? '성공' : `실패(${c.msg}) — 나이스페이 관리자에서 직접 확인·취소해 주세요`}`), true);
}

/* 개발 전용: 결제창 없이 결제완료로 (실서비스에서는 config.ts 가 mock 을 막음) */
orders.post('/:id/mock-pay', needUser, c => oneAtATime(c.req.param('id'), async () => {
  if (config.nicepay.mode !== 'mock') return notFound(c);
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.email !== c.var.user!.email || o.status !== 'pending') return notFound(c);
  await markPaid(o, 'MOCK-' + o.id);
  return c.json({ ok: true, order: toCustomer(o) });
}));

/* 입금 전 신청 취소 (무통장입금, 고객 본인만). 입금 확인 뒤에는 환불 절차로 */
orders.post('/:id/cancel', needUser, c => oneAtATime(c.req.param('id'), async () => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.email !== c.var.user!.email || o.status === 'pending') return notFound(c);
  if (o.status !== 'wait' || o.cancel) return c.json({ error: '입금을 기다리는 신청만 취소할 수 있습니다. 이미 입금하셨다면 문의해 주세요.' }, 409);
  o.cancel = { at: today(), why: CANCEL_BY_USER };
  logTo(o, CANCEL_BY_USER, o.email);
  await db.put('orders', o.id, o);
  return c.json({ ok: true, order: toCustomer(o) });
}));

/* 환불 요청 (고객 본인, 결제 완료·자료 제출 전만). 바로 환불하지 않고 관리자에게 알림 → 관리자가 확인 후 환불.
   계좌이체는 돌려받을 본인 계좌를 받음 (환불 규정: 회원이 알려 준 본인 계좌로 3영업일 안에) */
orders.post('/:id/refund-request', needUser, c => oneAtATime(c.req.param('id'), async () => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.email !== c.var.user!.email || o.status === 'pending') return notFound(c);
  if (o.refund) return c.json({ error: '이미 환불된 신청입니다.' }, 409);
  if (o.refundReq) return c.json({ error: '이미 환불을 요청하셨습니다. 3영업일 안에 처리해 드릴게요.' }, 409);
  if (o.status !== 'paid') return c.json({ error: '자료를 내기 전 신청만 환불을 요청할 수 있습니다. 그 밖의 환불은 문의해 주세요.' }, 409);
  const b = await body(c);
  const reason = str(b.reason, 300);
  if (reason.length > 200) return c.json({ field: 'reason', error: '200자까지 쓸 수 있습니다.' }, 400);
  let account: string | undefined;
  if (o.method === '계좌이체') {
    // 은행은 목록에서만, 계좌번호는 숫자만(하이픈·공백은 지움), 예금주는 신청자 본인(환불 규정: 본인 계좌로)
    const bank = str(b.bank, 40), num = str(b.number, 40).replace(/\D/g, ''), holder = str(b.holder, 40);
    if (!BANKS.includes(bank)) return c.json({ field: 'bank', error: '은행을 골라 주세요.' }, 400);
    if (num.length < ACCOUNT_DIGITS.min || num.length > ACCOUNT_DIGITS.max) return c.json({ field: 'number', error: '계좌번호를 확인해 주세요.' }, 400);
    if (!holder) return c.json({ field: 'holder', error: '예금주를 적어 주세요.' }, 400);
    const names = refundHolders(o.applicant.name, o.taxInfo?.bizName);
    if (!holderOk(holder, names)) return c.json({ field: 'holder', error: holderErr(names) }, 400);
    account = `${bank} ${num} ${holder}`;
  }
  // 계좌는 암호화해 저장. 처리 기록·운영자 메일에는 가린 번호만
  const shown = account && maskAccount(account);
  o.refundReq = { at: today(), reason: reason || '고객 요청', account: account && seal(account, o.id) };
  logTo(o, `고객이 환불 요청${reason ? ` · ${reason}` : ''}${shown ? ` (환불 계좌 ${shown})` : ''}`, o.email);
  await db.put('orders', o.id, o);
  notifyStaff(`환불 요청 ${o.id}`, `${o.applicant.name} (${o.applicant.email}, ${o.applicant.phone})
프로젝트: ${o.name} · 결제 수단: ${o.method}
사유: ${reason || '(적지 않음)'}${shown ? `
환불 계좌: ${shown}
전체 계좌번호는 관리자 화면에서 볼 수 있습니다. 121,000원을 이체한 뒤 「전액 환불」을 눌러 주세요(3영업일 안).` : `
관리자 화면에서 「전액 환불」을 누르면 결제가 취소됩니다(3영업일 안).`}`, o.applicant.email);
  return c.json({ ok: true, order: toCustomer(o) });
}));

/* 내 주문 목록 (결제 대기는 빼고 최신순) */
orders.get('/', needUser, async c => {
  const list = (await db.where('orders', 'email', c.var.user!.email))
    .filter(o => o.status !== 'pending')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return c.json({ orders: list.map(toCustomer) });
});

orders.get('/:id', needUser, async c => {
  const o = await mine(c, c.req.param('id'));
  return o ? c.json({ order: toCustomer(o) }) : notFound(c);
});

/** 코드 ZIP 이름·크기 검사 (화면 mypage.ts 와 같은 규칙). 잘못되면 오류 문구 */
function zipError(name: string, size: number): string | null {
  if (!name) return '코드 .zip 파일을 골라 주세요.';
  if (/(^|\/)\.env/i.test(name)) return '.env 파일은 올리지 마세요. 비밀값이 들어 있는 파일입니다.';
  if (name.length > 200) return '파일 이름이 너무 길어요. 이름을 짧게 바꿔 다시 골라 주세요.';
  if (!/\.zip$/i.test(name)) return '.zip 파일만 올릴 수 있습니다. 폴더를 압축해서 올려 주세요.';
  if (!(size > 0) || size > ZIP_MAX_MB * 1048576) return `${ZIP_MAX_TEXT}까지 올릴 수 있으니 node_modules 폴더를 빼고 다시 압축해 주세요.`;
  if (looksSecret(name)) return SECRET_MSG;
  return null;
}

/* 코드 ZIP 올릴 곳 받기: 브라우저는 받은 양식(url + fields)에 파일을 붙여 S3로 바로 올려요(우리 서버를 거치지 않음).
   위치는 이 주문 폴더(uploads/<주문번호>/) 안으로 서버가 정하고, 최대 크기도 서명에 들어가 S3가 큰 파일을 직접 거절해요.
   다시 고르면 새 위치를 받고, 예전 파일은 자료 파기 때 폴더째 지워져요 */
orders.post('/:id/upload', needUser, c => oneAtATime(c.req.param('id'), async () => {
  const o = await mine(c, c.req.param('id'));
  if (!o || o.email !== c.var.user!.email) return notFound(c);
  if (o.status !== 'paid' || o.refund) return c.json({ error: '이미 자료를 제출했거나 진행할 수 없는 신청입니다.' }, 409);
  if (o.refundReq) return c.json({ error: '환불 요청을 처리하고 있어 자료를 낼 수 없습니다. 계속 진단받으려면 문의해 주세요.' }, 409);
  const b = await body(c);
  const name = str(b.name, 201), size = Number(b.size);
  const bad = zipError(name, size);
  if (bad) return c.json({ error: bad }, 400);
  const key = `uploads/${o.id}/${Date.now()}.zip`;
  o.upload = { key, name };
  await db.put('orders', o.id, o);
  return c.json({ ...files.uploadForm(key, ZIP_MAX_MB * 1048576), maxBytes: ZIP_MAX_MB * 1048576 });
}));

/* 자료 제출 = 진단 시작 (이후 환불 불가 → 확인 체크 필수, 기록 남김) */
orders.post('/:id/submit', needUser, c => oneAtATime(c.req.param('id'), async () => {
  const o = await mine(c, c.req.param('id'));
  if (!o || o.email !== c.var.user!.email) return notFound(c);
  if (o.status !== 'paid' || o.refund) return c.json({ error: '이미 자료를 제출했거나 진행할 수 없는 신청입니다.' }, 409);
  if (o.refundReq) return c.json({ error: '환불 요청을 처리하고 있어 자료를 낼 수 없습니다. 계속 진단받으려면 문의해 주세요.' }, 409);
  const b = await body(c);
  const r = readInfo(b);
  if (typeof r === 'string') return c.json({ error: r }, 400);
  if (b.agree !== true) return c.json({ field: 'agree', error: '환불 안내를 확인하고 체크해 주세요.' }, 400);
  const info = r;
  // ZIP: 화면이 알려 준 이름·크기를 믿지 않고, 실제로 올라간 파일의 크기를 저장소에서 확인
  if (b.zip === true) {
    const size = o.upload ? await files.size(o.upload.key) : null;
    if (!o.upload || size === null) return c.json({ error: '코드 파일이 아직 올라가지 않았습니다. 파일을 다시 골라 주세요.' }, 400);
    if (size > ZIP_MAX_MB * 1048576) return c.json({ error: `${ZIP_MAX_TEXT}까지 올릴 수 있습니다.` }, 400);
    // 빈 파일·이름만 .zip 인 파일 막기 (zip 은 앞 두 글자가 PK) — 화면과 같은 규칙
    const head = size > 0 ? await files.head(o.upload.key, 2) : null;
    if (!head || head[0] !== 0x50 || head[1] !== 0x4b) return c.json({ error: '압축(zip) 파일이 아닌 것 같아요. 폴더를 오른쪽 클릭해 다시 압축해 주세요.' }, 400);
    // 확정 위치로 복사: 고객이 받아 둔 업로드 양식은 1시간 동안 같은 위치에 다시 올릴 수 있어서,
    // 그대로 두면 제출(진단 시작) 뒤에 코드 파일을 바꿔치기할 수 있어요. 확정 위치에는 올릴 양식을 내주지 않아요
    const final = `uploads/${o.id}/submitted.zip`;
    await files.copy(o.upload.key, final);
    await files.del(o.upload.key);
    o.upload = { key: final, name: o.upload.name };
    info.zip = { name: o.upload.name, size };
  }
  if (info.accounts) info.accounts = seal(info.accounts, o.id); // 고객 서비스의 비밀번호가 들어 있어 암호화해 저장
  o.info = info;
  o.status = 'prep';
  o.prep = today();
  logTo(o, SUBMIT, o.email);
  await db.put('orders', o.id, o);
  notifyStaff(
    `자료 제출 ${o.id} · 전달 기한 ${dueDay(o.prep)}`,
    [
      `${o.applicant.name} (${o.applicant.phone})`,
      `프로젝트: ${o.name} · ${o.stage} · ${o.tools.join(', ')}`,
      `코드: ${[info.zip && `ZIP ${info.zip.name}`, info.repo, info.url && `서비스 주소 ${info.url}`].filter(Boolean).join(' · ')}`,
      `DB: ${info.db === 'no' ? '없음·모름' : `${info.db}${info.dbText ? ' (구조 제출)' : ' (미제출)'}`} · 점검용 계정: ${info.accounts ? '있음' : '없음'}`,
      `걱정되는 점: ${[o.worries.join(', '), o.note].filter(Boolean).join(' / ') || '-'}`,
    ].join('\n'), // 점검용 계정·DB 구조 내용은 메일에 넣지 않음 (관리자 화면에서만)

  );
  return c.json({ ok: true, order: toCustomer(o) });
}));

/** 자료 보내기 칸 읽기·검사 (화면 mypage.ts bindMaterials 와 같은 규칙). 잘못되면 오류 문구
    코드는 ZIP(zip: true, 파일은 /upload 로 먼저 올림)·GitHub 주소·서비스 주소 중 하나 이상, 여러 개 함께 가능 */
function readInfo(b: Record<string, unknown>): ProjectInfo | string {
  const db = pick(b.db, ['supabase', 'firebase', 'no'], '') as ProjectInfo['db'] | '';
  if (!db) return '쓰는 DB를 골라 주세요. 없거나 모르면 "없음·모르겠어요"를 골라 주세요.';
  const repoIn = str(b.repo, 500), urlIn = str(b.url, 500), dbText = str(b.dbText, 200000), accounts = str(b.accounts, 1000);
  if (b.zip !== true && !repoIn && !urlIn) return 'ZIP 파일, GitHub 주소, 서비스 주소 중 하나 이상 보내 주세요.';
  const repo = repoIn ? checkRepo(repoIn) : null, url = urlIn ? checkUrl(urlIn) : null;
  if (repo && !repo.ok) return repo.msg;
  if (url && !url.ok) return url.msg;
  if (db !== 'no' && !dbText) return db === 'supabase' ? '실행 결과를 붙여 넣어 주세요. 잘 안 되면 "없음·모르겠어요"를 골라 주세요.' : '규칙을 붙여 넣어 주세요. 잘 안 되면 "없음·모르겠어요"를 골라 주세요.';
  if ((db !== 'no' && dbText.length > 200000) || accounts.length > 1000) return 'DB 구조는 20만 자, 점검용 계정은 1,000자까지 붙여 넣을 수 있습니다.';
  // 점검용 계정은 비밀번호를 받는 칸이라 검사하지 않음
  if ([urlIn, repoIn, db !== 'no' ? dbText : ''].some(looksSecret)) return SECRET_MSG;
  if (db !== 'no' && !DB_SHAPE[db].test(dbText)) return db === 'supabase' ? 'SQL 실행 결과가 아닌 것 같아요. Run을 누른 뒤 아래에 나온 결과 칸을 복사해 붙여 넣어 주세요.' : 'Firebase 규칙이 아닌 것 같아요. 규칙(Rules) 탭의 내용을 그대로 복사해 붙여 넣어 주세요.';
  return {
    repo: repo?.ok ? repo.value : undefined,
    url: url?.ok ? url.value : undefined,
    db,
    dbText: db !== 'no' && dbText ? dbText : undefined,
    accounts: accounts || undefined,
  };
}

/* 보고서 보기·받기 (주인·관리자만, 저장 안 되게)
   PDF 는 브라우저에서 바로 열기(inline), ?download=1 이거나 다른 종류면 내려받기.
   권한을 확인한 뒤 S3 5분짜리 임시 주소로 보내요(큰 파일이 서버 메모리를 쓰지 않게). 로컬(개발)이면 직접 내려보냄.
   .pdf 는 올릴 때 진짜 PDF인지 확인했고, nosniff로 다른 형식으로 해석되지 않게 함 */
orders.get('/:id/report', needUser, async c => {
  const o = await mine(c, c.req.param('id'));
  if (!o?.report || (await files.size(o.report.key)) === null) return notFound(c);
  const { key, name } = o.report, pdf = isPdfName(name), open = pdf && !c.req.query('download');
  const url = files.downloadUrl(key, name, open);
  if (url) return c.redirect(url, 302);
  const data = await files.get(key);
  if (!data) return notFound(c);
  return c.body(new Uint8Array(data), 200, {
    'Content-Type': pdf ? 'application/pdf' : 'application/octet-stream',
    'Content-Disposition': `${open ? 'inline' : 'attachment'}; filename="${pdf ? 'report.pdf' : 'report'}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
});

