// 주문(진단 신청) 공통 처리: 주문번호, 처리 기록, 화면에 보낼 모양, 결제 확정, 자료 파기
import { randomInt } from 'node:crypto';
import { config } from './config.ts';
import { db } from './db.ts';
import { files } from './files.ts';
import { sendMail, notifyStaff } from './mail.ts';
import { today, stamp, dueDay, purgeDay } from './days.ts';
import type { OrderDoc } from './types.ts';
import { bankLine } from '../../site/src/data.ts';
import { CANCEL_EXPIRED, bankDueText } from '../../site/src/data.ts';

/** 처리 기록 문구 (화면 store.ts 와 같은 문구) */
export const PAID = '결제 완료 (환불 규정·진단 시작 후 환불 불가 안내에 동의)';
/** 무통장입금: 신청 때 / 관리자가 통장에서 입금을 확인했을 때 (화면 store.ts 와 같은 문구) */
export const BANK_APPLY = (due: string, depositor: string) => `무통장입금 신청 (입금자명 ${depositor}, 입금 기한 ${due}, 환불 규정·진단 시작 후 환불 불가 안내에 동의)`;
export const BANK_OK = '입금 확인 → 결제 완료';
export const SUBMIT = '고객이 자료 제출 → 진단 시작 (환불 불가 안내 확인)';

/** 환불 사유·상태별 고를 수 있는 사유: 화면과 같은 목록 (site/src/data.ts) */
export { REFUND_REASONS, refundReasonsFor } from '../../site/src/data.ts';

/** 주문번호: NL-261201-K7Q2XM — 날짜 + 짐작할 수 없는 6자 (번호만 바꿔 남의 주문을 찾을 수 없게) */
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newOrderId = () =>
  'NL-' + today().replace(/\./g, '').slice(2) + '-' + Array.from({ length: 6 }, () => ABC[randomInt(ABC.length)]).join('');

/** 처리 기록 남기기. 시각·처리자는 서버가 정해요 */
export const logTo = (o: OrderDoc, what: string, by: string) => o.log.push({ at: stamp(), by, what });

/** 고객에게 보낼 모양 (거래 번호·파일 위치 같은 내부 값은 빼요) */
export function toCustomer(o: OrderDoc) {
  const { tid: _t, email: _e, createdAt: _c, upload: _u, report, ...rest } = o;
  // 보완을 기다리는 동안은 전달 기한이 멈춰 있어 날짜를 보내지 않음 (화면은 hold 로 안내)
  return { ...rest, report: report && { name: report.name, size: report.size, at: report.at }, due: o.prep && !o.hold ? dueDay(o.prep, o.paused) : undefined };
}

/** 관리자에게 보낼 모양 */
export function toAdmin(o: OrderDoc, member: boolean) {
  return {
    ...toCustomer(o),
    email: o.email,
    member,
    purgeDue: !o.purged ? purgeFrom(o) && purgeDay(purgeFrom(o)!) : undefined,
  };
}

/* ───── 무통장입금 안내 메일 (신청 직후). 화면 checkout.ts bankInfo 와 같은 내용 ───── */
export async function sendBankInfo(o: OrderDoc) {
  await sendMail({
    to: o.applicant.email,
    subject: `[노바링크] 입금 안내 (${o.id})`,
    text: [
      `${o.applicant.name}님, 진단 신청이 접수되었습니다. 아래 계좌로 입금해 주세요.`,
      '',
      `입금 계좌: ${bankLine()}`,
      `입금 금액: ${o.amount.toLocaleString('ko-KR')}원 (부가세 포함)`,
      `입금자명: ${o.bank!.depositor}`,
      `입금 기한: ${bankDueText(o.bank!.due)}까지`,
      `주문번호: ${o.id} (프로젝트: ${o.name})`,
      '',
      '입금이 확인되면 결제완료로 바뀌고, 그때부터 마이페이지에서 프로젝트 자료를 보낼 수 있습니다. 기한까지 입금이 없으면 신청은 자동으로 취소됩니다.',
      '',
      '노바링크 · 070-7537-0823 · connect@novalink.co.kr',
    ].join('\n'),
  });
  await notifyStaff(`새 무통장입금 신청 ${o.id}`, `${o.applicant.name} (${o.applicant.email}, ${o.applicant.phone})\n입금자명: ${o.bank!.depositor} · 기한 ${o.bank!.due}\n증빙: ${o.tax}`);
}

