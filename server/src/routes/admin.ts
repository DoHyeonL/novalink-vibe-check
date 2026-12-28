// 관리자: 신청 목록·상세, 보고서 올리기·다시 올리기, 보완 요청·받음(전달 기한 멈춤), 메모, 자료 파기(기한 전 직접), 환불
// 보완 요청·보고서 전달·환불 완료는 고객에게 카카오 알림톡 + 메일(tellCustomer)
// 관리자 여부는 서버가 ADMIN_EMAILS 로만 정해요. 모든 처리는 처리 기록(처리자 = 관리자 이메일)에 남아요.
import { Hono, type Context } from 'hono';
import { db } from '../db.ts';
import { body } from '../body.ts';
import { files } from '../files.ts';
import { cancel, isCancelled } from '../nicepay.ts';
import { alertError, sendLater } from '../mail.ts';
import { sendKakao, type TemplateCode } from '../kakao.ts';
import { holdMail, reportMail, refundMail, type MailBody } from '../mailHtml.ts';
import { config } from '../config.ts';
import { type Vars, needAdmin } from '../auth.ts';
import { today, stamp, bizDaysBetween, dueDay, holdEnd, holdLastDay } from '../days.ts';
import { seal } from '../secret.ts';
import { maskAccount } from '../../../shared/validate.ts';
import { logTo, toAdmin, toAdminDetail, purge, markPaid, oneAtATime, REFUND_REASONS, refundReasonsFor } from '../orders.ts';
import { CANCEL_BY_USER, REPORT_MAX_MB, isPdfName } from '../../../shared/data.ts';
import type { OrderDoc } from '../types.ts';

export const admin = new Hono<{ Variables: Vars }>();
admin.use('*', needAdmin);

type C = Context<{ Variables: Vars }>;
const REPORT_MAX = REPORT_MAX_MB * 1048576;
const REPORT_TOO_BIG = `보고서는 ${REPORT_MAX_MB}MB까지 올릴 수 있습니다.`;
const PDF_ONLY = 'PDF 파일만 올릴 수 있습니다.';
const notFound = { error: '신청 내역을 찾을 수 없습니다.' };

/** 주문 하나를 고치는 관리자 기능의 공통 틀:
    주문번호마다 줄 서기 → 줄 안에서 새로 읽기 → 없거나 결제창 단계(pending)면 404 → 처리.
    처리 함수는 응답을 돌려주거나, 아무것도 안 돌려주면 "성공 + 바뀐 주문"으로 답해요 */
const onOrder = (work: (o: OrderDoc, c: C, by: string) => Promise<Response | void>) => (c: C) =>
  oneAtATime(c.req.param('id')!, async () => {
    const o = await db.get('orders', c.req.param('id')!);
    if (!o || o.status === 'pending') return c.json(notFound, 404);
    return (await work(o, c, c.var.user!.email)) ?? c.json({ ok: true, order: toAdminDetail(o) });
  });

/** 고객 알림: 카카오 알림톡 + 같은 내용 메일 (보완 요청·보고서 전달·환불 완료만).
    알림톡 결과는 처리 기록에 남겨요(약관 제7조 "회원에게 알림"의 증빙). 실패해도 관리자 처리는 그대로.
    탈퇴한 고객(email '')에게는 보내지 않음. 부른 뒤 주문을 저장해야 기록이 남아요 */
async function tellCustomer(o: OrderDoc, template: TemplateCode, params: Record<string, string>, mail: MailBody, what: string) {
  if (!o.email) return;
  sendLater({ to: o.applicant.email, ...mail });
  const r = await sendKakao({ template, to: o.applicant.phone, params: { 이름: o.applicant.name, 프로젝트: o.name, ...params } });
  logTo(o, r.ok ? `고객 알림 · ${what} (알림톡·메일)` : `고객 알림 · ${what} (알림톡 실패: ${r.msg} → 메일만 보냄, 전화로 확인해 주세요)`, '시스템');
}


