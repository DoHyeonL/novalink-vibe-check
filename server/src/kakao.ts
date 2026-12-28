// 카카오 알림톡 (NHN Cloud KakaoTalk Bizmessage). 고객에게 알려요: 결제 완료 · 보완 요청 · 보고서 전달 · 환불 완료.
// 템플릿은 NHN 콘솔(프로젝트 「노바링크 바이브코딩」, 발신 프로필 @novalink)에서 카카오 심사를 받은 것만 보낼 수 있어요.
// 문구를 바꾸려면 콘솔에서 새로 등록·심사 → 아래 TEMPLATES 의 변수 이름도 같게.
// 키가 없으면(개발·테스트) 보내지 않고 kakaoOutbox 에 쌓아요. 실패해도 오류를 내지 않아요(관리자 처리는 그대로, 결과는 처리 기록에).
import { config, isTest } from './config.ts';

/** 템플릿 코드 → 넣을 변수 이름 (콘솔에 등록한 #{변수} 와 같아야 함) */
export const TEMPLATES = {
  VC_PAID: ['이름', '프로젝트', '금액'], // 카카오 승인 뒤 .env NHN_ALIMTALK_PAID=on 이어야 보냄 (orders.ts tellPaid)
  VC_HOLD: ['이름', '프로젝트', '요청내용', '기한'],
  VC_REPORT: ['이름', '프로젝트', '전달일'],
  VC_REFUND: ['이름', '프로젝트', '금액', '방법'],
} as const;
export type TemplateCode = keyof typeof TEMPLATES;

export interface Kakao {
  template: TemplateCode;
  /** 휴대폰 번호 (010-1234-5678 모양도 됨, 숫자만 보냄) */
  to: string;
  params: Record<string, string>;
}

/** 개발·테스트에서 보낸 알림톡 */
export const kakaoOutbox: Kakao[] = [];

/** 보내기 요청 결과. ok 는 NHN 이 받았다는 뜻(카톡 도착은 NHN 이 이어서 처리, 실패 내역은 콘솔 발송 조회에서) */
export async function sendKakao(m: Kakao): Promise<{ ok: boolean; msg: string }> {
  const { appkey, secret, senderKey, api } = config.kakao;
  if (!(appkey && secret && senderKey)) {
    kakaoOutbox.push(m);
    if (!isTest) console.log(`[알림톡·개발] ${m.to} · ${m.template}`, m.params);
    return { ok: true, msg: '' };
  }
  try {
    const r = await fetch(`${api}/alimtalk/v2.3/appkeys/${appkey}/messages`, {
      method: 'POST',
      headers: { 'X-Secret-Key': secret, 'Content-Type': 'application/json;charset=UTF-8' },
      body: JSON.stringify({
        senderKey,
        templateCode: m.template,
        recipientList: [{ recipientNo: m.to.replace(/\D/g, ''), templateParameter: m.params }],
      }),
      signal: AbortSignal.timeout(8_000),
    });
    const j: any = await r.json().catch(() => null);
    const sent = j?.message?.sendResults?.[0];
    if (r.ok && j?.header?.isSuccessful && (!sent || sent.resultCode === 0)) return { ok: true, msg: '' };
    const msg = String(sent?.resultMessage || j?.header?.resultMessage || `HTTP ${r.status}`).slice(0, 120);
    console.error('[알림톡] 발송 실패', m.template, msg);
    return { ok: false, msg };
  } catch (e) {
    console.error('[알림톡] 발송 오류', e);
    return { ok: false, msg: '연결 실패' };
  }
}