/* ───── 결제 확정 (나이스페이 승인 성공 뒤, 또는 관리자가 무통장입금을 확인한 뒤) ───── */
export async function markPaid(o: OrderDoc, tid: string | undefined, by = o.email) {
  o.status = 'paid';
  o.paid = today();
  o.tid = tid;
  logTo(o, tid ? PAID : BANK_OK, by);
  await db.put('orders', o.id, o);
  // 계약 내용 안내 (전자상거래법 제13조: 계약 뒤 계약 내용을 문서로). 메일이 실패해도 결제는 그대로
  await sendMail({
    to: o.applicant.email,
    subject: `[노바링크] 진단 신청이 접수되었습니다 (${o.id})`,
    text: [
      `${o.applicant.name}님, ${tid ? '결제가 완료되었습니다' : '입금이 확인되었습니다'}.`,
      '',
      `주문번호: ${o.id}`,
      `상품: ${config.goodsName} (프로젝트: ${o.name})`,
      `결제 금액: ${o.amount.toLocaleString('ko-KR')}원 (부가세 포함, ${tid ? o.method : '무통장입금'})`,
      `결제일: ${o.paid}`,
      '',
      '이제 마이페이지에서 프로젝트 자료를 보내 주세요. 자료를 보낸 날부터 7영업일 안에 보고서를 전달합니다.',
      '자료를 보내기 전까지는 전액 환불되며, 자료를 보내면 진단이 시작되어 환불할 수 없습니다.',
      `환불 규정: ${config.publicUrl}/#refund`,
      '',
      '노바링크 · 070-7537-0823 · connect@novalink.co.kr',
    ].join('\n'),
  });
  await notifyStaff(`새 결제 ${o.id}`, `${o.applicant.name} (${o.applicant.email}, ${o.applicant.phone})\n프로젝트: ${o.name}\n자료 제출을 기다리는 중입니다.`);
}

/* ───── 진단 자료 파기 ───── */
/** 파기 기준일: 보고서 전달일, 자료를 낸 뒤 환불했으면 환불일 */
const purgeFrom = (o: OrderDoc) => o.done || (o.refund && o.info ? o.refund.at : undefined);

export async function purge(o: OrderDoc, by: string, what: string) {
  o.info = undefined;
  o.svcUrl = o.desc = o.note = undefined; // 신청 때 받은 서비스 주소·설명·따로 알려 준 점도 진단 자료
  o.upload = undefined;
  o.purged = today();
  await files.delPrefix(`uploads/${o.id}`); // 고객이 올린 코드 ZIP (S3 면 이 주문 폴더의 파일 전부)
  logTo(o, what, by);
  await db.put('orders', o.id, o);
}

/** 기한이 된 진단 자료를 지움 (서버가 켜질 때 + 한 시간마다). 고객에게 따로 알리지 않아요 */
export async function runPurge(now = Date.now()) {
  const t = today(now);
  let n = 0;
  for (const o of await db.all('orders')) {
    // 입금 기한(그날 자정)이 지난 무통장입금 신청은 자동 취소하고 메일로 알림
    if (o.status === 'wait' && !o.cancel && o.bank && o.bank.due < stamp(now)) {
      o.cancel = { at: t, why: CANCEL_EXPIRED };
      logTo(o, `${CANCEL_EXPIRED} (기한 ${o.bank.due})`, '시스템');
      await db.put('orders', o.id, o);
      await sendMail({
        to: o.applicant.email,
        subject: `[노바링크] 입금 기한이 지나 신청이 취소되었습니다 (${o.id})`,
        text: [`${o.applicant.name}님, ${bankDueText(o.bank.due)}까지 입금이 확인되지 않아 진단 신청(${o.name})이 취소되었습니다.`, '이미 입금하셨다면 연락 주세요. 확인 후 바로 처리해 드립니다.', '', '노바링크 · 070-7537-0823 · connect@novalink.co.kr'].join('\n'),
      });
      continue;
    }
    const from = purgeFrom(o);
    if (!o.purged && from && purgeDay(from) <= t) {
      await purge(o, '시스템', `진단 자료 자동 파기 (기한 ${purgeDay(from)}, 받은 파일·접근 정보 삭제)`);
      n++;
    }
  }
  return n;
}