admin.get('/orders', async c => {
  const list = (await db.all('orders'))
    .filter(o => o.status !== 'pending')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(toAdmin);
  return c.json({ orders: list, refundReasons: REFUND_REASONS });
});

admin.get('/orders/:id', async c => {
  const o = await db.get('orders', c.req.param('id'));
  if (!o || o.status === 'pending') return c.json(notFound, 404);
  return c.json({ order: toAdminDetail(o), refundReasons: REFUND_REASONS });
});

/** 지금 보고서를 올릴 수 없는 이유 (올릴 수 있으면 null) */
function reportBlocked(o: OrderDoc): string | null {
  if (o.refund || o.purged || (o.status !== 'prep' && o.status !== 'done')) return '진단 중이거나 자료 파기 전인 신청에만 보고서를 올릴 수 있습니다.';
  if (o.hold) return '보완을 기다리는 중입니다. 보완 받음으로 바꾼 뒤 올려 주세요.';
  // 탈퇴한 고객: 받을 사람이 없고, 보고서는 탈퇴 때 지웠어요(개인정보처리방침: 회원 탈퇴 때까지 보관)
  if (!o.email) return '탈퇴한 고객의 신청이라 보고서를 올릴 수 없습니다.';
  return null;
}
/** 관리자가 올리는 보고서의 임시 위치. 번호(at)만 화면과 주고받고 위치는 서버가 정함.
    uploads/ 아래라 올리다 만 파일은 진단 자료를 파기할 때 함께 지워져요 */
const reportTmp = (id: string, at: string) => `uploads/${id}/report-${at}`;

/* 보고서 올릴 곳 받기: 고객 ZIP 과 같은 방식으로 브라우저가 S3 로 바로 올려요 (서버 메모리가 작아 큰 파일을 거치지 않게) */
admin.post('/orders/:id/report/upload', onOrder(async (o, c) => {
  const no = reportBlocked(o);
  if (no) return c.json({ error: no }, 409);
  const b = await body(c), size = Number(b.size);
  if (!isPdfName(String(b.name ?? ''))) return c.json({ error: PDF_ONLY }, 400);
  if (!(size > 0)) return c.json({ error: '빈 파일입니다. 파일을 확인해 주세요.' }, 400);
  if (size > REPORT_MAX) return c.json({ error: REPORT_TOO_BIG }, 413);
  const at = String(Date.now());
  return c.json({ ...files.uploadForm(reportTmp(o.id, at), REPORT_MAX), at });
}));

/* 올린 보고서 전달 → 전달완료. PDF 만. 이름이 아니라 파일 앞부분(%PDF-)으로 진짜 PDF인지 확인(고객이 바로 열어 보므로)
   전달완료 뒤 잘못 올린 파일은 자료 파기 전까지 다시 올려 바꿀 수 있음 (전달일·파기 기한은 그대로, 기록 남김) */
