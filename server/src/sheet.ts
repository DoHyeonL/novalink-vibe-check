/*
 * 신청 기록을 구글 시트(「개발외주 문의 접수」 스프레드시트의 「바이브코딩 진단」 탭)에 한 줄씩 쌓아요. 마케팅팀 지표용 사본이고 원본은 Firestore.
 *
 *   - 한 주문 = 한 줄. 주문이 저장될 때마다(db.ts hooks) 주문번호(C열)로 줄을 찾아 통째로 고쳐 쓰고, 없으면 맨 아래에 붙여요.
 *     → 상태 열이 입금 대기 → 결제완료 → 보고서 준비중 → 전달완료 / 환불 / 신청 취소로 저절로 바뀜
 *   - 줄이 생기는 때: 계좌이체는 신청한 순간(입금 대기), 카드는 결제 승인된 순간. 결제창만 열고 나간 신청(pending)은 안 씀
 *   - 시트에서 정렬 · 열 추가(S열 뒤)는 괜찮지만, 주문번호 칸을 지우거나 고치면 그 주문은 새 줄로 다시 붙어요
 *   - 실패해도 신청 · 결제에는 영향 없음(기다리지 않음). 운영자 오류 메일만 (같은 오류는 10분에 한 번)
 *   - 탭이 없으면 만들고 제목 줄을 넣어요. ⚠ 탭 이름을 바꾸면 새 탭이 또 생겨요
 *   - 진단 자료(저장소 · DB 구조 · 점검용 계정)는 넣지 않아요 (비밀값이 섞일 수 있고 180일 파기 약속)
 *
 * 인증: 서비스 계정 키(GOOGLE_APPLICATION_CREDENTIALS)로 직접 서명(RS256)해 토큰을 받음 — 라이브러리 없이
 * 준비: ① 시트를 서비스 계정 이메일과 "편집자"로 공유 ② 구글 클라우드(novalink-vibe-check)에서 Google Sheets API 사용 ③ .env SHEET_ID
 */
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { config } from './config.ts';
import { alertError } from './mail.ts';
import { landingName } from '../../shared/visit.ts';
import type { OrderDoc } from './types.ts';

export const TAB = '바이브코딩 진단';
export const HEADER = ['신청일시', '결제일시', '주문번호', '프로젝트명', '성함', '이메일', '연락처', '금액', '결제 수단', '상태', '환불일',
  '유입 경로', '광고 소재', '도착 페이지', '유입 매체', '유입 방식', '캠페인', '키워드'];
const LAST = String.fromCharCode(64 + HEADER.length); // R

/* 날짜는 글자가 아니라 시트 날짜 값(1899-12-30 부터 일 수)으로 — 「통합」 탭이 다른 탭 문의와 섞어 날짜순 정렬하므로. 화면 표시는 열 서식(ensureTab) */
export function serial(s?: string): number | '' {
  const m = (s || '').match(/(\d{4})\.(\d{2})\.(\d{2})(?: (\d{2}):(\d{2}))?/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) / 86400000 + 25569 : '';
}

/** 시트 상태 이름 */
export function sheetStatus(o: OrderDoc): string {
  if (o.cancel) return /기한/.test(o.cancel.why) ? '기한 만료 취소' : '신청 취소';
  if (o.refund) return '환불';
  return { pending: '결제 전', wait: '입금 대기', paid: '결제완료', prep: '보고서 준비중', done: '전달완료' }[o.status];
}

/** 시트에 쓸 한 줄 (HEADER 순서) */
export function sheetRow(o: OrderDoc): (string | number)[] {
  const v = o.visit || {};
  return [serial(o.createdAt), serial(o.paidAt || o.paid), o.id, o.name, o.applicant.name, o.applicant.email, o.applicant.phone, o.amount, o.method,
    sheetStatus(o), serial(o.refund?.time || o.refund?.at), v.via || '', v.utm_content || '', landingName(v.landing), v.utm_source || '', v.utm_medium || '', v.utm_campaign || '', v.utm_term || ''];
}

