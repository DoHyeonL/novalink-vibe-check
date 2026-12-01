// 고객: 진단 신청(주문 만들기) · 결제 · 내 주문 · 자료 제출 · 보고서 받기
// 문의는 사이트 폼 없이 전화·카카오톡 채널·이메일로 받아요 (2026.12.01 결정)
// 권한: 주문은 주인과 관리자만. 남의 주문은 "없음"(404)으로 답해 있는지조차 알 수 없게
import { Hono, type Context } from 'hono';
import { TOOLS } from '../../../site/src/data.ts';
import { config } from '../config.ts';
import { db } from '../db.ts';
import { files } from '../files.ts';
import { notifyStaff, alertError } from '../mail.ts';
import { approve } from '../nicepay.ts';
import { type Vars, needUser } from '../auth.ts';
import { today, stamp, dueDay } from '../days.ts';
import { newOrderId, logTo, toCustomer, markPaid, SUBMIT } from '../orders.ts';
import type { OrderDoc } from '../types.ts';

export const orders = new Hono<{ Variables: Vars }>();

const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max + 1);
const pick = (v: unknown, ok: string[], dflt: string) => (ok.includes(String(v)) ? String(v) : dflt);

/** 내 주문이거나 관리자일 때만 (아니면 null) */
async function mine(c: Context<{ Variables: Vars }>, id: string) {
  const o = await db.get('orders', id);
  const u = c.var.user!;
  return o && o.status !== 'pending' && (o.email === u.email || u.admin) ? o : null;
}
const notFound = (c: Context) => c.json({ error: '신청 내역을 찾을 수 없습니다.' }, 404);

/* 진단 신청 → 결제 대기 주문. 금액은 서버가 정하고, 신청자 연락처는 화면 칸이 아니라 회원 정보에서 */
orders.post('/', needUser, async c => {
  const b = await c.req.json().catch(() => ({}));
  const name = str(b.name, 60);
  if (!name) return c.json({ field: 'name', error: '프로젝트 이름을 입력해 주세요.' }, 400);
  if (name.length > 60) return c.json({ field: 'name', error: '프로젝트 이름은 60자까지 입력할 수 있습니다.' }, 400);
  if (b.agree !== true) return c.json({ field: 'agree', error: '결제 동의에 체크해 주세요.' }, 400);
  const u = c.var.user!;
  const o: OrderDoc = {
    id: newOrderId(),
    email: u.email,
    name,
    status: 'pending',
    amount: config.price.total,
    method: pick(b.method, ['카드', '간편결제'], '카드'),
    tax: pick(b.tax, ['없음', '현금영수증', '세금계산서'], '없음'),
    deploy: pick(b.deploy, ['배포 전', '배포함'], '배포 전'),
    tools: (Array.isArray(b.tools) ? b.tools : []).map(String).filter((t: string) => TOOLS.includes(t)),
    createdAt: stamp(),
    applicant: { name: u.name, email: u.email, phone: u.phone },
    log: [],
  };
  await db.put('orders', o.id, o);
  // 결제창에 넘길 값. clientId 는 공개 값, 비밀 키는 서버에만
  return c.json({ id: o.id, amount: o.amount, goodsName: config.goodsName, clientId: config.nicepay.clientId, mode: config.nicepay.mode }, 201);
});

/* 나이스페이 결제창이 인증 결과를 보내는 곳 (다른 사이트에서 오는 폼 전송이라 Origin 검사에서 빠짐).
   승인 API 로 금액·주문번호를 확인한 뒤에만 결제완료. 끝나면 결과 화면으로 돌려보냄 */
