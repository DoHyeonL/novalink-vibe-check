// 진짜 서버(server/) API 를 부르는 backend 구현. 로그인은 서버가 준 쿠키(HttpOnly)로만 확인해요.
// 화면은 어떤 값도 믿게 하지 않아요: 금액·관리자 여부·처리 기록은 전부 서버가 정해요.
import { type Backend, type Fail, type Me, type Pending, type Provider, type AdminOrder, EXPIRED } from './backend';
import type { Project } from '../shared/types';
import { readVisit } from '../lib/visit';
import { uploadTo, Refused } from '../lib/upload';

const OFFLINE = '연결이 원활하지 않습니다. 잠시 후 다시 시도해 주세요.';

type Json = Record<string, unknown> & { error?: string; field?: string };

/** API 호출. 실패하면 서버가 준 문장(없으면 공통 문장)으로 { ok:false } */
async function call<T extends object = object>(method: string, path: string, body?: unknown): Promise<({ ok: true } & T) | (Fail & Json)> {
  let r: Response;
  try {
    r = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      headers: body instanceof FormData || body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: OFFLINE };
  }
  const j: Json = await r.json().catch(() => ({}));
  // 로그인이 끝남(세션 만료·다른 기기에서 비밀번호 변경) → main.ts 가 로그인 화면으로. 로그인 자체의 401 은 "비밀번호 틀림"이라 제외
  if (r.status === 401 && path !== '/auth/login') dispatchEvent(new Event(EXPIRED));
  if (!r.ok) return { ...j, ok: false, error: j.error || (r.status === 401 ? '다시 로그인해 주세요.' : OFFLINE), field: j.field };
  return { ...(j as T), ok: true };
}

/** 같은 창에서 파일 받기 (보고서·ZIP. 서버가 권한을 확인하고 기록을 남김) */
const download = (url: string) => {
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  a.click();
};

/* ───── 나이스페이 결제창 ─────
   서버가 주문(결제 대기)을 만들고 clientId·금액을 주면, 결제창을 열어요. 결제가 끝나면 나이스페이가 서버(/api/orders/pay/return)로
   결과를 보내고, 서버가 승인 API 로 금액을 확인한 뒤 /pay-done?order=주문번호 으로 돌려보내요. 화면은 결과를 믿지 않아요. */
declare global {
  interface Window {
    AUTHNICE?: { requestPay(o: Record<string, unknown>): void };
  }
}
const loadNicepay = () =>
  new Promise<boolean>(resolve => {
    if (window.AUTHNICE) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://pay.nicepay.co.kr/v1/js/';
    s.onload = () => resolve(!!window.AUTHNICE);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });

