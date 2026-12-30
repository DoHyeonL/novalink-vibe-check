// 체험판 데이터 (브라우저 localStorage). 서버 없이 화면만 올릴 때(PG 심사 등) 쓰는 backend 구현.
// 실서비스는 http.ts 가 같은 일을 서버 API 로 해요. 규칙·문구는 서버(server/src/routes)와 맞춰 두었어요.
// 데모라 비밀번호를 평문으로 브라우저에 둬요. 실서비스에서는 절대 이렇게 하지 않아요.
import { fakeUpload } from '../lib/upload';
import type { Backend, Me, Res, AdminOrder } from './backend';
import type { DemoState, Project, User } from '../shared/types';
import { today, dueDay, bizDaysBetween, holdEnd, fsize, parseDay, fmtDay, stampAt } from '../lib/util';
import { BANK_DAYS, CANCEL_BY_USER, CANCEL_EXPIRED, BANKS, ACCOUNT_DIGITS, refundHolders, holderOk, holderErr } from '../shared/data';
import { checkName, checkPhone, maskEmail, maskAccount } from '../shared/validate';

const KEY = 'novalink-demo-v8'; // 데이터 모양이 바뀌면 숫자를 올려 새 샘플로 시작

/** 처리 기록 문구 (서버 server/src/orders.ts 와 같은 문구) */
const PAID = '결제 완료 (환불 규정·진단 시작 후 환불 불가 안내에 동의)';
const BANK_APPLY = (due: string, depositor: string) => `무통장입금 신청 (입금자명 ${depositor}, 입금 기한 ${due}, 환불 규정·진단 시작 후 환불 불가 안내에 동의)`;
const BANK_OK = '입금 확인 → 결제 완료';
const SUBMIT = '고객이 자료 제출 → 진단 시작 (환불 불가 안내 확인)';
const D = 'demo@novalink.kr';
const L = (at: string, by: string, what: string) => ({ at, by, what });

const seed = (): DemoState => ({
  users: [
    { email: 'demo@novalink.kr', pw: 'demo1234', name: '김데모', phone: '010-1234-5678' },
    { email: 'admin@novalink.kr', pw: 'admin1234', name: '관리자', phone: '010-0000-0000', admin: true },
  ],
  session: null,
  projects: {
    'demo@novalink.kr': [
      // 무통장입금 신청 샘플: 입금 기한은 샘플을 만든 날부터 (지나면 자동 취소)
      { id: 'NL-1204-04', name: '중고 거래 커뮤니티', status: 'wait', applied: today(), paid: '', method: '계좌이체', tax: '현금영수증', taxInfo: { phone: '010-1234-5678' }, bank: { depositor: '김데모', due: stampAt(Date.now() + BANK_DAYS * 86400000) }, tools: ['Bolt'], stage: '아직 공개 전', worries: ['해킹·개인정보 유출'],
        log: [L(today() + ' 10:00', D, BANK_APPLY(stampAt(Date.now() + BANK_DAYS * 86400000), '김데모'))] },
      { id: 'NL-1124-03', name: '동네 카페 주문 웹', status: 'paid', paid: '2026.11.24', method: '카드', tools: ['Lovable'], stage: '지인끼리 사용', worries: ['해킹·개인정보 유출'], svcUrl: 'https://cafe-order.lovable.app',
        log: [L('2026.11.24 14:02', D, PAID)] },
      { id: 'NL-1118-02', name: 'AI 일기 앱', status: 'prep', paid: '2026.11.18', prep: '2026.11.19', method: '카드', tools: ['Cursor'], stage: '아직 공개 전', worries: ['해킹·개인정보 유출', '이대로 공개·판매해도 되는지'], svcUrl: 'https://diary-demo.app', note: '로그인과 결제 연동이 안전한지 궁금합니다.',
        info: { repo: 'https://github.com/demo/ai-diary', url: 'https://diary-demo.app', db: 'supabase', dbText: '{"tables": [{"table": "diaries", "rls": true}], "policies": []}', accounts: '계정1: test1@diary-demo.app / 점검용 비밀번호\n계정2: test2@diary-demo.app / 점검용 비밀번호' },
        log: [L('2026.11.18 21:40', D, PAID), L('2026.11.19 10:15', D, SUBMIT)] },
      { id: 'NL-1103-01', name: '예약 관리 SaaS', status: 'done', paid: '2026.11.03', prep: '2026.11.04', done: '2026.11.10', method: '카드', tools: ['Claude·Claude Code'], stage: '유료 판매 중', worries: ['사용자가 늘면 멈춤'], svcUrl: 'https://booking-demo.app',
        info: { zip: { name: 'booking.zip', size: 8388608 }, url: 'https://booking-demo.app', db: 'no' },
        report: { name: '예약관리SaaS_진단보고서.pdf', size: 2411724, at: '2026.11.10' },
        log: [L('2026.11.03 09:20', D, PAID), L('2026.11.04 11:05', D, SUBMIT), L('2026.11.10 17:30', 'admin@novalink.kr', '보고서 전달 (예약관리SaaS_진단보고서.pdf, 2.3MB)')] },
    ],
  },
});

