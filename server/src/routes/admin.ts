// 관리자: 신청 목록·상세, 보고서 올리기·다시 올리기, 보완 요청·받음(전달 기한 멈춤), 메모, 자료 파기(기한 전 직접), 환불
// 관리자 여부는 서버가 ADMIN_EMAILS 로만 정해요. 모든 처리는 처리 기록(처리자 = 관리자 이메일)에 남아요.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { db } from '../db.ts';
import { files } from '../files.ts';
import { cancel } from '../nicepay.ts';
import { alertError } from '../mail.ts';
import { type Vars, needAdmin } from '../auth.ts';
import { today, bizDaysBetween, dueDay, holdEnd } from '../days.ts';
import { logTo, toAdmin, purge, markPaid, REFUND_REASONS, refundReasonsFor } from '../orders.ts';
import { CANCEL_BY_USER } from '../../../site/src/data.ts';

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

/* 보고서 올리기 → 전달완료. PDF 한 개, 20MB까지. 이름이 아니라 파일 앞부분(%PDF-)으로 진짜 PDF인지 확인
   전달완료 뒤 잘못 올린 파일은 자료 파기 전까지 다시 올려 바꿀 수 있음 (전달일·파기 기한은 그대로, 기록 남김) */
admin.post(
  '/orders/:id/report',
  bodyLimit({ maxSize: REPORT_MAX + 64 * 1024, onError: c => c.json({ error: '보고서는 20MB까지 올릴 수 있습니다.' }, 413) }),
  async c => {
    const o = await db.get('orders', c.req.param('id'));
    if (!o || o.status === 'pending') return c.json(notFound, 404);
    const replace = o.status === 'done';
    if (o.refund || o.purged || (o.status !== 'prep' && !replace)) return c.json({ error: '진단 중이거나 자료 파기 전인 신청에만 보고서를 올릴 수 있습니다.' }, 409);
    if (o.hold) return c.json({ error: '보완을 기다리는 중입니다. 보완 받음으로 바꾼 뒤 올려 주세요.' }, 409);
    const f = (await c.req.parseBody()).file;
    if (!(f instanceof File)) return c.json({ error: '보고서 PDF를 골라 주세요.' }, 400);
    if (f.size > REPORT_MAX) return c.json({ error: '보고서는 20MB까지 올릴 수 있습니다.' }, 413);
    const data = new Uint8Array(await f.arrayBuffer());
    if (!/\.pdf$/i.test(f.name) || new TextDecoder().decode(data.slice(0, 5)) !== '%PDF-')
      return c.json({ error: 'PDF 파일만 올릴 수 있습니다.' }, 400);
    const key = `reports/${o.id}.pdf`;
    await files.put(key, data);
    const name = f.name.replace(/[\\/\r\n"]/g, '_').slice(0, 120);
    const size = `${(f.size / 1048576).toFixed(1)}MB`;
    if (replace) {
      logTo(o, `보고서 다시 올림 (${o.report!.name} → ${name}, ${size})`, c.var.user!.email);
      o.report = { name, size: f.size, at: today(), key };
    } else {
      o.status = 'done';
      o.done = today();
      o.report = { name, size: f.size, at: o.done, key };
      logTo(o, `보고서 전달 (${name}, ${size})`, c.var.user!.email);
    }
    await db.put('orders', o.id, o);
    return c.json({ ok: true, order: toAdmin(o, true) });
  },
);

/* 고객이 올린 코드 ZIP 받기 (관리자만, 자료 파기 전까지). S3 면 5분짜리 임시 주소로 보내고, 로컬(개발)이면 직접 내려보냄.
   받을 때마다 처리 기록에 남김 → 누가 언제 고객 코드를 내려받았는지 증빙 (파기할 때 "사본 삭제" 확인과 짝) */
admin.get('/orders/:id/zip', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending' || !o.upload || !o.info?.zip || o.purged) return c.json(notFound, 404);
  logTo(o, `코드 ZIP 내려받음 (${o.upload.name})`, c.var.user!.email);
  await db.put('orders', o.id, o);
  const url = files.downloadUrl(o.upload.key, o.upload.name);
  if (url) return c.redirect(url, 302);
  const data = await files.get(o.upload.key);
  if (!data) return c.json(notFound, 404);
  return c.body(new Uint8Array(data), 200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="code.zip"; filename*=UTF-8''${encodeURIComponent(o.upload.name)}`,
    'Cache-Control': 'private, no-store',
  });
});

/* 보완 요청: 자료가 부족하거나 접근이 안 될 때 (고객에게는 담당자가 전화). 요청일을 남기고 전달 기한을 멈춤 */
admin.post('/orders/:id/hold', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  if (o.status !== 'prep' || o.refund) return c.json({ error: '진단 중인 신청에만 보완을 요청할 수 있습니다.' }, 409);
  if (o.hold) return c.json({ error: '이미 보완을 기다리고 있습니다.' }, 409);
  const b = await c.req.json().catch(() => ({}));
  const what = String(b.what ?? '').trim();
  if (!what) return c.json({ field: 'what', error: '무엇을 보완해 달라고 했는지 적어 주세요.' }, 400);
  if (what.length > 200) return c.json({ field: 'what', error: '200자까지 쓸 수 있습니다.' }, 400);
  o.hold = { at: today(), what };
  logTo(o, `보완 요청 · ${what} (전달 기한 멈춤, 보완이 없으면 ${holdEnd(o.hold.at)}부터 계약 해지·환불 가능)`, c.var.user!.email);
  await db.put('orders', o.id, o);
  return c.json({ ok: true, order: toAdmin(o, !!(await db.get('users', o.email))) });
});

/* 보완 받음: 멈췄던 영업일만큼 전달 기한을 미룸 */
admin.post('/orders/:id/resume', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  if (!o.hold || o.refund) return c.json({ error: '보완을 기다리는 신청이 아닙니다.' }, 409);
  const n = bizDaysBetween(o.hold.at, today());
  o.paused = (o.paused || 0) + n;
  o.hold = undefined;
  logTo(o, `보완 받음 → 진단 다시 시작 (멈춘 영업일 ${n}일, 새 전달 기한 ${dueDay(o.prep!, o.paused)})`, c.var.user!.email);
  await db.put('orders', o.id, o);
  return c.json({ ok: true, order: toAdmin(o, !!(await db.get('users', o.email))) });
});

/* 메모: 전화(보고서 전달 안내·보완 요청·결과 브리핑) 같은 일을 처리 기록에 남김. 분쟁 때 증빙 */
admin.post('/orders/:id/note', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  const b = await c.req.json().catch(() => ({}));
  const text = String(b.text ?? '').trim();
  if (!text) return c.json({ field: 'text', error: '메모를 적어 주세요.' }, 400);
  if (text.length > 200) return c.json({ field: 'text', error: '200자까지 쓸 수 있습니다.' }, 400);
  logTo(o, `메모 · ${text}`, c.var.user!.email);
  await db.put('orders', o.id, o);
  return c.json({ ok: true, order: toAdmin(o, !!(await db.get('users', o.email))) });
});

/* 무통장입금 확인: 통장에서 입금자명·금액을 본 관리자가 결제완료로 (결제 완료 메일은 카드와 같이) */
admin.post('/orders/:id/deposit', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  const b = await c.req.json().catch(() => ({}));
  if (b.confirm !== true) return c.json({ field: 'confirm', error: '통장에서 확인한 뒤 체크해 주세요.' }, 400);
  // 기한이 지나 자동 취소된 신청도, 실제로 입금됐다면 확인할 수 있게 (늦은 입금)
  if (o.status !== 'wait') return c.json({ error: '입금을 기다리는 신청이 아닙니다.' }, 409);
  if (o.cancel) logTo(o, `취소된 신청에 늦게 입금 → 취소 되돌림 (${o.cancel.why})`, c.var.user!.email);
  o.cancel = undefined;
  await markPaid(o, undefined, c.var.user!.email);
  return c.json({ ok: true, order: toAdmin(o, !!(await db.get('users', o.email))) });
});

/* 입금 전 취소를 관리자가 대신 (고객이 전화로 요청) */
admin.post('/orders/:id/cancel', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  if (o.status !== 'wait' || o.cancel) return c.json({ error: '입금을 기다리는 신청만 취소할 수 있습니다.' }, 409);
  o.cancel = { at: today(), why: CANCEL_BY_USER };
  logTo(o, `${CANCEL_BY_USER} (관리자가 대신 처리)`, c.var.user!.email);
  await db.put('orders', o.id, o);
  return c.json({ ok: true, order: toAdmin(o, !!(await db.get('users', o.email))) });
});

/* 현금영수증·세금계산서 발급 표시 (발급은 홈택스에서 직접, 여기는 기록만) */
admin.post('/orders/:id/tax-issued', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  if (o.tax === '없음' || o.status === 'wait' || o.taxIssued) return c.json({ error: '발급할 증빙이 없거나 이미 표시했습니다.' }, 409);
  o.taxIssued = today();
  logTo(o, `${o.tax} 발급 (홈택스)`, c.var.user!.email);
  await db.put('orders', o.id, o);
  return c.json({ ok: true, order: toAdmin(o, !!(await db.get('users', o.email))) });
});

/* 기한 전에 직접 파기 (평소에는 보고서 전달 180일 뒤 자동) */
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

/* 전액 환불: 카드·간편결제는 나이스페이 취소가 성공했을 때만 기록.
   무통장입금은 관리자가 고객 계좌로 직접 이체한 뒤 그 계좌를 적어 기록 (전자상거래법 제18조: 3영업일 안) */
admin.post('/orders/:id/refund', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  if (o.refund) return c.json({ error: '이미 환불했습니다.' }, 409);
  const b = await c.req.json().catch(() => ({}));
  const reason = String(b.reason ?? '');
  if (!REFUND_REASONS.includes(reason)) return c.json({ field: 'reason', error: '환불 사유를 골라 주세요.' }, 400);
  // 상태별로 고를 수 있는 사유만 (화면과 같은 함수). 약관 제7조: 보완 없음 사유는 요청한 지 7일이 지나야 함
  const holdExpired = !!o.hold && today() >= holdEnd(o.hold.at);
  if (!refundReasonsFor(o.status, holdExpired).includes(reason))
    return c.json({ field: 'reason', error: reason === REFUND_REASONS[3] ? '보완을 요청한 지 7일이 지난 신청만 이 사유로 환불할 수 있습니다.' : '지금 상태에서는 고를 수 없는 환불 사유입니다.' }, 400);
  let account: string | undefined;
  if (o.method === '계좌이체') {
    account = String(b.account ?? '').trim();
    if (!account) return c.json({ field: 'account', error: '돌려줄 계좌를 적어 주세요.' }, 400);
    if (account.length > 60) return c.json({ field: 'account', error: '60자까지 쓸 수 있습니다.' }, 400);
  } else {
    try {
      const r = await cancel(o.tid, o.id, reason);
      if (!r.ok) return c.json({ error: `결제 취소에 실패했습니다: ${r.msg}` }, 502);
    } catch (e) {
      await alertError('환불(결제 취소)', e);
      return c.json({ error: '결제사 연결에 실패했습니다. 잠시 후 다시 시도해 주세요.' }, 502);
    }
  }
  o.refund = { at: today(), reason, account };
  o.hold = undefined;
  logTo(o, `전액 환불 · ${reason}${account ? ` (계좌로 직접 이체: ${account})` : ''}`, c.var.user!.email);
  // 자료를 내기 전에 환불: 올려 두기만 한 ZIP 이 있으면 바로 지움 (자료를 낸 뒤 환불은 180일 뒤 자동 파기)
  if (!o.info && o.upload) {
    await files.delPrefix(`uploads/${o.id}`);
    o.upload = undefined;
    logTo(o, '올려 두었던 코드 파일 삭제 (자료 제출 전 환불)', '시스템');
  }
  await db.put('orders', o.id, o);
  return c.json({ ok: true, order: toAdmin(o, !!(await db.get('users', o.email))) });
});
