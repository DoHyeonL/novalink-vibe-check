// 이메일 발송 (Resend, 월 3,000통 무료). 키가 없으면(개발·테스트) 보내지 않고 outbox 에 쌓아 화면 대신 콘솔에 보여 줘요.
// 메일은 꼭 필요한 것만: 비밀번호 찾기 인증번호, 결제 완료(계약 내용), 입금 안내·기한 취소, 운영자 알림(새 결제·자료 제출), 서버 오류.
// 고객 메일 양식(HTML)은 mailHtml.ts 한 곳에 모아 둠.
// 보완 요청·보고서 전달·환불 완료는 카카오 알림톡(kakao.ts)과 같은 내용의 메일을 함께 보내요 (routes/admin.ts tellCustomer).
import { config, isTest } from './config.ts';
import { today } from './days.ts';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  /** 고객 메일은 디자인한 HTML(mailHtml.ts)도 함께. HTML 을 못 여는 메일 프로그램은 text 를 보여 줘요 */
  html?: string;
  replyTo?: string;
}

/** 개발·테스트에서 보낸 메일 (테스트가 인증번호를 꺼내 쓰는 곳) */
export const outbox: Mail[] = [];

export async function sendMail(m: Mail): Promise<boolean> {
  if (!config.mail.resendKey) {
    outbox.push(m);
    if (!isTest) console.log(`[메일·개발] ${m.to} · ${m.subject}\n${m.text}\n`);
    return true;
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.mail.resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.mail.from, to: [m.to], subject: m.subject, text: m.text, ...(m.html ? { html: m.html } : {}), reply_to: m.replyTo || config.mail.replyTo }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) console.error('[메일] 발송 실패', r.status, await r.text());
    return r.ok;
  } catch (e) {
    console.error('[메일] 발송 오류', e);
    return false;
  }
}

/** 기다리지 않고 보내기: 고객 응답이 메일 서버 속도(1통 최대 10초)에 묶이지 않게.
    sendMail 은 실패해도 오류를 내지 않아요(기록만). 개발·테스트의 outbox 에는 부르는 즉시 쌓여요 */
export const sendLater = (m: Mail) => void sendMail(m);

/** 운영자에게 알림 (기다리지 않음. 실패해도 고객 요청은 그대로 진행) */
export const notifyStaff = (subject: string, text: string, replyTo?: string) =>
  sendLater({ to: config.mail.staff, subject: `[진단] ${subject}`, text, replyTo });

/* 서버 오류 알림: 같은 오류는 10분에 한 번만 (메일 폭탄 방지). 고객 화면에는 내부 내용을 보여 주지 않아요 */
const lastAlert = new Map<string, number>();
/* 하루 30통까지: 누가 일부러 오류를 계속 내도 Resend 하루 한도(100통, 자사 사이트와 같이 씀)를 다 쓰지 못하게.
   넘으면 서버 로그에만 남겨요. 돈이 걸린 알림(money: 결제 자동 취소·환불 실패)은 사람이 바로 봐야 해서 상한에 걸리지 않고 세지도 않아요 */
export const ALERTS_PER_DAY = 30;
let alertDay = '', alertCount = 0;
export async function alertError(where: string, err: unknown, money = false) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`[오류] ${where}`, err);
  const key = where + msg;
  const now = Date.now();
  if ((lastAlert.get(key) || 0) > now - 600_000) return;
  // 10분 지난 기록은 지움 (오류 문구에 주문번호 등이 들어가 키가 계속 새로 생겨도 메모리가 쌓이지 않게)
  for (const [k, at] of lastAlert) if (at <= now - 600_000) lastAlert.delete(k);
  lastAlert.set(key, now);
  let last = false;
  if (!money) {
    if (alertDay !== today(now)) { alertDay = today(now); alertCount = 0; }
    if (alertCount >= ALERTS_PER_DAY) return;
    last = ++alertCount === ALERTS_PER_DAY;
  }
  await sendMail({
    to: config.mail.alert,
    subject: `[진단 사이트 오류] ${where}`,
    text: `${new Date(now).toISOString()}\n${where}\n\n${err instanceof Error ? err.stack : msg}${last ? `\n\n오늘 오류 메일이 ${ALERTS_PER_DAY}통이 되어 내일까지 더 보내지 않습니다(결제·환불 오류는 계속 보냄). 나머지는 서버 로그를 확인해 주세요.` : ''}`,
  });
}
