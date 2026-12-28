// 주문(진단 신청) 공통 처리: 주문번호, 처리 기록, 화면에 보낼 모양, 결제 확정, 자료 파기
import { randomInt } from 'node:crypto';
import { config } from './config.ts';
import { db } from './db.ts';
import { files } from './files.ts';
import { sendLater, notifyStaff } from './mail.ts';
import { sendKakao } from './kakao.ts';
import { bankInfoMail, paidMail, expiredMail } from './mailHtml.ts';
import { sendLead, leadEventId } from './metaCapi.ts';
import { today, stamp, dueDay, purgeDay, addDays } from './days.ts';
import { openOr, sealOld } from './secret.ts';
import { maskAccount } from '../../shared/validate.ts';
import type { OrderDoc } from './types.ts';
import { CANCEL_EXPIRED } from '../../shared/data.ts';

/** 처리 기록 문구 (체험판 site/src/api/demo.ts 와 같은 문구) */
export const PAID = '결제 완료 (환불 규정·진단 시작 후 환불 불가 안내에 동의)';
/** 무통장입금: 신청 때 / 관리자가 통장에서 입금을 확인했을 때 (체험판 site/src/api/demo.ts 와 같은 문구) */
export const BANK_APPLY = (due: string, depositor: string) => `무통장입금 신청 (입금자명 ${depositor}, 입금 기한 ${due}, 환불 규정·진단 시작 후 환불 불가 안내에 동의)`;
export const BANK_OK = '입금 확인 → 결제 완료';
export const SUBMIT = '고객이 자료 제출 → 진단 시작 (환불 불가 안내 확인)';

/** 환불 사유·상태별 고를 수 있는 사유: 화면과 같은 목록 (shared/data.ts) */
export { REFUND_REASONS, refundReasonsFor } from '../../shared/data.ts';

/** 주문번호: NL-261201-K7Q2XM — 날짜 + 짐작할 수 없는 6자 (번호만 바꿔 남의 주문을 찾을 수 없게) */
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newOrderId = () =>
  'NL-' + today().replace(/\./g, '').slice(2) + '-' + Array.from({ length: 6 }, () => ABC[randomInt(ABC.length)]).join('');

/** 처리 기록 남기기. 시각·처리자는 서버가 정해요 */
export const logTo = (o: OrderDoc, what: string, by: string) => o.log.push({ at: stamp(), by, what });

/* ───── 주문 하나는 한 번에 한 요청만 고쳐요 ─────
   주문을 읽고 → 검사하고 → 저장하는 사이에 다른 요청이 끼면(환불 두 번 누르기, 자료 제출과 환불이 동시에, 결제 결과가 두 번 옴)
   둘 다 "아직 안 됨"으로 보고 같은 일을 두 번 해요. 그래서 주문번호마다 줄을 세워 하나씩 처리해요.
   줄은 이 서버 프로세스 안에만 있어요 → 서버는 하나(pm2 fork 1개)로만 돌려요. 여러 개로 늘리면 DB 트랜잭션으로 바꿔야 해요.
   줄 안에서는 주문을 반드시 DB 에서 새로 읽어요 (줄 서기 전에 읽은 값은 이미 바뀌었을 수 있음) */
const lines = new Map<string, Promise<unknown>>();
export function oneAtATime<T>(id: string, work: () => Promise<T>): Promise<T> {
  const before = lines.get(id) ?? Promise.resolve();
  const run = before.then(work);
  const tail = run.catch(() => {});
  lines.set(id, tail);
  void tail.then(() => {
    if (lines.get(id) === tail) lines.delete(id);
  });
  return run;
}

/** 고객에게 보낼 모양 (거래 번호·파일 위치·처리 기록 같은 내부 값은 빼요)
    처리 기록(log)에는 관리자 메모·관리자 이메일·"코드 ZIP 내려받음" 같은 내부 기록이 있어 관리자에게만 보내요 */
export function toCustomer(o: OrderDoc) {
  const { tid: _t, email: _e, createdAt: _c, upload: _u, log: _l, ad: _a, report, info, refundReq, refund, ...rest } = o;
  /** 환불 계좌는 가린 번호만 (전체는 관리자 상세에서만) */
  const masked = <T extends { account?: string }>(r: T | undefined): T | undefined =>
    r && { ...r, account: r.account && maskAccount(openOr(r.account, o.id)!) };
  // 보완을 기다리는 동안은 전달 기한이 멈춰 있어 날짜를 보내지 않음 (화면은 hold 로 안내)
  return { ...rest,
    refundReq: masked(refundReq), refund: masked(refund),
    // 점검용 계정(비밀번호)은 냈는지만 알림
    info: info && { ...info, accounts: info.accounts && '제출함' },
    leadId: leadEventId(o.id), applied: o.createdAt.slice(0, 10), report: report && { name: report.name, size: report.size, at: report.at }, due: o.prep && !o.hold ? dueDay(o.prep, o.paused) : undefined };
}