const S: DemoState = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY)!) || seed();
  } catch {
    return seed();
  }
})();
const save = (): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {}
};

const ok = { ok: true as const };
const fail = (error: string, field?: string) => ({ ok: false as const, error, field });
const user = (): User | undefined => S.users.find(u => u.email === S.session);
const all = (): [string, Project][] => Object.entries(S.projects).flatMap(([e, ps]) => ps.map(p => [e, p] as [string, Project]));
const find = (id: string) => all().find(([, p]) => p.id === id)?.[1];

/** 처리 기록 (누가 언제 무엇을) */
const logTo = (p: Project, what: string, by = S.session || '시스템'): void => {
  const d = new Date(), n = (x: number) => String(x).padStart(2, '0');
  (p.log ||= []).push({ at: `${d.getFullYear()}.${n(d.getMonth() + 1)}.${n(d.getDate())} ${n(d.getHours())}:${n(d.getMinutes())}`, by, what });
};

/** 진단 자료 파기 기한: 보고서 전달 후 180일 (서버 days.ts 와 같음) */
const PURGE_DAYS = 180;
const purgeDue = (p: Project): string => {
  const d = parseDay(p.done!);
  d.setDate(d.getDate() + PURGE_DAYS);
  return fmtDay(d);
};
/** 진단 자료 파기: 제출 자료 + 신청 때 받은 서비스 주소·설명·따로 알려 준 점 (주문·결제 기록은 남김) */
const purgeInfo = (p: Project): void => {
  p.info = undefined;
  p.svcUrl = p.desc = p.note = undefined;
};

// 자동 처리: 실서비스는 서버가 한 시간마다(입금 기한)·하루 한 번(파기), 데모는 사이트를 열 때 한 번
(() => {
  const t = today();
  let changed = false;
  // 입금 기한이 지난 무통장입금 신청은 자동 취소
  for (const [, p] of all())
    if (p.status === 'wait' && !p.cancel && p.bank && p.bank.due < stampAt()) {
      p.cancel = { at: t, why: CANCEL_EXPIRED };
      logTo(p, CANCEL_EXPIRED + ` (기한 ${p.bank.due})`, '시스템');
      changed = true;
    }
  for (const [, p] of all())
    if (p.status === 'done' && !p.purged && !p.refund && purgeDue(p) <= t) {
      purgeInfo(p);
      p.purged = t;
      logTo(p, `진단 자료 자동 파기 (기한 ${purgeDue(p)}, 받은 파일·접근 정보 삭제)`, '시스템');
      changed = true;
    }
  if (changed) save();
})();

/** 고친 뒤 저장하고 성공 */
const done = (): Res => (save(), ok);
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/* 비밀번호 찾기 인증번호 (데모는 화면에 보여 줌, 실서비스는 메일로만) */
let reset: { email: string; code: string; exp: number; tries: number; token?: string } | null = null;