orders.post('/pay/return', async c => {
  const f = await c.req.parseBody();
  const orderId = String(f.orderId ?? ''), tid = String(f.tid ?? '');
  const back = (ok: boolean) => c.redirect(`${config.publicUrl}/?order=${encodeURIComponent(orderId)}#${ok ? 'pay-done' : 'pay-fail'}`, 303);
  const o = orderId ? await db.get('orders', orderId) : null;
  if (!o) return back(false);
  if (o.status !== 'pending') return back(o.tid === tid); // 새로고침 등으로 두 번 온 경우
  if (String(f.authResultCode) !== '0000' || Number(f.amount) !== o.amount || !tid) return back(false);
  try {
    const r = await approve(tid, o.id, o.amount);
    if (!r.ok) {
      console.warn('[결제] 승인 실패', o.id, r.msg);
      return back(false);
    }
    await markPaid(o, tid);
    return back(true);
  } catch (e) {
    await alertError('결제 승인', e); // 승인 중 오류: 돈은 빠졌는데 주문이 안 바뀌었을 수 있어 운영자가 바로 확인
    return back(false);
  }
});

/* 개발 전용: 결제창 없이 결제완료로 (실서비스에서는 config.ts 가 mock 을 막음) */
orders.post('/:id/mock-pay', needUser, async c => {
  if (config.nicepay.mode !== 'mock') return notFound(c);
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.email !== c.var.user!.email || o.status !== 'pending') return notFound(c);
  await markPaid(o, 'MOCK-' + o.id);
  return c.json({ ok: true, order: toCustomer(o) });
});

/* 내 주문 목록 (결제 대기는 빼고 최신순) */
orders.get('/', needUser, async c => {
  const list = (await db.all('orders'))
    .filter(o => o.email === c.var.user!.email && o.status !== 'pending')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return c.json({ orders: list.map(toCustomer) });
});

orders.get('/:id', needUser, async c => {
  const o = await mine(c, c.req.param('id'));
  return o ? c.json({ order: toCustomer(o) }) : notFound(c);
});

/* 자료 제출 = 진단 시작 (이후 환불 불가 → 확인 체크 필수, 기록 남김) */
orders.post('/:id/submit', needUser, async c => {
  const o = await mine(c, c.req.param('id'));
  if (!o || o.email !== c.var.user!.email) return notFound(c);
  if (o.status !== 'paid' || o.refund) return c.json({ error: '이미 자료를 제출했거나 진행할 수 없는 신청입니다.' }, 409);
  const b = await c.req.json().catch(() => ({}));
  const info = { url: str(b.url, 500), repo: str(b.repo, 500), svc: str(b.svc, 300), worry: str(b.worry, 2000) };
  if (!info.url && !info.repo) return c.json({ error: '배포 주소나 저장소 주소 중 하나는 입력해 주세요.' }, 400);
  if (info.url.length > 500 || info.repo.length > 500 || info.svc.length > 300 || info.worry.length > 2000)
    return c.json({ error: '입력한 내용이 너무 깁니다.' }, 400);
  if (b.agree !== true) return c.json({ field: 'agree', error: '환불 안내를 확인하고 체크해 주세요.' }, 400);
  o.info = info;
  o.status = 'prep';
  o.prep = today();
  logTo(o, SUBMIT, o.email);
  await db.put('orders', o.id, o);
  await notifyStaff(
    `자료 제출 ${o.id} · 전달 기한 ${dueDay(o.prep)}`,
    `${o.applicant.name} (${o.applicant.phone})\n프로젝트: ${o.name}\n배포 주소: ${info.url || '-'}\n저장소: ${info.repo || '-'}\n외부 서비스: ${info.svc || '-'}\n걱정되는 점: ${info.worry || '-'}`,
  );
  return c.json({ ok: true, order: toCustomer(o) });
});

/* 보고서 받기 (주인·관리자만, 저장 안 되게) */
orders.get('/:id/report', needUser, async c => {
  const o = await mine(c, c.req.param('id'));
  if (!o?.report) return notFound(c);
  const data = await files.get(o.report.key);
  if (!data) return notFound(c);
  return c.body(new Uint8Array(data), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent(o.report.name)}`,
    'Cache-Control': 'private, no-store',
  });
});