/* ───── 구글 API ───── */
let token = { value: '', exp: 0 };
async function accessToken(): Promise<string> {
  if (token.exp > Date.now() + 60_000) return token.value;
  const key = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || '', 'utf8')) as { client_email: string; private_key: string };
  const now = Math.floor(Date.now() / 1000);
  const b64 = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const jwt = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(key.private_key).toString('base64url')}`;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }), signal: AbortSignal.timeout(10_000),
  });
  const j = (await r.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!j.access_token) throw new Error(`구글 토큰 실패: ${j.error_description || r.status}`);
  token = { value: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return token.value;
}

async function api(method: string, path: string, body?: object) {
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${config.sheetId}${path}`, {
    method, headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`구글 시트 ${method} ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json() as Promise<{ values?: string[][]; sheets?: { properties: { title: string } }[] }>;
}
const range = (cells: string) => encodeURIComponent(`'${TAB}'!${cells}`);

let tabReady = false;
/** 탭이 없으면 만들고(제목 줄 고정), 서버가 켜진 뒤 처음 쓸 때마다 신청일시 · 결제일시 · 환불일 열에 날짜 서식을 다시 걸어 둠
 *  (시트에서 서식이 지워져도 46366 같은 숫자로 보이지 않게) */
export async function ensureTab() {
  if (tabReady) return;
  const meta = (await api('GET', '?fields=sheets.properties(title,sheetId)')) as { sheets?: { properties: { title: string; sheetId: number } }[] };
  let sheetId = meta.sheets?.find(s => s.properties.title === TAB)?.properties.sheetId;
  if (sheetId === undefined) {
    const r = (await api('POST', ':batchUpdate', { requests: [{ addSheet: { properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } } }] })) as { replies?: { addSheet?: { properties: { sheetId: number } } }[] };
    sheetId = r.replies?.[0]?.addSheet?.properties.sheetId;
    await api('PUT', `/values/${range(`A1:${LAST}1`)}?valueInputOption=RAW`, { values: [HEADER] });
  }
  const fmt = (col: number) => ({
    repeatCell: { range: { sheetId, startRowIndex: 1, startColumnIndex: col, endColumnIndex: col + 1 }, cell: { userEnteredFormat: { numberFormat: { type: 'DATE_TIME', pattern: 'yyyy-mm-dd hh:mm' } } }, fields: 'userEnteredFormat.numberFormat' },
  });
  await api('POST', ':batchUpdate', { requests: [fmt(0), fmt(1), fmt(10)] });
  tabReady = true;
}

async function writeRow(o: OrderDoc) {
  await ensureTab();
  const ids = (await api('GET', `/values/${range('C:C')}`)).values || [];
  const at = ids.findIndex(r => r[0] === o.id);
  const values = [sheetRow(o)];
  if (at > 0) await api('PUT', `/values/${range(`A${at + 1}:${LAST}${at + 1}`)}?valueInputOption=RAW`, { values });
  else await api('POST', `/values/${range(`A:${LAST}`)}:append?valueInputOption=RAW&insertDataOption=OVERWRITE`, { values });
}

/* 같은 주문은 차례대로 (빠르게 두 번 저장돼도 줄이 두 개 생기지 않게), 기다리지 않음 */
const queue = new Map<string, Promise<void>>();
export function syncSheet(o: OrderDoc): void {
  if (!config.sheetId || o.status === 'pending') return;
  const snap = JSON.parse(JSON.stringify(o)) as OrderDoc;
  const run = (queue.get(o.id) || Promise.resolve())
    .then(() => writeRow(snap))
    .catch(e => alertError('구글 시트 기록', e))
    .finally(() => { if (queue.get(o.id) === run) queue.delete(o.id); });
  queue.set(o.id, run);
}