/** 관리자가 신청 하나를 열었을 때만: 환불 계좌 전체와 점검용 계정을 풀어서 */
export function toAdminDetail(o: OrderDoc) {
  const full = <T extends { account?: string }>(r: T | undefined): T | undefined => r && { ...r, account: openOr(r.account, o.id) };
  return { ...toAdmin(o), refundReq: full(o.refundReq), refund: full(o.refund), info: o.info && { ...o.info, accounts: openOr(o.info.accounts, o.id) } };
}

/** 암호화하기 전에 저장된 환불 계좌·점검용 계정을 암호화로 바꿈 (서버가 켜질 때). 이미 바꾼 것은 건너뜀 */
export async function sealOldOrders() {
  let n = 0;
  for (const listed of await db.all('orders')) {
    if (!sealOld(listed)) continue;
    n += await oneAtATime(listed.id, async () => {
      const o = await db.get('orders', listed.id);
      if (!o || !sealOld(o)) return 0;
      await db.put('orders', o.id, o);
      return 1;
    });
  }
  return n;
}

/** 관리자 목록에 보낼 모양 (환불 계좌는 가린 번호, 점검용 계정은 냈는지만) */
export function toAdmin(o: OrderDoc) {
  return {
    ...toCustomer(o),
    // 탈퇴한 고객의 주문은 email 이 비어 있어요(계정과 연결 끊음) → 신청 당시 이메일을 보여 줌
    email: o.email || o.applicant.email,
    // 회원인지: 탈퇴하면 주문의 email 을 비우므로 그것만 보면 돼요 (회원 목록을 따로 읽지 않음)
    member: !!o.email,
    log: o.log,
    purgeDue: !o.purged ? purgeFrom(o) && purgeDay(purgeFrom(o)!) : undefined,
  };
}

const won = (o: OrderDoc) => `${o.amount.toLocaleString('ko-KR')}원`;

/* ───── 무통장입금 안내 메일 (신청 직후). 화면 checkout.ts bankInfo 와 같은 내용 ───── */
export function sendBankInfo(o: OrderDoc) {
  sendLater({ to: o.applicant.email, ...bankInfoMail(o, config.publicUrl) });
  notifyStaff(`새 무통장입금 신청 ${o.id}`, `${o.applicant.name} (${o.applicant.email}, ${o.applicant.phone})
입금자명: ${o.bank!.depositor} · 기한 ${o.bank!.due}
금액: ${won(o)}
증빙: ${o.tax}

통장에서 입금을 확인한 뒤 관리자 화면에서 「입금 확인」을 눌러 주세요.
${config.publicUrl}/admin`);
}

/* ───── 결제 확정 (나이스페이 승인 성공 뒤, 또는 관리자가 무통장입금을 확인한 뒤) ───── */
export async function markPaid(o: OrderDoc, tid: string | undefined, by = o.email) {
  o.status = 'paid';
  o.paid = today();
  o.paidAt = stamp();
  o.tid = tid;
  logTo(o, tid ? PAID : BANK_OK, by);
  const ad = o.ad;
  o.ad = undefined; // 광고 단서는 한 번 쓰고 지움
  await db.put('orders', o.id, o);
  sendLead(o, ad, !!tid); // 메타 잠재고객 1건. 기다리지 않음 (메타가 느려도 결제 처리는 바로 끝남)
  // 계약 내용 안내 (전자상거래법 제13조: 계약 뒤 계약 내용을 문서로). 기다리지 않고 보냄, 메일이 실패해도 결제는 그대로
  sendLater({ to: o.applicant.email, ...paidMail(o, config.publicUrl, config.goodsName) });
  notifyStaff(`새 결제 ${o.id}`, `${o.applicant.name} (${o.applicant.email}, ${o.applicant.phone})
프로젝트: ${o.name}
결제: ${won(o)} · ${tid ? o.method : '계좌이체 (입금 확인)'}

고객의 자료 제출을 기다리는 중입니다.
${config.publicUrl}/admin`);
  void tellPaid(o);
}

/** 결제 완료 알림톡 (카드는 승인 직후, 계좌이체는 관리자가 입금을 확인한 직후). 기다리지 않아서 카카오가 느려도 결제 화면은 바로 넘어가요.
    결과는 처리 기록에. 보내는 사이 고객이 자료를 냈을 수 있어, 줄을 서서 주문을 새로 읽은 뒤 기록만 더해요 */
async function tellPaid(o: OrderDoc) {
  if (!config.kakao.paid) return;
  try {
    const r = await sendKakao({ template: 'VC_PAID', to: o.applicant.phone, params: { 이름: o.applicant.name, 프로젝트: o.name, 금액: o.amount.toLocaleString('ko-KR') } });
    await oneAtATime(o.id, async () => {
      const now = await db.get('orders', o.id);
      if (!now) return;
      logTo(now, r.ok ? '고객 알림 · 결제 완료 (알림톡·메일)' : `고객 알림 · 결제 완료 (알림톡 실패: ${r.msg} → 메일만 보냄)`, '시스템');
      await db.put('orders', now.id, now);
    });
  } catch (e) {
    console.error('[알림톡] 결제 완료 기록 실패', o.id, e);
  }
}