export const http: Backend = {
  demo: false,

  me: () => call<{ user: Me | null; social: Provider[]; socialSoon: Provider[] }>('GET', '/auth/me'),
  socialPending: () => call<Pending>('GET', '/auth/social/pending'),
  socialJoin: (name, phone, force) => call('POST', '/auth/social/join', { name, phone, force: !!force, agree: { age: true, terms: true, privacy: true } }),
  socialLink: password => call('POST', '/auth/social/link', { password }),
  login: (email, password) => call('POST', '/auth/login', { email, password }),
  signup: d => call('POST', '/auth/signup', { ...d, agree: { age: true, terms: true, privacy: true } }),
  async logout() {
    await call('POST', '/auth/logout');
  },
  updateMe: (name, phone) => call('PUT', '/auth/me', { name, phone }),
  changePassword: (current, password, check) => call('POST', '/auth/password', { current, password, check: !!check }),
  withdraw: password => call('POST', '/auth/withdraw', { password, agree: true }),
  findEmail: (name, phone) => call('POST', '/auth/find-email', { name, phone }),
  inquiry: (subject, message) => call('POST', '/auth/inquiry', { subject, message }),
  resetSend: email => call('POST', '/auth/reset/send', { email }),
  resetVerify: (email, code) => call('POST', '/auth/reset/verify', { email, code }),
  resetConfirm: (email, resetToken, password) => call('POST', '/auth/reset/confirm', { email, resetToken, password }),

  myOrders: () => call<{ orders: Project[] }>('GET', '/orders'),
  async order(d) {
    const r = await call<{ id: string; bank?: boolean; amount: number; goodsName: string; clientId: string; mode: string }>('POST', '/orders', { ...d, visit: readVisit() });
    if (!r.ok) return r;
    // 무통장입금: 서버가 입금 대기로 만들고 입금 안내 메일을 보냄 → 결제창 없이 입금 안내 화면으로
    if (r.bank) return { ok: true, id: r.id };
    // 개발(서버 NICEPAY_MODE=mock): 결제창 없이 결제완료
    if (r.mode === 'mock') {
      const m = await call('POST', `/orders/${encodeURIComponent(r.id)}/mock-pay`);
      return m.ok ? { ok: true, id: r.id } : m;
    }
    if (!(await loadNicepay())) return { ok: false, error: '결제창을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' };
    return new Promise(resolve => {
      window.AUTHNICE!.requestPay({
        clientId: r.clientId,
        // 간편결제는 계약에 없어 카드만 (2026.12.10). 계약하면 'cardAndEasyPay' 와 결제 화면 선택지를 다시 넣음
        method: 'card',
        orderId: r.id,
        amount: r.amount,
        goodsName: r.goodsName,
        returnUrl: `${location.origin}/api/orders/pay/return`,
        // 결제창을 닫거나 오류: 이 화면에 그대로 남아 다시 누를 수 있게
        fnError: (e: { errorMsg?: string }) => resolve({ ok: false, error: e?.errorMsg || '결제가 완료되지 않았습니다. 다시 시도해 주세요.' }),
      });
      // 성공하면 나이스페이가 페이지를 서버로 보내므로 여기서는 끝나지 않음
    });
  },
  payCheck: (order, paid) => call('POST', '/orders/pay/check', { order, paid }),
  cancel: id => call('POST', `/orders/${encodeURIComponent(id)}/cancel`),
  refundRequest: (id, d) => call('POST', `/orders/${encodeURIComponent(id)}/refund-request`, d),
  // ZIP 은 고를 때 이미 올라가 있음 (서버가 저장소에서 실제 크기·형식을 다시 확인)
  submit: (id, info, zip) => call('POST', `/orders/${encodeURIComponent(id)}/submit`, { ...info, zip: !!zip, agree: true }),
  openReport(p, dl) {
    const url = `/api/orders/${encodeURIComponent(p.id)}/report`;
    if (dl) download(url + '?download=1');
    else window.open(url, '_blank', 'noopener');
  },

  admin: {
    list: () => call<{ orders: AdminOrder[] }>('GET', '/admin/orders'),
    get: id => call<{ order: AdminOrder }>('GET', `/admin/orders/${encodeURIComponent(id)}`),
    async report(id, file, onProgress) {
      const path = `/admin/orders/${encodeURIComponent(id)}/report`;
      try {
        const { at } = await uploadTo<{ at: string }>(`/api${path}/upload`, file, onProgress, '파일을 올리지 못했습니다. 다시 눌러 주세요.').done;
        return await call('POST', path, { at, name: file.name });
      } catch (e) {
        return { ok: false, error: e instanceof Refused ? e.message : '올리다가 끊겼습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.' };
      }
    },
    async zip(id) {
      // 받을 수 있는지 먼저 확인 → 파기·보관 기간 지남이면 오류 파일 대신 안내 문구
      const path = `/admin/orders/${encodeURIComponent(id)}/zip`;
      const r = await call('GET', path + '?check=1');
      if (!r.ok) return r;
      download('/api' + path);
      return { ok: true };
    },
    hold: (id, what) => call('POST', `/admin/orders/${encodeURIComponent(id)}/hold`, { what }),
    resume: id => call('POST', `/admin/orders/${encodeURIComponent(id)}/resume`),
    unrefundReq: id => call('POST', `/admin/orders/${encodeURIComponent(id)}/refund-request/withdraw`),
    note: (id, text) => call('POST', `/admin/orders/${encodeURIComponent(id)}/note`, { text }),
    purge: id => call('POST', `/admin/orders/${encodeURIComponent(id)}/purge`, { confirm: true }),
    refund: (id, reason, account) => call('POST', `/admin/orders/${encodeURIComponent(id)}/refund`, { reason, account }),
    deposit: id => call('POST', `/admin/orders/${encodeURIComponent(id)}/deposit`, { confirm: true }),
    cancel: id => call('POST', `/admin/orders/${encodeURIComponent(id)}/cancel`),
    taxIssued: id => call('POST', `/admin/orders/${encodeURIComponent(id)}/tax-issued`),
  },
};
