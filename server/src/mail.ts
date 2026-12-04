// 이메일 발송 (Resend, 월 3,000통 무료). 키가 없으면(개발·테스트) 보내지 않고 outbox 에 쌓아 화면 대신 콘솔에 보여 줘요.
// 메일은 꼭 필요한 것만: 비밀번호 찾기 인증번호, 결제 완료(계약 내용), 운영자 알림(새 결제·자료 제출·문의), 서버 오류.
// 보고서 전달·보완 요청은 담당자가 전화로 해요.
import { config, isTest } from './config.ts';

export interface Mail {
  to: string;
  subject: string;
  text: string;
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
      body: JSON.stringify({ from: config.mail.from, to: [m.to], subject: m.subject, text: m.text, reply_to: m.replyTo || config.mail.replyTo }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) console.error('[메일] 발송 실패', r.status, await r.text());
    return r.ok;
  } catch (e) {
    console.error('[메일] 발송 오류', e);
    return false;
  }
}

/** 운영자에게 알림 (실패해도 고객 요청은 그대로 진행) */
export const notifyStaff = (subject: string, text: string, replyTo?: string) =>
  sendMail({ to: config.mail.staff, subject: `[진단] ${subject}`, text, replyTo });

/* 서버 오류 알림: 같은 오류는 10분에 한 번만 (메일 폭탄 방지). 고객 화면에는 내부 내용을 보여 주지 않아요 */
const lastAlert = new Map<string, number>();
export async function alertError(where: string, err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`[오류] ${where}`, err);
  const key = where + msg;
  const now = Date.now();
  if ((lastAlert.get(key) || 0) > now - 600_000) return;
  lastAlert.set(key, now);
  await sendMail({
    to: config.mail.alert,
    subject: `[진단 사이트 오류] ${where}`,
    text: `${new Date(now).toISOString()}\n${where}\n\n${err instanceof Error ? err.stack : msg}`,
  });
}