/** 보고서 대신 한 쪽짜리 예시 PDF (데모에는 실제 파일이 없음) */
function demoPdf(): string {
  const body = 'BT /F1 20 Tf 72 740 Td (Novalink demo report) Tj 0 -32 Td /F1 12 Tf (The real report PDF opens here.) Tj ET';
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>',
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', '<</Length ' + body.length + '>>stream\n' + body + '\nendstream'];
  let pdf = '%PDF-1.4\n';
  const at: number[] = [];
  objs.forEach((o, i) => { at.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = pdf.length;
  pdf += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')
    + 'trailer\n<</Size ' + (objs.length + 1) + '/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF';
  return URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
}

/** 데모는 응답을 조금 늦춰 실제처럼 (버튼 중복 누름 막기 등이 보이게) */
const later = <T>(v: T, ms = 150): Promise<T> => new Promise(r => setTimeout(() => r(v), ms));

export const demo: Backend = {
  demo: true,

  async me() {
    const u = user();
    return { ok: true, user: u ? ({ email: u.email, name: u.name, phone: u.phone, admin: u.admin } satisfies Me) : null, social: ['kakao', 'naver'] };
  },
  // 체험판은 카카오·네이버와 연결되지 않음 (버튼은 안내만, pages/auth.ts)
  socialPending: async () => fail('체험판에서는 쓸 수 없습니다.'),
  socialJoin: async () => fail('체험판에서는 쓸 수 없습니다.'),
  socialLink: async () => fail('체험판에서는 쓸 수 없습니다.'),
  async login(email, password) {
    const u = S.users.find(x => x.email === email.trim().toLowerCase() && x.pw === password);
    if (!u) return later(fail('이메일 또는 비밀번호가 맞지 않습니다.'));
    S.session = u.email;
    return later(done());
  },
  async signup(d) {
    if (S.users.some(u => u.email === d.email)) return fail('이미 가입된 이메일입니다.', 'email');
    S.users.push({ email: d.email, pw: d.password, name: d.name, phone: d.phone });
    S.session = d.email;
    return later(done());
  },
  async logout() {
    S.session = null;
    save();
  },
  async updateMe(name, phone) {
    const u = user()!;
    u.name = name;
    u.phone = phone;
    return done();
  },
  async changePassword(current, password, check) {
    const u = user()!;
    if (current !== u.pw) return fail('지금 비밀번호가 맞지 않습니다.', 'current');
    if (check) return ok;
    u.pw = password;
    S.session = null; // 실서비스와 같게 이 기기도 로그아웃
    return done();
  },
  async withdraw(password) {
    const u = user()!;
    if (password !== u.pw) return fail('비밀번호가 맞지 않습니다.', 'password');
    const open = (S.projects[u.email] || []).filter(p => !p.refund && !p.cancel && p.status !== 'done');
    if (open.length) return { ...fail('진행 중인 진단이 있어 탈퇴할 수 없습니다.'), open: open.map(p => ({ id: p.id, name: p.name })) };
    // 회원 정보만 지우고, 신청·결제 기록은 관리자 화면의 보관 기록으로 남김
    S.users = S.users.filter(x => x !== u);
    S.session = null;
    return done();
  },
  async inquiry(subject, message) {
    if (!subject.trim()) return later(fail('제목을 입력해 주세요.', 'subject'));
    if (message.trim().length < 5) return later(fail('문의 내용을 5자 이상 적어 주세요.', 'message'));
    return later(done()); // 데모: 실제로 보내지 않음
  },
  async findEmail(name, phone) {
    const rn = checkName(name), rp = checkPhone(phone);
    if (!rn.ok) return later(fail(rn.msg, 'name'));
    if (!rp.ok) return later(fail(rp.msg, 'phone'));
    const same = (a: string) => a.replace(/\s/g, '').toLowerCase();
    const norm = (p: string) => { const r = checkPhone(p); return r.ok ? r.value : p; };
    const hit = S.users.filter(u => same(u.name) === same(rn.value) && norm(u.phone) === rp.value);
    return later({ ok: true as const, emails: hit.map(u => maskEmail(u.email)) });
  },
  async resetSend(email) {
    const has = S.users.some(u => u.email === email);
    reset = has ? { email, code: String(Math.floor(100000 + Math.random() * 900000)), exp: Date.now() + 5 * 60000, tries: 0 } : null;
    return later({ ok: true as const, demoCode: reset?.code });
  },
  async resetVerify(email, code) {
    const r = reset?.email === email ? reset : null;
    if (!r || r.exp < Date.now()) return later(fail('인증번호가 만료되었습니다. 다시 받아 주세요.', 'code'));
    if (r.tries >= 5) return later(fail('5번 틀렸습니다. 인증번호를 다시 받아 주세요.', 'code'));
    if (code !== r.code) {
      r.tries++;
      return later(fail(r.tries >= 5 ? '5번 틀렸습니다. 인증번호를 다시 받아 주세요.' : '인증번호가 맞지 않습니다.', 'code'));
    }
    r.code = ''; // 한 번만
    r.token = String(Math.random());
    return later({ ok: true as const, resetToken: r.token });
  },
  async resetConfirm(email, resetToken, password) {
    const u = S.users.find(x => x.email === email);
    if (!reset?.token || reset.token !== resetToken || reset.email !== email || !u) return fail('인증이 만료되었습니다. 처음부터 다시 해 주세요.');
    reset = null;
    u.pw = password;
    if (S.session === u.email) S.session = null; // 다른 곳의 로그인도 끊음
    return done();
  },

  async myOrders() {
    // 실서비스처럼 고객에게는 가린 계좌만
    const orders = copy(S.projects[S.session!] || []);
    for (const p of orders) for (const r of [p.refundReq, p.refund]) if (r?.account) r.account = maskAccount(r.account);
    return { ok: true, orders };
  },
  async order(d) {
    const u = user()!;
    const id = 'NL-' + Date.now().toString().slice(-6);
    const bank = d.method === '계좌이체';
    const due = stampAt(Date.now() + BANK_DAYS * 86400000);
    const p: Project = {
      id, name: d.name, status: bank ? 'wait' : 'paid', applied: today(), paid: bank ? '' : today(), method: d.method,
      tax: bank ? d.tax : '없음', taxInfo: bank ? d.taxInfo : undefined, // 증빙은 계좌이체(현금)일 때만
      bank: bank ? { depositor: d.depositor || u.name, due } : undefined, tools: d.tools,
      svcUrl: d.svcUrl || undefined, desc: d.desc || undefined, stage: d.stage, worries: d.worries, note: d.note || undefined,
      applicant: { name: u.name, email: u.email, phone: u.phone },
    };
    logTo(p, bank ? BANK_APPLY(due, p.bank!.depositor) : PAID);
    (S.projects[u.email] ||= []).unshift(p);
    save();
    return later({ ok: true as const, id }, bank ? 400 : 1100); // 결제창 대신 잠깐 기다림
  },
  async cancel(id) {
    const p = (S.projects[S.session!] || []).find(x => x.id === id);
    if (!p || p.status !== 'wait' || p.cancel) return fail('입금을 기다리는 신청만 취소할 수 있습니다. 이미 입금하셨다면 문의해 주세요.');
    p.cancel = { at: today(), why: CANCEL_BY_USER };
    logTo(p, CANCEL_BY_USER);
    return later(done());
  },
  // 체험판은 결제창이 없어 돌아오는 주소도 없음
  async payCheck() { return { ok: true, paid: false, mine: false }; },
  async refundRequest(id, d) {
    const p = (S.projects[S.session!] || []).find(x => x.id === id);
    if (!p || p.status !== 'paid' || p.refund || p.refundReq) return fail('자료를 내기 전 신청만 환불을 요청할 수 있습니다.');
    let account: string | undefined;
    if (p.method === '계좌이체') {
      const num = (d.number || '').replace(/\D/g, '');
      if (!BANKS.includes(d.bank || '')) return fail('은행을 골라 주세요.', 'bank');
      if (num.length < ACCOUNT_DIGITS.min || num.length > ACCOUNT_DIGITS.max) return fail('계좌번호를 확인해 주세요.', 'number');
      if (!d.holder?.trim()) return fail('예금주를 적어 주세요.', 'holder');
      const names = p.applicant ? refundHolders(p.applicant.name, p.taxInfo?.bizName) : [];
      if (names.length && !holderOk(d.holder, names)) return fail(holderErr(names), 'holder');
      account = `${d.bank} ${num} ${d.holder.trim()}`;
    }
    p.refundReq = { at: today(), reason: d.reason || '고객 요청', account };
    logTo(p, `고객이 환불 요청${d.reason ? ` · ${d.reason}` : ''}`);
    return later(done());
  },
  async submit(id, info, zip) {
    const p = (S.projects[S.session!] || []).find(x => x.id === id);
    if (!p || p.status !== 'paid' || p.refund) return fail('이미 자료를 제출했거나 진행할 수 없는 신청입니다.');
    if (p.refundReq) return fail('환불 요청을 처리하고 있어 자료를 낼 수 없습니다. 계속 진단받으려면 문의해 주세요.');
    p.info = { ...info, zip };
    p.status = 'prep';
    p.prep = today();
    logTo(p, SUBMIT);
    return later(done());
  },
  openReport(p, download) {
    const u = demoPdf();
    if (download) {
      const a = document.createElement('a');
      a.href = u;
      a.download = p.report?.name || 'report.pdf';
      a.click();
    } else window.open(u, '_blank', 'noopener');
  },

  admin: {
    async list() {
      const orders = all()
        .map(([email, p]): AdminOrder => ({
          ...copy(p), email, member: S.users.some(u => u.email === email),
          purgeDue: p.status === 'done' && !p.purged ? purgeDue(p) : undefined,
        }))
        .sort((a, b) => (b.applied || b.paid).localeCompare(a.applied || a.paid));
      return { ok: true, orders };
    },
    async get(id) {
      const r = await demo.admin.list();
      const order = r.ok && r.orders.find(o => o.id === id);
      return order ? { ok: true, order } : fail('요청한 내용을 찾을 수 없습니다.');
    },
    async report(id, f, onProgress) {
      try { await fakeUpload(f, onProgress).done; } catch { return fail('올리다가 끊겼습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); }
      const p = find(id)!;
      if (p.status === 'done') {
        logTo(p, `보고서 다시 올림 (${p.report?.name} → ${f.name}, ${fsize(f.size)})`);
        p.report = { name: f.name, size: f.size, at: today() };
      } else {
        p.report = { name: f.name, size: f.size, at: today() }; // 데모: 파일 자체는 저장하지 않음
        p.status = 'done';
        p.done = today();
        logTo(p, `보고서 전달 (${f.name}, ${fsize(f.size)})`);
      }
      return later(done(), 400);
    },
    async zip(id) {
      const p = find(id)!;
      logTo(p, `코드 ZIP 내려받음 (${p.info?.zip?.name})`);
      save();
      alert('데모에는 실제 파일이 없습니다. 서버에 연결하면 고객이 올린 ZIP 파일이 내려받아집니다.');
      return ok;
    },
    async hold(id, what) {
      const p = find(id)!;
      p.hold = { at: today(), what };
      logTo(p, `보완 요청 · ${what} (전달 기한 멈춤, 보완이 없으면 ${holdEnd(p.hold.at)}부터 계약 해지·환불 가능)`);
      return done();
    },
    async resume(id) {
      const p = find(id)!;
      const n = bizDaysBetween(p.hold!.at, today());
      p.paused = (p.paused || 0) + n;
      p.hold = undefined;
      logTo(p, `보완 받음 → 진단 다시 시작 (멈춘 영업일 ${n}일, 새 전달 기한 ${dueDay(p.prep!, p.paused)})`);
      return done();
    },
    async unrefundReq(id) {
      const p = find(id)!;
      if (p.status !== 'paid' || !p.refundReq || p.refund) return fail('처리 중인 환불 요청이 없습니다.');
      logTo(p, `환불 요청 철회 (고객 확인함, ${p.refundReq.at} 요청)`);
      p.refundReq = undefined;
      return done();
    },
    async note(id, text) {
      logTo(find(id)!, `메모 · ${text}`);
      return done();
    },
    async purge(id) {
      const p = find(id)!;
      purgeInfo(p);
      p.purged = today();
      logTo(p, '진단 자료 파기 (기한 전 직접 처리: 저장소 권한 반납, 받은 파일·접근 정보 삭제)');
      return done();
    },
    async refund(id, reason, account) {
      const p = find(id)!;
      p.refund = { at: today(), reason, account };
      p.hold = undefined;
      logTo(p, `전액 환불 · ${reason}${account ? ` (계좌로 직접 이체: ${maskAccount(account)})` : ''}`);
      return later(done(), 400);
    },
    async deposit(id) {
      const p = find(id)!;
      if (p.status !== 'wait') return fail('입금을 기다리는 신청이 아닙니다.');
      if (p.cancel) logTo(p, `취소된 신청에 늦게 입금 → 취소 되돌림 (${p.cancel.why})`);
      p.cancel = undefined;
      p.status = 'paid';
      p.paid = today();
      logTo(p, BANK_OK);
      return later(done());
    },
    async cancel(id) {
      const p = find(id)!;
      if (p.status !== 'wait' || p.cancel) return fail('입금을 기다리는 신청만 취소할 수 있습니다.');
      p.cancel = { at: today(), why: CANCEL_BY_USER };
      logTo(p, `${CANCEL_BY_USER} (관리자가 대신 처리)`);
      return done();
    },
    async taxIssued(id) {
      const p = find(id)!;
      p.taxIssued = today();
      logTo(p, `${p.tax} 발급 (홈택스)`);
      return done();
    },
  },
};
