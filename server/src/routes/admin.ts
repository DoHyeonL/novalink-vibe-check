// 관리자: 신청 목록·상세, 보고서 올리기, 자료 파기(기한 전 직접), 환불
// 관리자 여부는 서버가 ADMIN_EMAILS 로만 정해요. 모든 처리는 처리 기록(처리자 = 관리자 이메일)에 남아요.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { db } from '../db.ts';
import { files } from '../files.ts';
import { cancel } from '../nicepay.ts';
import { alertError } from '../mail.ts';
import { type Vars, needAdmin } from '../auth.ts';
import { today } from '../days.ts';
import { logTo, toAdmin, purge, REFUND_REASONS } from '../orders.ts';

export const admin = new Hono<{ Variables: Vars }>();
admin.use('*', needAdmin);

const REPORT_MAX = 20 * 1024 * 1024; // 보고서 PDF 한도 (화면과 같음)
const notFound = { error: '신청 내역을 찾을 수 없습니다.' };

admin.get('/orders', async c => {
  const members = new Set((await db.all('users')).map(u => u.email));
  const list = (await db.all('orders'))
    .filter(o => o.status !== 'pending')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(o => toAdmin(o, members.has(o.email)));
  return c.json({ orders: list, refundReasons: REFUND_REASONS });
});

admin.get('/orders/:id', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  return c.json({ order: toAdmin(o, !!(await db.get('users', o.email))), refundReasons: REFUND_REASONS });
});

/* 보고서 올리기 → 전달완료. PDF 한 개, 20MB까지. 이름이 아니라 파일 앞부분(%PDF-)으로 진짜 PDF인지 확인 */
admin.post(
  '/orders/:id/report',
  bodyLimit({ maxSize: REPORT_MAX + 64 * 1024, onError: c => c.json({ error: '보고서는 20MB까지 올릴 수 있습니다.' }, 413) }),
  async c => {
    const o = await db.get('orders', c.req.param('id'));
    if (!o || o.status === 'pending') return c.json(notFound, 404);
    if (o.status !== 'prep' || o.refund) return c.json({ error: '진단 중인 신청에만 보고서를 올릴 수 있습니다.' }, 409);
    const f = (await c.req.parseBody()).file;
    if (!(f instanceof File)) return c.json({ error: '보고서 PDF를 골라 주세요.' }, 400);
    if (f.size > REPORT_MAX) return c.json({ error: '보고서는 20MB까지 올릴 수 있습니다.' }, 413);
    const data = new Uint8Array(await f.arrayBuffer());
    if (!/\.pdf$/i.test(f.name) || new TextDecoder().decode(data.slice(0, 5)) !== '%PDF-')
      return c.json({ error: 'PDF 파일만 올릴 수 있습니다.' }, 400);
    const key = `reports/${o.id}.pdf`;
    await files.put(key, data);
    const name = f.name.replace(/[\\/\r\n"]/g, '_').slice(0, 120);
    o.status = 'done';
    o.done = today();
    o.report = { name, size: f.size, at: o.done, key };
    logTo(o, `보고서 전달 (${name}, ${(f.size / 1048576).toFixed(1)}MB)`, c.var.user!.email);
    await db.put('orders', o.id, o);
    return c.json({ ok: true, order: toAdmin(o, true) });
  },
);

/* 기한 전에 직접 파기 (평소에는 보고서 전달 14일 뒤 자동) */
admin.post('/orders/:id/purge', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  const b = await c.req.json().catch(() => ({}));
  if (b.confirm !== true) return c.json({ field: 'confirm', error: '권한 반납과 사본 삭제를 마친 뒤 체크해 주세요.' }, 400);
  if (o.purged) return c.json({ error: '이미 파기했습니다.' }, 409);
  if (o.status !== 'done' && !o.refund) return c.json({ error: '보고서를 전달한 뒤에 파기할 수 있습니다.' }, 409);
  await purge(o, c.var.user!.email, '진단 자료 파기 (기한 전 직접 처리: 저장소 권한 반납, 받은 파일·접근 정보 삭제)');
  return c.json({ ok: true, order: toAdmin(o, !!(await db.get('users', o.email))) });
});

/* 전액 환불: 나이스페이 취소가 성공했을 때만 기록 */
admin.post('/orders/:id/refund', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  if (o.refund) return c.json({ error: '이미 환불했습니다.' }, 409);
  const b = await c.req.json().catch(() => ({}));
  const reason = String(b.reason ?? '');
  if (!REFUND_REASONS.includes(reason)) return c.json({ field: 'reason', error: '환불 사유를 골라 주세요.' }, 400);
  if (reason === REFUND_REASONS[0] && o.status !== 'paid')
    return c.json({ field: 'reason', error: '자료를 제출한 신청은 이 사유로 환불할 수 없습니다.' }, 400);
  try {
    const r = await cancel(o.tid, o.id, reason);
    if (!r.ok) return c.json({ error: `결제 취소에 실패했습니다: ${r.msg}` }, 502);
  } catch (e) {
    await alertError('환불(결제 취소)', e);
    return c.json({ error: '결제사 연결에 실패했습니다. 잠시 후 다시 시도해 주세요.' }, 502);
  }
  o.refund = { at: today(), reason };
  logTo(o, `전액 환불 · ${reason}`, c.var.user!.email);
  await db.put('orders', o.id, o);
  return c.json({ ok: true, order: toAdmin(o, !!(await db.get('users', o.email))) });
});