/* ───── 진단 자료 파기 ───── */
/** 파기 기준일: 보고서 전달일, 자료를 낸 뒤 환불했으면 환불일 */
const purgeFrom = (o: OrderDoc) => o.done || (o.refund && o.info ? o.refund.at : undefined);

/** 자료를 내기 전에 환불한 신청: 환불 다음 날이 지나면 바로 파기.
    환불할 때 올려 둔 ZIP 을 지우지만, 고객이 받아 둔 업로드 양식(1시간 유효)으로 그 뒤에 또 올릴 수 있어서 한 번 더 지움.
    신청 때 적은 서비스 주소·설명도 진단에 안 쓰였으니 함께 지움 */
const refundedEarly = (o: OrderDoc, t: string) => !!o.refund && !o.info && addDays(o.refund.at, 1) < t;

export async function purge(o: OrderDoc, by: string, what: string) {
  o.info = undefined;
  o.svcUrl = o.desc = o.note = undefined; // 신청 때 받은 서비스 주소·설명·따로 알려 준 점도 진단 자료
  o.upload = undefined;
  o.purged = today();
  await files.delPrefix(`uploads/${o.id}`); // 고객이 올린 코드 ZIP (S3 면 이 주문 폴더의 파일 전부)
  logTo(o, what, by);
  await db.put('orders', o.id, o);
}

/** 입금 기한이 지난 신청 취소 · 결제창만 열고 끝낸 신청 정리 · 기한이 된 진단 자료 파기. 고객에게는 기한 취소만 알려요.
    daily=false(한 시간마다): 입금 대기·결제창 신청만 골라 읽음 (기한 취소는 시각 단위라 자주 봐야 함)
    daily=true(켜질 때 + 하루 한 번): 전체를 읽어 자료 파기까지 (파기는 날짜 단위라 하루 한 번이면 충분).
    주문은 5년 보관이라 계속 쌓여요. 한 시간마다 전체를 읽으면 Firestore 읽기가 주문 수 × 24번/일로 늘어나서 나눴어요 */
export async function runPurge(now = Date.now(), daily = true) {
  const t = today(now);
  const expired = (o: OrderDoc) => o.status === 'wait' && !o.cancel && !!o.bank && o.bank.due < stamp(now);
  const due = (o: OrderDoc) => {
    const from = purgeFrom(o);
    return !o.purged && ((!!from && purgeDay(from) <= t) || refundedEarly(o, t));
  };
  /** 결제창만 열고 끝내지 않은 신청 (진단 신청 화면에 들어올 때마다 하나씩 생김. 고객·관리자 누구에게도 안 보임) */
  const abandoned = (o: OrderDoc) => o.status === 'pending' && o.createdAt < stamp(now - 86400_000);
  let n = 0;
  const list = daily ? await db.all('orders') : [...(await db.where('orders', 'status', 'pending')), ...(await db.where('orders', 'status', 'wait'))];
  for (const listed of list) {
    // 입금되지 않은 신청의 광고 단서(접속 IP·브라우저)는 30일 뒤 지움
    const oldAd = (o: OrderDoc) => !!o.ad && o.createdAt < stamp(now - 30 * 86400_000);
    if (daily && oldAd(listed)) {
      await oneAtATime(listed.id, async () => {
        const o = await db.get('orders', listed.id);
        if (o && oldAd(o)) { o.ad = undefined; await db.put('orders', o.id, o); }
      });
    }
    if (abandoned(listed)) {
      // 하루 지나면 지움 (결제 결과는 몇 분 안에 와요). 그대로 두면 DB 에 계속 쌓여 목록을 읽을 때마다 같이 읽혀요
      await oneAtATime(listed.id, async () => {
        const o = await db.get('orders', listed.id);
        if (o && abandoned(o)) await db.del('orders', o.id);
      });
      continue;
    }
    if (!expired(listed) && !due(listed)) continue;
    // 줄을 선 뒤 새로 읽어 다시 확인 (그사이 관리자가 입금 확인·파기했을 수 있음)
    n += await oneAtATime(listed.id, async () => {
      const o = await db.get('orders', listed.id);
      if (!o) return 0;
      // 입금 기한(신청 시각 + 5일, 분 단위)이 지난 무통장입금 신청은 자동 취소하고 메일로 알림
      if (expired(o)) {
        o.cancel = { at: t, why: CANCEL_EXPIRED };
        logTo(o, `${CANCEL_EXPIRED} (기한 ${o.bank!.due})`, '시스템');
        await db.put('orders', o.id, o);
        sendLater({ to: o.applicant.email, ...expiredMail(o, config.publicUrl) });
        return 0;
      }
      if (!due(o)) return 0;
      const from = purgeFrom(o);
      await purge(o, '시스템', from
        ? `진단 자료 자동 파기 (기한 ${purgeDay(from)}, 받은 파일·접근 정보 삭제)`
        : '자료 제출 전 환불 → 올려 두었던 파일·신청 때 적은 서비스 정보 자동 파기');
      return 1;
    });
  }
  return n;
}
