// 진짜 서버(server/) API 를 부르는 backend 구현. 로그인은 서버가 준 쿠키(HttpOnly)로만 확인해요.
// 화면은 어떤 값도 믿게 하지 않아요: 금액·관리자 여부·처리 기록은 전부 서버가 정해요.
import type { Backend, Fail, Me, AdminOrder } from './backend';
import type { Project } from './types';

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

/** 브라우저 → S3(또는 개발 서버)로 ZIP 바로 올리기. 진행률을 보여 주려고 fetch 대신 XHR */
function upload(form: { url: string; fields: Record<string, string> }, file: File, onProgress?: (r: number) => void): Promise<boolean> {
  return new Promise(resolve => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(form.fields)) fd.append(k, v);
    fd.append('file', file); // S3 는 file 이 마지막이어야 함
    const x = new XMLHttpRequest();
    x.open('POST', form.url);
    x.upload.onprogress = e => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => resolve(x.status >= 200 && x.status < 300);
    x.onerror = () => resolve(false);
    x.send(fd);
  });
}

/* ───── 나이스페이 결제창 ─────
   서버가 주문(결제 대기)을 만들고 clientId·금액을 주면, 결제창을 열어요. 결제가 끝나면 나이스페이가 서버(/api/orders/pay/return)로
   결과를 보내고, 서버가 승인 API 로 금액을 확인한 뒤 /?order=주문번호#pay-done 으로 돌려보내요. 화면은 결과를 믿지 않아요.
   샌드박스 키를 받으면 결제 수단 값(간편결제)과 스크립트 주소를 다시 확인해요 */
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

  async me() {
    const r = await call<{ user: Me | null }>('GET', '/auth/me');
    return r.ok ? r.user : null;
  },
  login: (email, password) => call('POST', '/auth/login', { email, password }),
  signup: d => call('POST', '/auth/signup', { ...d, agree: { age: true, terms: true, privacy: true } }),
  async logout() {
    await call('POST', '/auth/logout');
  },
  updateMe: (name, phone) => call('PUT', '/auth/me', { name, phone }),
  changePassword: (current, password) => call('POST', '/auth/password', { current, password }),
  withdraw: password => call('POST', '/auth/withdraw', { password, agree: true }),
  resetSend: email => call('POST', '/auth/reset/send', { email }),
  resetVerify: (email, code) => call('POST', '/auth/reset/verify', { email, code }),
  resetConfirm: (email, resetToken, password) => call('POST', '/auth/reset/confirm', { email, resetToken, password }),

  async myOrders() {
    const r = await call<{ orders: Project[] }>('GET', '/orders');
    return r.ok ? r.orders : [];
  },
  async order(d) {
    const r = await call<{ id: string; amount: number; goodsName: string; clientId: string; mode: string }>('POST', '/orders', d);
    if (!r.ok) return r;
    // 개발(서버 NICEPAY_MODE=mock): 결제창 없이 결제완료
    if (r.mode === 'mock') {
      const m = await call('POST', `/orders/${encodeURIComponent(r.id)}/mock-pay`);
      return m.ok ? { ok: true, id: r.id } : m;
    }
    if (!(await loadNicepay())) return { ok: false, error: '결제창을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' };
    return new Promise(resolve => {
      window.AUTHNICE!.requestPay({
        clientId: r.clientId,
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
  async submit(id, info, zip, onProgress) {
    const at = `/orders/${encodeURIComponent(id)}`;
    if (info.code === 'zip') {
      if (!zip) return { ok: false, error: '코드 .zip 파일을 골라 주세요.', field: 'zip' };
      const f = await call<{ url: string; fields: Record<string, string> }>('POST', `${at}/upload`, { name: zip.name, size: zip.size });
      if (!f.ok) return { ...f, field: 'zip' };
      if (!(await upload(f, zip, onProgress))) return { ok: false, error: '파일을 올리지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.', field: 'zip' };
    }
    return call('POST', `${at}/submit`, { ...info, agree: true });
  },
  openReport(p, dl) {
    const url = `/api/orders/${encodeURIComponent(p.id)}/report`;
    if (dl) download(url + '?download=1');
    else window.open(url, '_blank', 'noopener');
  },

  admin: {
    async list() {
      const r = await call<{ orders: AdminOrder[] }>('GET', '/admin/orders');
      return r.ok ? r.orders : [];
    },
    report(id, file) {
      const fd = new FormData();
      fd.append('file', file);
      return call('POST', `/admin/orders/${encodeURIComponent(id)}/report`, fd);
    },
    async zip(id) {
      download(`/api/admin/orders/${encodeURIComponent(id)}/zip`);
      return { ok: true };
    },
    hold: (id, what) => call('POST', `/admin/orders/${encodeURIComponent(id)}/hold`, { what }),
    resume: id => call('POST', `/admin/orders/${encodeURIComponent(id)}/resume`),
    note: (id, text) => call('POST', `/admin/orders/${encodeURIComponent(id)}/note`, { text }),
    purge: id => call('POST', `/admin/orders/${encodeURIComponent(id)}/purge`, { confirm: true }),
    refund: (id, reason) => call('POST', `/admin/orders/${encodeURIComponent(id)}/refund`, { reason }),
  },
};