admin.post('/orders/:id/report', onOrder(async (o, c, by) => {
  const no = reportBlocked(o);
  if (no) return c.json({ error: no }, 409);
  const b = await body(c);
  const at = String(b.at ?? ''), name = String(b.name ?? '').replace(/[\\/\r\n"]/g, '_').trim();
  if (!/^\d{13}$/.test(at) || !name) return c.json({ error: '보고서 파일을 골라 주세요.' }, 400);
  if (!isPdfName(name)) return c.json({ error: PDF_ONLY }, 400);
  if (name.length > 120) return c.json({ error: '파일 이름이 너무 깁니다. 120자 안으로 줄여 주세요.' }, 400);
  // 화면이 알려 준 크기를 믿지 않고 실제로 올라간 파일을 확인
  const tmp = reportTmp(o.id, at), bytes = await files.size(tmp);
  if (!bytes) return c.json({ error: '파일이 올라가지 않았습니다. 다시 올려 주세요.' }, 400);
  if (bytes > REPORT_MAX) return c.json({ error: REPORT_TOO_BIG }, 413);
  if ((await files.head(tmp, 5))?.toString('latin1') !== '%PDF-')
    return c.json({ error: 'PDF 파일이 손상되었거나 PDF가 아닙니다. 파일을 열어 확인해 주세요.' }, 400);
  const key = `reports/${o.id}`, before = o.report;
  await files.copy(tmp, key);
  await files.del(tmp);
  const size = `${(bytes / 1048576).toFixed(1)}MB`;
  if (o.status === 'done') {
    logTo(o, `보고서 다시 올림 (${before?.name ?? '없음'} → ${name}, ${size})`, by);
    o.report = { name, size: bytes, at: today(), key };
  } else {
    o.status = 'done';
    o.done = today();
    o.report = { name, size: bytes, at: o.done, key };
    logTo(o, `보고서 전달 (${name}, ${size})`, by);
    // 처음 전달할 때만 알림 (다시 올리기는 조용히)
    await tellCustomer(o, 'VC_REPORT', { 전달일: o.done! }, reportMail(o, config.publicUrl), '보고서 전달');
  }
  await db.put('orders', o.id, o);
  if (before && before.key !== key) await files.del(before.key); // 예전 위치(reports/<주문번호>.pdf)에 있던 파일
}));

/* 고객이 올린 코드 ZIP 받기 (관리자만, 자료 파기 전까지). S3 면 5분짜리 임시 주소로 보내고, 로컬(개발)이면 직접 내려보냄.
   받을 때마다 처리 기록에 남김 → 누가 언제 고객 코드를 내려받았는지 증빙 (파기할 때 "사본 삭제" 확인과 짝)
   ?check=1 은 받을 수 있는지만 확인(기록 안 남김): 화면이 먼저 물어보고, 안 되면 오류 파일 대신 안내 문구를 보여 줘요 */
admin.get('/orders/:id/zip', onOrder(async (o, c, by) => {
  if (o.purged) return c.json({ error: '진단 자료를 파기해서 ZIP 파일이 없습니다.' }, 404);
  if (!o.info?.zip || !o.upload) return c.json({ error: '고객이 ZIP 파일을 보내지 않은 신청입니다.' }, 404);
  // 저장소에서 실제로 있는지 (S3 수명 주기 230일 안전망으로 먼저 지워졌을 수 있음)
  if ((await files.size(o.upload.key)) === null)
    return c.json({ error: '보관 기간이 지나 ZIP 파일이 지워졌습니다. 필요하면 고객에게 다시 요청해 주세요.' }, 404);
  if (c.req.query('check')) return c.json({ ok: true });
  logTo(o, `코드 ZIP 내려받음 (${o.upload.name})`, by);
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
}));

/* 보완 요청: 자료가 부족하거나 접근이 안 될 때. 요청일을 남기고 전달 기한을 멈춤, 고객에게 알림톡·메일 */
admin.post('/orders/:id/hold', onOrder(async (o, c, by) => {
  if (o.status !== 'prep' || o.refund) return c.json({ error: '진단 중인 신청에만 보완을 요청할 수 있습니다.' }, 409);
  if (o.hold) return c.json({ error: '이미 보완을 기다리고 있습니다.' }, 409);
  const what = String((await body(c)).what ?? '').trim();
  if (!what) return c.json({ field: 'what', error: '무엇을 보완해 달라고 했는지 적어 주세요.' }, 400);
  if (what.length > 200) return c.json({ field: 'what', error: '200자까지 쓸 수 있습니다.' }, 400);
  o.hold = { at: today(), what };
  logTo(o, `보완 요청 · ${what} (전달 기한 멈춤, 보완이 없으면 ${holdEnd(o.hold.at)}부터 계약 해지·환불 가능)`, by);
  const last = holdLastDay(o.hold.at);
  await tellCustomer(o, 'VC_HOLD', { 요청내용: what, 기한: last }, holdMail(o, config.publicUrl, last), '자료 보완 요청');
  await db.put('orders', o.id, o);
}));

/* 보완 받음: 멈췄던 영업일만큼 전달 기한을 미룸 */
admin.post('/orders/:id/resume', onOrder(async (o, c, by) => {
  if (!o.hold || o.refund) return c.json({ error: '보완을 기다리는 신청이 아닙니다.' }, 409);
  const n = bizDaysBetween(o.hold.at, today());
  o.paused = (o.paused || 0) + n;
  o.hold = undefined;
  logTo(o, `보완 받음 → 진단 다시 시작 (멈춘 영업일 ${n}일, 새 전달 기한 ${dueDay(o.prep!, o.paused)})`, by);
  await db.put('orders', o.id, o);
}));

/* 메모: 전화(보고서 전달 안내·보완 요청·보완 자료 삭제) 같은 일을 처리 기록에 남김. 분쟁 때 증빙 */
admin.post('/orders/:id/note', onOrder(async (o, c, by) => {
  const text = String((await body(c)).text ?? '').trim();
  if (!text) return c.json({ field: 'text', error: '메모를 적어 주세요.' }, 400);
  if (text.length > 200) return c.json({ field: 'text', error: '200자까지 쓸 수 있습니다.' }, 400);
  logTo(o, `메모 · ${text}`, by);
  await db.put('orders', o.id, o);
}));

/* 무통장입금 확인: 통장에서 입금자명·금액을 본 관리자가 결제완료로 (결제 완료 메일은 카드와 같이) */
admin.post('/orders/:id/deposit', onOrder(async (o, c, by) => {
  if ((await body(c)).confirm !== true) return c.json({ field: 'confirm', error: '통장에서 확인한 뒤 체크해 주세요.' }, 400);
  // 기한이 지나 자동 취소된 신청도, 실제로 입금됐다면 확인할 수 있게 (늦은 입금)
  if (o.status !== 'wait') return c.json({ error: '입금을 기다리는 신청이 아닙니다.' }, 409);
  if (o.cancel) logTo(o, `취소된 신청에 늦게 입금 → 취소 되돌림 (${o.cancel.why})`, by);
  o.cancel = undefined;
  await markPaid(o, undefined, by);
}));

/* 입금 전 취소를 관리자가 대신 (고객이 전화로 요청) */
admin.post('/orders/:id/cancel', onOrder(async (o, c, by) => {
  if (o.status !== 'wait' || o.cancel) return c.json({ error: '입금을 기다리는 신청만 취소할 수 있습니다.' }, 409);
  o.cancel = { at: today(), why: CANCEL_BY_USER };
  logTo(o, `${CANCEL_BY_USER} (관리자가 대신 처리)`, by);
  await db.put('orders', o.id, o);
}));

/* 환불 요청 철회: 고객이 전화 등으로 "계속 진단받을게요" 하면 요청을 지움 → 다시 자료를 낼 수 있음 */
admin.post('/orders/:id/refund-request/withdraw', onOrder(async (o, c, by) => {
  if (o.status !== 'paid' || !o.refundReq || o.refund) return c.json({ error: '처리 중인 환불 요청이 없습니다.' }, 409);
  logTo(o, `환불 요청 철회 (고객 확인함, ${o.refundReq.at} 요청)`, by);
  o.refundReq = undefined;
  await db.put('orders', o.id, o);
}));

/* 현금영수증·세금계산서 발급 표시 (발급은 홈택스에서 직접, 여기는 기록만) */
admin.post('/orders/:id/tax-issued', onOrder(async (o, c, by) => {
  if (o.tax === '없음' || o.status === 'wait' || o.taxIssued) return c.json({ error: '발급할 증빙이 없거나 이미 표시했습니다.' }, 409);
  o.taxIssued = today();
  logTo(o, `${o.tax} 발급 (홈택스)`, by);
  await db.put('orders', o.id, o);
}));

/* 기한 전에 직접 파기 (평소에는 보고서 전달 180일 뒤 자동) */
admin.post('/orders/:id/purge', onOrder(async (o, c, by) => {
  if ((await body(c)).confirm !== true) return c.json({ field: 'confirm', error: '권한 반납과 사본 삭제를 마친 뒤 체크해 주세요.' }, 400);
  if (o.purged) return c.json({ error: '이미 파기했습니다.' }, 409);
  if (o.status !== 'done' && !o.refund) return c.json({ error: '보고서를 전달한 뒤에 파기할 수 있습니다.' }, 409);
  await purge(o, by, '진단 자료 파기 (기한 전 직접 처리: 저장소 권한 반납, 받은 파일·접근 정보 삭제)');
}));

/* 전액 환불: 카드는 나이스페이 취소가 성공했을 때만 기록.
   무통장입금은 관리자가 고객 계좌로 직접 이체한 뒤 그 계좌를 적어 기록 (전자상거래법 제18조: 3영업일 안) */
admin.post('/orders/:id/refund', onOrder(async (o, c, by) => {
  if (o.refund) return c.json({ error: '이미 환불했습니다.' }, 409);
  const b = await body(c);
  const reason = String(b.reason ?? '');
  if (!REFUND_REASONS.includes(reason)) return c.json({ field: 'reason', error: '환불 사유를 골라 주세요.' }, 400);
  // 상태별로 고를 수 있는 사유만 (화면과 같은 함수). 약관 제7조: 보완 없음 사유는 요청한 지 7일이 지나야 함
  const holdExpired = !!o.hold && today() >= holdEnd(o.hold.at);
  if (!refundReasonsFor(o.status, holdExpired).includes(reason))
    return c.json({ field: 'reason', error: reason === REFUND_REASONS[3] ? '보완을 요청한 지 7일이 지난 신청만 이 사유로 환불할 수 있습니다.' : '지금 상태에서는 고를 수 없는 환불 사유입니다.' }, 400);
  let account: string | undefined, already = false;
  if (o.method === '계좌이체') {
    account = String(b.account ?? '').trim();
    if (!account) return c.json({ field: 'account', error: '돌려줄 계좌를 적어 주세요.' }, 400);
    if (account.length > 60) return c.json({ field: 'account', error: '60자까지 쓸 수 있습니다.' }, 400);
  } else {
    const r = await cancel(o.tid, o.id, reason).catch(async e => {
      void alertError('환불(결제 취소)', e, true);
      return { ok: false as const, msg: '' };
    });
    if (!r.ok) {
      // 지난번에 나이스페이 취소는 됐는데 기록 저장이 실패했으면, 다시 누를 때 "이미 취소된 거래"로 실패해요.
      // 거래 상태를 조회해 이미 취소돼 있으면 환불 기록만 남겨요 (안 그러면 끝까지 기록할 수 없음)
      already = await isCancelled(o.tid);
      if (!already)
        return c.json({ error: r.msg ? `결제 취소에 실패했습니다: ${r.msg}` : '결제사 연결에 실패했습니다. 잠시 후 다시 시도해 주세요.' }, 502);
    }
  }
  o.refund = { at: today(), reason, account: account && seal(account, o.id), time: stamp() }; // time: 시트 환불일시
  o.hold = undefined;
  logTo(o, `전액 환불 · ${reason}${account ? ` (계좌로 직접 이체: ${maskAccount(account)})` : ''}${already ? ' (결제사에는 이미 취소돼 있어 기록만 남김)' : ''}`, by);
  // 자료를 내기 전에 환불: 올려 두기만 한 ZIP 이 있으면 바로 지움 (자료를 낸 뒤 환불은 180일 뒤 자동 파기)
  if (!o.info && o.upload) {
    await files.delPrefix(`uploads/${o.id}`);
    o.upload = undefined;
    logTo(o, '올려 두었던 코드 파일 삭제 (자료 제출 전 환불)', '시스템');
  }
  const how = account ? '계좌 이체' : '카드 결제 취소';
  await tellCustomer(o, 'VC_REFUND', { 금액: o.amount.toLocaleString('ko-KR'), 방법: how }, refundMail(o, config.publicUrl, how), '환불 완료');
  await db.put('orders', o.id, o);
}));
