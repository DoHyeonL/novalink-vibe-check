// API 테스트: 임시 폴더의 파일 DB 로 서버를 띄우지 않고 요청을 바로 넣어 확인해요. (npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ZIP_MAX_MB } from '../../shared/data.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'vibe-check-test-'));
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = dir;
process.env.ADMIN_EMAILS = 'boss@novalink.kr';
process.env.NHN_ALIMTALK_PAID = 'on';
const { app } = await import('../src/app.ts');
const { outbox } = await import('../src/mail.ts');
const { kakaoOutbox, sendKakao } = await import('../src/kakao.ts');
const { config } = await import('../src/config.ts');
const { db } = await import('../src/db.ts');
const { runPurge, purge } = await import('../src/orders.ts');
const { files } = await import('../src/files.ts');
const { seal, open, payMark, checkPayMark } = await import('../src/secret.ts');
const { authorization } = await import('../src/s3.ts');
const { addDays, addBizDays, bizDaysBetween, dueDay, today, PURGE_DAYS } = await import('../src/days.ts');

const ORIGIN = 'http://localhost:5173';

/** 브라우저 하나처럼 쿠키를 기억하는 요청 도우미 */
function browser() {
  let cookie = '';
  return async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
    const h: Record<string, string> = { Origin: ORIGIN, ...headers };
    if (cookie) h.Cookie = cookie;
    let b: FormData | string | undefined;
    if (body instanceof FormData) b = body;
    else if (body !== undefined) {
      h['Content-Type'] = 'application/json';
      b = JSON.stringify(body);
    }
    const res = await app.request(url, { method, headers: h, body: b });
    const sc = res.headers.get('set-cookie');
    const m = sc?.match(/nv_sid=([^;]*)/);
    if (m) cookie = m[1] ? 'nv_sid=' + m[1] : '';
    const json = (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
    return { status: res.status, json: json as any, res, setCookie: sc };
  };
}

const agree = { age: true, terms: true, privacy: true };
const signup = (b: ReturnType<typeof browser>, email: string, extra = {}) =>
  b('POST', '/api/auth/signup', { name: '이도현', email, phone: '+82 10-1234-5678', password: 'abc12345!', agree, ...extra });
/** 보고서 올리기: 올릴 곳 받기 → 저장소에 올리기 → 전달. 중간에 거절되면 그 응답을 돌려줌 */
const sendReport = async (b: ReturnType<typeof browser>, id: string, name = 'report.pdf', head = '%PDF-1.7') => {
  const f = new File([head + '\n' + 'x'.repeat(2000)], name);
  const form = await b('POST', `/api/admin/orders/${id}/report/upload`, { name, size: f.size });
  if (form.status !== 200) return form;
  const fd = new FormData();
  for (const [k, v] of Object.entries(form.json.fields as Record<string, string>)) fd.append(k, v);
  fd.append('file', f);
  assert.equal((await b('POST', form.json.url, fd)).status, 204);
  return b('POST', `/api/admin/orders/${id}/report`, { at: form.json.at, name });
};

const alice = browser(), bob = browser(), boss = browser(), anon = browser();
let orderId = '';

test('가입: 서버에서 다시 검사하고 정리된 값만 저장', async () => {
  let r = await signup(alice, 'Alice@Example.com', { phone: '010-12' });
  assert.equal(r.status, 400);
  assert.equal(r.json.field, 'phone');
  r = await signup(alice, 'alice@example.com', { agree: { age: false, terms: true, privacy: true } });
  assert.equal(r.json.field, 'agree');
  r = await signup(alice, 'alice@gmial.com');
  assert.match(r.json.error, /gmail\.com/);
  r = await signup(alice, 'Alice@Example.com');
  assert.equal(r.status, 201);
  assert.match(r.setCookie!, /HttpOnly/i);
  assert.match(r.setCookie!, /SameSite=Lax/i);
  const u = await db.get('users', 'alice@example.com');
  assert.equal(u!.phone, '010-1234-5678'); // +82 정리
  assert.match(u!.pw, /^scrypt\$/); // 평문 저장 안 함
  assert.equal((await signup(bob, 'alice@example.com')).status, 409);
  assert.equal((await signup(bob, 'bob@example.com')).status, 201);
  // 관리자 주소로는 가입할 수 없음(남이 먼저 가입하면 관리자가 됨). 관리자는 서버에서 직접 만듦
  const taken = await signup(boss, ' BOSS@novalink.kr ');
  assert.equal(taken.status, 400);
  assert.equal(taken.json.field, 'email');
  assert.equal(await db.get('users', 'boss@novalink.kr'), null);
  await db.put('users', 'boss@novalink.kr', { ...u!, email: 'boss@novalink.kr' });
  assert.equal((await boss('POST', '/api/auth/login', { email: 'boss@novalink.kr', password: 'abc12345!' })).status, 200);
});

test('내 정보: 로그인 안 하면 null, 관리자는 서버 목록으로만', async () => {
  assert.equal((await anon('GET', '/api/auth/me')).json.user, null);
  assert.equal((await alice('GET', '/api/auth/me')).json.user.admin, false);
  assert.equal((await boss('GET', '/api/auth/me')).json.user.admin, true);
  assert.equal((await alice('PUT', '/api/auth/me', { name: '앨리스d', phone: '010-1234-5678' })).json.field, 'name');
  assert.equal((await alice('PUT', '/api/auth/me', { name: '앨리스', phone: '01099998888' })).status, 200);
  assert.equal((await alice('GET', '/api/auth/me')).json.user.phone, '010-9999-8888');
});

test('다른 사이트에서 온 요청은 막음 (CSRF)', async () => {
  assert.equal((await alice('PUT', '/api/auth/me', { name: '앨리스', phone: '01099998888' }, { Origin: 'https://evil.example' })).status, 403);
  const r = await app.request('/api/auth/logout', { method: 'POST' }); // Origin 없음
  assert.equal(r.status, 403);
});

test('로그인: 틀린 비밀번호·없는 이메일은 같은 문구, 5번 틀리면 15분 쉼', async () => {
  const c = browser();
  const a = await c('POST', '/api/auth/login', { email: 'bob@example.com', password: 'wrong1!' });
  const b = await c('POST', '/api/auth/login', { email: 'nobody@example.com', password: 'wrong1!' });
  assert.equal(a.status, 401);
  assert.equal(a.json.error, b.json.error);
  for (let i = 0; i < 4; i++) await c('POST', '/api/auth/login', { email: 'bob@example.com', password: 'wrong1!' });
  assert.equal((await c('POST', '/api/auth/login', { email: 'bob@example.com', password: 'abc12345!' })).status, 429);
  const d = browser();
  assert.equal((await d('POST', '/api/auth/login', { email: 'ALICE@example.com', password: 'abc12345!' })).status, 200);
  assert.equal((await d('GET', '/api/auth/me')).json.user.email, 'alice@example.com');
  await d('POST', '/api/auth/logout');
  assert.equal((await d('GET', '/api/auth/me')).json.user, null);
});

test('진단 신청: 금액은 서버가 정함, 목록 밖 값은 버림, 비밀값 거부, 결제 전에는 목록에 안 보임', async () => {
  assert.equal((await anon('POST', '/api/orders', { name: 'x', agree: true })).status, 401);
  assert.equal((await alice('POST', '/api/orders', { name: '', agree: true })).json.field, 'name');
  assert.equal((await alice('POST', '/api/orders', { name: 'x', agree: true, tools: ['<script>'] })).json.field, 'tools');
  assert.equal((await alice('POST', '/api/orders', { name: 'x', agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'], note: 'api_key=sk-abcdefghijklmnopqrstuv' })).status, 400);
  assert.equal((await alice('POST', '/api/orders', { name: 'x', agree: false, tools: ['Cursor'], worries: ['잦은 오류·버그'] })).json.field, 'agree');
  assert.equal((await alice('POST', '/api/orders', { name: 'x', agree: true, tools: ['Cursor'], worries: ['아무거나'] })).json.field, 'worries');
  assert.equal((await alice('POST', '/api/orders', { name: 'x', agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'], svcUrl: 'sf' })).json.field, 'svcUrl'); // 주소 모양 아님 // 걱정되는 점 필수 (목록 밖 값만 있으면 없는 것)
  const r = await alice('POST', '/api/orders', {
    name: '카페 주문 웹', agree: true, amount: 100, tools: ['Cursor', '<script>', 'Cursor'], method: '비트코인',
    svcUrl: 'https://cafe.app', desc: '카페 주문', stage: '유료 판매 중', worries: ['해킹·개인정보 유출', '아무거나'], note: '결제가 걱정돼요', deploy: '배포함',
  });
  assert.equal(r.status, 201);
  assert.equal(r.json.amount, 121000);
  orderId = r.json.id;
  assert.match(orderId, /^NL-\d{6}-[A-Z2-9]{6}$/);
  const o = await db.get('orders', orderId);
  assert.deepEqual(o!.tools, ['Cursor']);
  assert.equal(o!.method, '카드');
  assert.equal(o!.stage, '유료 판매 중');
  assert.deepEqual(o!.worries, ['해킹·개인정보 유출']);
  assert.equal(o!.svcUrl, 'https://cafe.app');
  assert.equal((o as unknown as Record<string, unknown>).deploy, undefined);
  assert.equal((await alice('GET', '/api/orders')).json.orders.length, 0);
  assert.equal((await alice('POST', `/api/orders/${orderId}/submit`, { url: 'https://a.app', agree: true })).status, 404);
});

test('결제 결과: 금액이 다르거나 실패면 결제완료로 안 바뀜', async () => {
  const form = (f: Record<string, string>) => new URLSearchParams(f).toString();
  const post = (f: Record<string, string>) =>
    app.request('/api/orders/pay/return', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form(f) });
  let r = await post({ authResultCode: '0000', orderId, amount: '100', tid: 'T1' });
  assert.match(r.headers.get('location')!, /\/pay-fail\?order=/);
  r = await post({ authResultCode: '9999', orderId, amount: '121000', tid: 'T1' });
  assert.match(r.headers.get('location')!, /\/pay-fail\?order=/);
  assert.equal((await db.get('orders', orderId))!.status, 'pending');
  r = await post({ authResultCode: '0000', orderId, amount: '121000', tid: 'T1' });
  assert.match(r.headers.get('location')!, /\/pay-done\?order=NL-/);
  // 돌아온 주소의 확인 표시: 맞는 표시일 때만 결제됨, 주인의 로그인이 있을 때만 mine 이고 한 번만
  const q = new URL(r.headers.get('location')!).searchParams, order = q.get('order')!, paid = q.get('paid')!;
  const check = async (b: ReturnType<typeof browser>, d: object) => (await b('POST', '/api/orders/pay/check', d)).json;
  assert.deepEqual(await check(anon, { order, paid }), { paid: true, mine: false });
  assert.deepEqual(await check(bob, { order, paid }), { paid: true, mine: false });
  assert.deepEqual(await check(alice, { order, paid }), { paid: true, mine: true });
  assert.deepEqual(await check(alice, { order, paid }), { paid: true, mine: false });
  const no = { paid: false, mine: false };
  assert.deepEqual(await check(alice, { order }), no);
  assert.deepEqual(await check(alice, { order: 'NL-OTHER', paid }), no);
  assert.deepEqual(await check(alice, { order, paid: paid.slice(0, -1) + (paid.endsWith('0') ? '1' : '0') }), no);
  assert.equal(checkPayMark(payMark(order, Date.now() - 11 * 60_000), order), false); // 10분이 지난 표시
  const o = await db.get('orders', orderId);
  assert.equal(o!.status, 'paid');
  assert.equal(o!.paid, today());
  assert.equal(o!.log[0].by, 'alice@example.com');
  assert.ok(outbox.some(m => m.to === 'alice@example.com' && /접수되었습니다/.test(m.subject) && /환불 규정/.test(m.text)));
  assert.ok(outbox.some(m => /새 결제/.test(m.subject) && /결제: 121,000원 · 카드/.test(m.text) && /\/admin$/.test(m.text)));
  // 결제 완료 알림톡 1건, 결과는 처리 기록에 (기다리지 않고 보내므로 잠깐 뒤에 확인)
  const paidTalk = () => kakaoOutbox.filter(k => k.template === 'VC_PAID' && k.params.프로젝트 === o!.name);
  for (let i = 0; i < 50 && !(await db.get('orders', orderId))!.log.some(l => /알림 · 결제 완료/.test(l.what)); i++) await new Promise(ok => setTimeout(ok, 10));
  assert.deepEqual(paidTalk().at(-1)!.params, { 이름: o!.applicant.name, 프로젝트: o!.name, 금액: '121,000' });
  const talks = paidTalk().length;
  assert.equal((await db.get('orders', orderId))!.log.filter(l => /알림 · 결제 완료/.test(l.what)).length, 1);
  r = await post({ authResultCode: '0000', orderId, amount: '121000', tid: 'T1' }); // 새로고침으로 또 와도 그대로
  assert.match(r.headers.get('location')!, /\/pay-done\?order=/);
  assert.equal(paidTalk().length, talks); // 다시 와도 또 보내지 않음
});

test('권한: 남의 주문은 없는 것처럼, 관리자는 볼 수 있음', async () => {
  assert.equal((await alice('GET', `/api/orders/${orderId}`)).status, 200);
  assert.equal((await alice('GET', `/api/orders/${orderId}`)).json.order.tid, undefined); // 내부 값 안 보냄
  assert.equal((await bob('GET', `/api/orders/${orderId}`)).status, 404);
  assert.equal((await bob('POST', `/api/orders/${orderId}/submit`, { url: 'https://x', agree: true })).status, 404);
  assert.equal((await anon('GET', `/api/orders/${orderId}`)).status, 401);
  assert.equal((await boss('GET', `/api/orders/${orderId}`)).status, 200);
  assert.equal((await alice('GET', '/api/admin/orders')).status, 403);
  assert.equal((await anon('GET', '/api/admin/orders')).status, 401);
  const r = await boss('GET', '/api/admin/orders');
  assert.equal(r.json.orders.length, 1);
  assert.equal(r.json.orders[0].member, true);
});

test('자료 제출: ZIP·GitHub·서비스 주소 중 하나 이상(여러 개 가능), 주소 형식, ZIP은 올린 파일 없으면 거부, 비밀값 거부, 환불 불가 확인 필수, 제출하면 진단 중', async () => {
  const sub = (b: Record<string, unknown>) => alice('POST', `/api/orders/${orderId}/submit`, { agree: true, db: 'no', ...b });
  assert.equal((await sub({ repo: 'github.com/a/b', db: '' })).status, 400); // DB 안 고름
  assert.equal((await sub({ repo: 'github.com/a/b', db: 'supabase' })).status, 400); // Supabase 골랐는데 결과 없음
  assert.equal((await sub({ repo: 'github.com/a/b', db: 'firebase', dbText: '  ' })).status, 400);
  assert.equal((await sub({ repo: 'github.com/a/b', db: 'supabase', dbText: '안녕하세요' })).status, 400); // 결과 모양 아님
  assert.equal((await sub({ repo: 'github.com/a/b', db: 'firebase', dbText: '규칙 없음' })).status, 400);
  assert.equal((await sub({})).status, 400); // 아무것도 안 보냄
  assert.equal((await sub({ repo: '', url: '' })).status, 400);
  assert.equal((await sub({ zip: true })).status, 400); // 올린 파일 없음
  assert.equal((await sub({ repo: 'sf' })).status, 400); // GitHub 주소 모양 아님
  assert.equal((await sub({ repo: 'gitlab.com/a/b' })).status, 400);
  assert.equal((await sub({ url: 'sf' })).status, 400); // 주소 모양 아님
  assert.equal((await sub({ url: 'http://localhost:3000' })).status, 400);
  assert.equal((await sub({ repo: 'github.com/a/b', url: 'sf' })).status, 400); // 둘 다 보내면 둘 다 맞아야
  const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0';
  assert.equal((await sub({ repo: 'github.com/a/b', db: 'supabase', dbText: `{"tables": [], "key": "${jwt}"}` })).status, 400);
  assert.equal((await sub({ repo: 'github.com/a/b', agree: false })).json.field, 'agree');
  // 정상 구조 결과의 service_role 낱말은 통과(64KB 넘는 붙여넣기도), 주소는 https:// 로 정리, 점검용 계정 비밀번호는 검사 안 함
  const dbText = JSON.stringify({ tables: [], policies: [{ roles: '{service_role}', qual: "(auth.role() = 'service_role'::text)" }] }) + ' '.repeat(100000);
  const r = await sub({ repo: 'github.com/a/b.git', url: 'cafe.app/', db: 'supabase', dbText, accounts: '계정1: t1@a.app / password: test1234' });
  assert.equal(r.status, 200);
  assert.equal(r.json.order.status, 'prep');
  assert.ok(r.json.order.due);
  const o = await db.get('orders', orderId);
  assert.equal(o!.info!.url, 'https://cafe.app');
  assert.equal(o!.info!.repo, 'https://github.com/a/b');
  assert.equal(o!.info!.zip, undefined);
  const mail = outbox.find(m => /자료 제출/.test(m.subject))!;
  assert.match(mail.text, /github\.com\/a\/b/);
  assert.doesNotMatch(mail.text, /test1234|service_role/); // 계정·DB 구조 내용은 메일에 안 실음
  assert.equal((await sub({ repo: 'github.com/a/b' })).status, 409);
});

test('탈퇴: 진행 중인 진단이 있으면 막음', async () => {
  const r = await alice('POST', '/api/auth/withdraw', { password: 'abc12345!', agree: true });
  assert.equal(r.status, 409);
  assert.equal(r.json.open[0].id, orderId);
});

test('보완 요청: 기한 멈춤·고객 화면 기한 숨김, 7일 전엔 그 사유로 환불 불가, 보완 받으면 기한 다시, 메모', async () => {
  assert.equal((await alice('POST', `/api/admin/orders/${orderId}/hold`, { what: 'x' })).status, 403);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/hold`, { what: '' })).json.field, 'what');
  const h = await boss('POST', `/api/admin/orders/${orderId}/hold`, { what: 'GitHub 초대 수락 안 됨' });
  assert.equal(h.status, 200);
  assert.equal(h.json.order.hold.at, today());
  assert.equal(h.json.order.due, undefined);
  // 고객에게 알림톡(기한 = 보완받을 마지막 날(요청 다음 날부터 7일), 그다음 날부터 환불 가능) + 같은 내용 메일, 처리 기록에 남김
  assert.deepEqual(kakaoOutbox.at(-1), { template: 'VC_HOLD', to: '010-9999-8888', params: { 이름: '앨리스', 프로젝트: h.json.order.name, 요청내용: 'GitHub 초대 수락 안 됨', 기한: addDays(today(), 7) } });
  assert.ok(outbox.some(m => m.to === 'alice@example.com' && /자료 보완 요청/.test(m.subject) && m.text.includes(addDays(today(), 7) + '까지')));
  assert.match(h.json.order.log.at(-1).what, /^고객 알림 · 자료 보완 요청 \(알림톡·메일\)/);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/hold`, { what: '또' })).status, 409);
  assert.equal((await sendReport(boss, orderId, 'a.pdf')).status, 409);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/refund`, { reason: '보완 요청 후 7일 동안 보완 없음' })).json.field, 'reason');
  const r = await boss('POST', `/api/admin/orders/${orderId}/resume`);
  assert.equal(r.status, 200);
  assert.equal(r.json.order.hold, undefined);
  assert.ok(r.json.order.due);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/resume`)).status, 409);
  assert.equal((await alice('POST', `/api/admin/orders/${orderId}/note`, { text: 'x' })).status, 403);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/note`, { text: '' })).json.field, 'text');
  const n = await boss('POST', `/api/admin/orders/${orderId}/note`, { text: '보완 요청 전화 완료' });
  assert.equal(n.json.order.log.at(-1).what, '메모 · 보완 요청 전화 완료');
});

test('영업일 계산: 보완으로 멈춘 영업일만큼 기한이 밀림', () => {
  assert.equal(bizDaysBetween('2026.12.04', '2026.12.07'), 1); // 금 → 월: 주말 빼고 1일
  assert.equal(dueDay('2026.12.01', 2), addBizDays('2026.12.01', 9));
  // 공휴일도 뺌: 성탄절·새해 첫날 / 설 연휴와 대체공휴일 / 추석 연휴
  assert.equal(dueDay('2026.12.23'), '2027.01.05');
  assert.equal(dueDay('2027.02.04'), '2027.02.17');
  assert.equal(dueDay('2027.09.10'), '2027.09.24');
  assert.equal(bizDaysBetween('2026.12.24', '2026.12.28'), 1);
});

test('보고서: PDF만, 올리면 전달완료, 주인·관리자만 받음', async () => {
  assert.equal((await sendReport(alice, orderId)).status, 403);
  assert.equal((await sendReport(boss, orderId, 'a.pdf', 'MZ fake')).status, 400);
  // 이름만 .pdf 인 파일은 거절(위), 빈 파일·한도 초과·안 올린 파일·잘못된 번호도 거절
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/report/upload`, { name: 'a.pdf', size: 0 })).status, 400);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/report/upload`, { name: 'a.pdf', size: 501 * 1048576 })).status, 413);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/report`, { at: '1700000000000', name: 'a.pdf' })).status, 400);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/report`, { at: '../../x', name: 'a.pdf' })).status, 400);
  assert.equal((await db.get('orders', orderId))!.status, 'prep');
  const r = await sendReport(boss, orderId, '카페_진단보고서.pdf');
  assert.equal(r.status, 200);
  assert.equal(r.json.order.status, 'done');
  assert.equal(r.json.order.purgeDue, addDays(today(), PURGE_DAYS));
  assert.deepEqual(kakaoOutbox.at(-1)!.params, { 이름: '앨리스', 프로젝트: r.json.order.name, 전달일: today() });
  assert.equal(kakaoOutbox.at(-1)!.template, 'VC_REPORT');
  assert.ok(outbox.some(m => m.to === 'alice@example.com' && /보고서가 준비되었습니다/.test(m.subject)));
  const sentBefore = kakaoOutbox.length;
  const dl = await alice('GET', `/api/orders/${orderId}/report`);
  assert.equal(dl.status, 200);
  assert.equal(dl.res.headers.get('content-type'), 'application/pdf');
  assert.match(dl.res.headers.get('content-disposition')!, /^inline; .*filename\*=UTF-8''/);
  assert.equal(dl.res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(dl.res.headers.get('content-security-policy'), "frame-ancestors 'none'"); // 브라우저 PDF 보기가 막히지 않게
  const dl2 = await alice('GET', `/api/orders/${orderId}/report?download=1`);
  assert.match(dl2.res.headers.get('content-disposition')!, /^attachment; /);
  assert.equal((await bob('GET', `/api/orders/${orderId}/report?download=1`)).status, 404);
  assert.equal((await bob('GET', `/api/orders/${orderId}/report`)).status, 404);
  const o = await db.get('orders', orderId);
  assert.equal(o!.log.at(-2)!.by, 'boss@novalink.kr'); // 마지막은 고객 알림(시스템)
  // 잘못 올린 파일 바꾸기: 전달일은 그대로, 기록 남김
  const again = await sendReport(boss, orderId, '카페_진단보고서_수정.pdf');
  assert.equal(again.status, 200);
  assert.equal(again.json.order.report.name, '카페_진단보고서_수정.pdf');
  assert.equal(again.json.order.done, today());
  assert.match(again.json.order.log.at(-1).what, /^보고서 다시 올림/);
  assert.equal(kakaoOutbox.length, sentBefore); // 다시 올리기는 알리지 않음
  // PDF 가 아닌 파일은 올릴 곳을 받을 때도, 전달할 때도 거절
  assert.equal((await sendReport(boss, orderId, '보고서.html', '<script>1</script>')).status, 400);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/report`, { at: '1700000000000', name: '보고서.hwp' })).json.error, 'PDF 파일만 올릴 수 있습니다.');
});

test('환불: 사유 확인, 자료 낸 뒤에는 "제출 전" 사유 불가, 두 번 안 됨', async () => {
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/refund`, { reason: '아무거나' })).status, 400);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/refund`, { reason: '고객 요청 (자료 제출 전)' })).status, 400);
  const r = await boss('POST', `/api/admin/orders/${orderId}/refund`, { reason: '보고서 전달 기한(7영업일) 초과' });
  assert.equal(r.status, 200);
  assert.equal(r.json.order.refund.reason, '보고서 전달 기한(7영업일) 초과');
  assert.deepEqual(kakaoOutbox.at(-1), { template: 'VC_REFUND', to: '010-9999-8888', params: { 이름: '앨리스', 프로젝트: r.json.order.name, 금액: '121,000', 방법: '카드 결제 취소' } });
  assert.ok(outbox.some(m => m.to === 'alice@example.com' && /환불이 완료되었습니다/.test(m.subject) && m.text.includes('121,000원')));
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/refund`, { reason: '회사 사정으로 진단 불가' })).status, 409);
});

test('자동 파기: 기한(180일)이 지나면 제출 자료를 지우고 "시스템"으로 기록', async () => {
  assert.equal(await runPurge(), 0); // 아직 기한 전
  assert.equal(await runPurge(Date.now() + (PURGE_DAYS - 1) * 86400_000), 0); // 하루 전까지 그대로
  assert.ok((await db.get('orders', orderId))!.info);
  assert.equal(await runPurge(Date.now() + (PURGE_DAYS + 1) * 86400_000), 1);
  const o = await db.get('orders', orderId);
  assert.equal(o!.info, undefined);
  assert.equal(o!.svcUrl, undefined);
  assert.equal(o!.note, undefined);
  assert.ok(o!.purged);
  assert.equal(o!.log.at(-1)!.by, '시스템');
  assert.equal(await runPurge(Date.now() + (PURGE_DAYS + 1) * 86400_000), 0); // 두 번 안 함
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/purge`, { confirm: true })).status, 409);
});

test('비밀번호 찾기: 없는 이메일도 같은 응답, 5번 틀리면 다시 받기, 바꾸면 다른 로그인 끊김', async () => {
  const c = browser();
  const none = await c('POST', '/api/auth/reset/send', { email: 'nobody@example.com' });
  const yes = await c('POST', '/api/auth/reset/send', { email: 'bob@example.com' });
  assert.deepEqual(none.json, yes.json);
  assert.ok(!outbox.some(m => m.to === 'nobody@example.com'));
  const code = outbox.filter(m => m.to === 'bob@example.com').at(-1)!.text.match(/\d{6}/)![0];
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await c('POST', '/api/auth/reset/verify', { email: 'bob@example.com', code: wrong });
  assert.match((await c('POST', '/api/auth/reset/verify', { email: 'bob@example.com', code })).json.error, /다시 받아/);
  await c('POST', '/api/auth/reset/send', { email: 'bob@example.com' });
  const code2 = outbox.filter(m => m.to === 'bob@example.com').at(-1)!.text.match(/\d{6}/)![0];
  const v = await c('POST', '/api/auth/reset/verify', { email: 'bob@example.com', code: code2 });
  assert.ok(v.json.resetToken);
  assert.equal((await c('POST', '/api/auth/reset/verify', { email: 'bob@example.com', code: code2 })).status, 400); // 한 번만
  assert.equal((await c('POST', '/api/auth/reset/confirm', { email: 'bob@example.com', resetToken: v.json.resetToken, password: 'short' })).json.field, 'password');
  assert.equal((await c('POST', '/api/auth/reset/confirm', { email: 'bob@example.com', resetToken: v.json.resetToken, password: 'newpass12!' })).status, 200);
  assert.equal((await bob('GET', '/api/auth/me')).json.user, null); // 기존 로그인 끊김
  assert.equal((await c('POST', '/api/auth/reset/confirm', { email: 'bob@example.com', resetToken: v.json.resetToken, password: 'newpass12!' })).status, 400);
  const e = browser();
  assert.equal((await e('POST', '/api/auth/login', { email: 'bob@example.com', password: 'newpass12!' })).status, 200);
});

test('탈퇴: 회원 정보는 지우고 결제 기록은 남김', async () => {
  assert.equal((await alice('POST', '/api/auth/withdraw', { password: 'wrong', agree: true })).json.field, 'password');
  assert.equal((await alice('POST', '/api/auth/withdraw', { password: 'abc12345!', agree: true })).status, 200);
  assert.equal(await db.get('users', 'alice@example.com'), null);
  assert.equal((await alice('GET', '/api/auth/me')).json.user, null);
  assert.ok(await db.get('orders', orderId));
  const list = await boss('GET', '/api/admin/orders');
  assert.equal(list.json.orders[0].member, false);
});

test('오류: 고객에게는 내부 내용 없이, 운영자에게 메일', async () => {
  const r = await anon('GET', '/api/_test/boom');
  assert.equal(r.status, 500);
  assert.doesNotMatch(JSON.stringify(r.json), /테스트 오류|at /);
  assert.ok(outbox.some(m => /진단 사이트 오류/.test(m.subject) && /테스트 오류/.test(m.text)));
  assert.equal((await anon('GET', '/api/nothing')).status, 404);
});

test('보안 헤더·캐시 금지', async () => {
  const r = await anon('GET', '/api/auth/me');
  assert.equal(r.res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.res.headers.get('cache-control'), 'no-store');
});

test('코드 ZIP: 올릴 곳은 서버가 정하고(크기 한도 서명), 실제로 올라간 파일만 제출, 파기 때 함께 삭제', async () => {
  const bob = browser();
  assert.equal((await signup(bob, 'zip@example.com')).status, 201);
  const id = (await bob('POST', '/api/orders', { name: '사주 앱', agree: true, tools: ['Lovable'], worries: ['AI·서버 요금 폭탄'] })).json.id;
  assert.equal((await bob('POST', `/api/orders/${id}/mock-pay`)).status, 200);
  const up = (b: Record<string, unknown>) => bob('POST', `/api/orders/${id}/upload`, b);
  assert.equal((await up({ name: '.env', size: 10 })).status, 400);
  assert.equal((await up({ name: 'a.rar', size: 10 })).status, 400);
  assert.equal((await up({ name: 'a.zip', size: (ZIP_MAX_MB + 1) * 1048576 })).status, 400);
  const eve = browser();
  await signup(eve, 'eve@example.com');
  assert.equal((await eve('POST', `/api/orders/${id}/upload`, { name: 'a.zip', size: 10 })).status, 404); // 남의 주문
  const sub = () => bob('POST', `/api/orders/${id}/submit`, { zip: true, repo: 'github.com/bob/app', db: 'no', agree: true });
  assert.equal((await sub()).status, 400); // 올릴 곳도 안 받음
  const r = await up({ name: 'my app.zip', size: 4 });
  assert.equal(r.status, 200);
  assert.match(r.json.fields.key, new RegExp(`^uploads/${id}/[0-9]+[.]zip$`));
  assert.equal((await sub()).status, 400); // 아직 안 올림
  const send = (fields: Record<string, string>, data = 'PK\x03\x04') => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    fd.append('file', new Blob([data]), 'my app.zip');
    return bob('POST', r.json.url, fd);
  };
  assert.equal((await send({ ...r.json.fields, key: `uploads/${orderId}/x.zip` })).status, 403); // 위치를 바꾸면 서명이 안 맞음
  assert.equal((await send({ ...r.json.fields, max: '999999999' })).status, 403); // 한도를 바꿔도
  assert.equal((await send(r.json.fields, 'NOPE')).status, 204);
  assert.equal((await sub()).status, 400); // 이름만 .zip 인 파일 (앞이 PK 아님)
  assert.equal((await up({ name: 'a'.repeat(200) + '.zip', size: 4 })).status, 400); // 이름이 너무 김
  assert.equal((await send(r.json.fields)).status, 204);
  const s = await sub();
  assert.equal(s.status, 200);
  assert.deepEqual(s.json.order.info.zip, { name: 'my app.zip', size: 4 });
  assert.equal(s.json.order.info.repo, 'https://github.com/bob/app'); // ZIP 과 GitHub 주소 함께
  assert.equal(s.json.order.upload, undefined); // 저장 위치는 고객에게 안 보냄
  // 제출하면 확정 위치로 옮김 → 받아 둔 양식(1시간 유효)으로 다시 올려도 진단할 파일은 안 바뀜
  const sent = (await db.get('orders', id))!.upload!.key;
  assert.equal(sent, `uploads/${id}/submitted.zip`);
  assert.equal(await files.size(r.json.fields.key), null);
  assert.equal((await send(r.json.fields, 'PK-바꿔치기')).status, 204);
  // 관리자만 받기, 받으면 처리 기록
  assert.equal((await bob('GET', `/api/admin/orders/${id}/zip`)).status, 403);
  const boss2 = browser();
  await boss2('POST', '/api/auth/login', { email: 'boss@novalink.kr', password: 'abc12345!' });
  // 받을 수 있는지만 묻기: 기록 안 남김
  const logs = (await db.get('orders', id))!.log.length;
  assert.equal((await boss2('GET', `/api/admin/orders/${id}/zip?check=1`)).json.ok, true);
  assert.equal((await db.get('orders', id))!.log.length, logs);
  const z = await boss2('GET', `/api/admin/orders/${id}/zip`);
  assert.equal(z.status, 200);
  assert.equal(await z.res.text(), 'PK');
  assert.match((await db.get('orders', id))!.log.at(-1)!.what, /코드 ZIP 내려받음/);
  const o = (await db.get('orders', id))!;
  const key = o.upload!.key;
  assert.ok(await files.size(key));
  // 저장소에서 먼저 지워진 경우(S3 수명 주기): 오류 파일 대신 안내 문구
  const kept = (await files.get(key))!;
  await files.del(key);
  const gone = await boss2('GET', `/api/admin/orders/${id}/zip?check=1`);
  assert.equal(gone.status, 404);
  assert.match(gone.json.error, /보관 기간이 지나/);
  await files.put(key, new Uint8Array(kept));
  await purge(o, '시스템', '테스트 파기');
  assert.equal(await files.size(key), null);
  const after = await boss2('GET', `/api/admin/orders/${id}/zip`);
  assert.equal(after.status, 404); // 파기 뒤엔 없음
  assert.match(after.json.error, /파기/);
});

test('환불 사유는 상태별로만, 자료 내기 전 환불하면 올려 둔 ZIP도 삭제', async () => {
  const cu = browser();
  await signup(cu, 'refund@example.com');
  const id = (await cu('POST', '/api/orders', { name: '앱', agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'] })).json.id;
  await cu('POST', `/api/orders/${id}/mock-pay`);
  const up = (await cu('POST', `/api/orders/${id}/upload`, { name: 'a.zip', size: 4 })).json;
  const fd = new FormData();
  for (const [k, v] of Object.entries(up.fields as Record<string, string>)) fd.append(k, v);
  fd.append('file', new Blob(['PK']), 'a.zip');
  assert.equal((await cu('POST', up.url, fd)).status, 204);
  const boss2 = browser();
  await boss2('POST', '/api/auth/login', { email: 'boss@novalink.kr', password: 'abc12345!' });
  const rf = (reason: string) => boss2('POST', `/api/admin/orders/${id}/refund`, { reason });
  assert.equal((await rf('약속한 내용과 다르게 진단함')).status, 400); // 전달 전에는 못 고름
  assert.equal((await rf('보고서 전달 기한(7영업일) 초과')).status, 400);
  assert.equal((await rf('고객 요청 (자료 제출 전)')).status, 200);
  const o = (await db.get('orders', id))!;
  assert.equal(o.upload, undefined);
  assert.equal(await files.size(up.fields.key), null);
});

test('무통장입금: 입금자명·증빙 검사, 입금 대기로 바로 보임, 안내 메일, 입금 전엔 자료 못 냄, 고객 취소, 관리자 입금 확인, 기한 지나면 자동 취소, 계좌 환불', async () => {
  const cu = browser();
  await signup(cu, 'bank@example.com');
  const base = { name: '커뮤니티', agree: true, tools: ['Bolt'], worries: ['잦은 오류·버그'], method: '계좌이체' };
  assert.equal((await cu('POST', '/api/orders', { ...base, depositor: '' })).json.field, 'dep');
  assert.equal((await cu('POST', '/api/orders', { ...base, depositor: '김고객', tax: '현금영수증', taxInfo: { phone: '02-123-4567' } })).json.field, 'txp');
  assert.equal((await cu('POST', '/api/orders', { ...base, depositor: '김고객', tax: '세금계산서', taxInfo: { bizName: '가게', bizNo: '510-22-64561', ceo: '김', email: 'a@b.co' } })).json.field, 'txb');
  // 개인(발급 안 함)은 입금자명만 있으면 됨
  const mails = outbox.length;
  const r = await cu('POST', '/api/orders', { ...base, depositor: '김고객', amount: 1, taxInfo: { bizName: '무시됨' } });
  assert.equal(r.status, 201);
  assert.equal(r.json.bank, true);
  const id = r.json.id;
  let o = (await db.get('orders', id))!;
  assert.equal(o.status, 'wait');
  assert.equal(o.amount, 121000);
  assert.equal(o.tax, '없음');
  assert.equal(o.taxInfo, undefined);
  assert.equal(o.paid, undefined); // 결제일은 실제로 입금을 확인했을 때만
  assert.equal(r.json.order.applied, today()); // 화면에는 결제일 대신 신청일
  assert.match(o.bank!.due, /^\d{4}\.\d\d\.\d\d \d\d:\d\d$/); // 분 단위까지
  assert.ok(Math.abs(Date.parse(o.bank!.due.replace(/\./g, '-').replace(' ', 'T') + ':00+09:00') - (Date.now() + 5 * 86400_000)) < 120_000); // 신청 시각 + 5일
  assert.ok(outbox.slice(mails).some(m => m.subject.includes('입금 안내') && m.text.includes('김고객') && m.text.includes('121,000원')));
  // 고객 메일은 디자인한 HTML 도 함께 (값은 이스케이프)
  const html = outbox.slice(mails).find(m => m.subject.includes('입금 안내'))!.html!;
  assert.match(html, /<!DOCTYPE html>/);
  assert.match(html, /김고객/);
  assert.match(html, /mail-logo\.png/);
  assert.equal((await cu('GET', '/api/orders')).json.orders.length, 1); // 결제창 대기(pending)와 달리 바로 보임
  assert.equal((await cu('POST', `/api/orders/${id}/upload`, { name: 'a.zip', size: 4 })).status, 409); // 입금 전엔 자료 못 냄
  // 사업자: 세금계산서 정보는 정리된 값으로
  const biz = await cu('POST', '/api/orders', { ...base, depositor: '(주)가게', tax: '세금계산서', taxInfo: { bizName: '가게', bizNo: '5102264560', ceo: '김대표', email: 'TAX@Shop.co.kr' } });
  assert.deepEqual((await db.get('orders', biz.json.id))!.taxInfo, { bizName: '가게', bizNo: '510-22-64560', ceo: '김대표', email: 'tax@shop.co.kr' });
  // 고객 취소 (입금 전만)
  assert.equal((await cu('POST', `/api/orders/${biz.json.id}/cancel`)).status, 200);
  assert.equal((await cu('POST', `/api/orders/${biz.json.id}/cancel`)).status, 409);
  // 관리자 입금 확인 → 결제완료 + 결제 완료 메일
  const ad = browser();
  await ad('POST', '/api/auth/login', { email: 'boss@novalink.kr', password: 'abc12345!' });
  assert.equal((await cu('POST', `/api/admin/orders/${id}/deposit`, { confirm: true })).status, 403);
  assert.equal((await ad('POST', `/api/admin/orders/${id}/deposit`, {})).json.field, 'confirm');
  const m2 = outbox.length;
  // 결제 완료 알림톡은 신청 때가 아니라 입금을 확인한 뒤에만
  const talked = async () => (await db.get('orders', id))!.log.filter(l => /알림 · 결제 완료/.test(l.what)).length;
  assert.equal(await talked(), 0);
  assert.equal((await ad('POST', `/api/admin/orders/${id}/deposit`, { confirm: true })).status, 200);
  for (let i = 0; i < 50 && !(await talked()); i++) await new Promise(ok => setTimeout(ok, 10));
  assert.equal(await talked(), 1);
  assert.equal(kakaoOutbox.at(-1)!.template, 'VC_PAID');
  o = (await db.get('orders', id))!;
  assert.equal(o.status, 'paid');
  assert.equal(o.tid, undefined);
  assert.equal(o.paid, today());
  assert.ok(o.log.some(l => l.what === '입금 확인 → 결제 완료' && l.by === 'boss@novalink.kr'));
  assert.ok(outbox.slice(m2).some(m => m.text.includes('입금이 확인되었습니다')));
  assert.equal((await ad('POST', `/api/admin/orders/${id}/deposit`, { confirm: true })).status, 409);
  // 계좌 환불: 돌려줄 계좌 필수, 결제사 취소 없이 기록
  assert.equal((await ad('POST', `/api/admin/orders/${id}/refund`, { reason: '고객 요청 (자료 제출 전)' })).json.field, 'account');
  assert.equal((await ad('POST', `/api/admin/orders/${id}/refund`, { reason: '고객 요청 (자료 제출 전)', account: '국민 123-45 김고객' })).status, 200);
  assert.equal(open((await db.get('orders', id))!.refund!.account!, id), '국민 123-45 김고객');
  // 기한이 지나면 자동 취소 + 메일, 늦게 입금하면 관리자가 확인할 수 있음
  // 사업자 지출증빙용 현금영수증: 사업자등록번호로
  const cashBiz = await cu('POST', '/api/orders', { ...base, depositor: '가게', tax: '현금영수증', taxInfo: { bizNo: '510-22-64561' } });
  assert.equal(cashBiz.json.field, 'txq');
  const cb = (await cu('POST', '/api/orders', { ...base, depositor: '가게', tax: '현금영수증', taxInfo: { bizNo: '5102264560' } })).json.id;
  assert.deepEqual((await db.get('orders', cb))!.taxInfo, { bizNo: '510-22-64560' });
  const late = (await cu('POST', '/api/orders', { ...base, depositor: '김고객', tax: '현금영수증', taxInfo: { phone: '+82 10-1234-5678' } })).json.id;
  assert.equal((await db.get('orders', late))!.taxInfo!.phone, '010-1234-5678');
  await runPurge(Date.now() + 5 * 86400_000 - 120_000);
  assert.equal((await db.get('orders', late))!.cancel, undefined); // 기한 직전은 그대로
  const m3 = outbox.length;
  await runPurge(Date.now() + 5 * 86400_000 + 120_000);
  assert.equal((await db.get('orders', late))!.cancel!.why, '입금 기한이 지나 자동 취소');
  assert.ok(outbox.slice(m3).some(m => m.subject.includes('입금 기한')));
  assert.equal((await ad('POST', `/api/admin/orders/${late}/tax-issued`)).status, 409); // 입금 전엔 발급 표시 안 됨
  assert.equal((await ad('POST', `/api/admin/orders/${late}/deposit`, { confirm: true })).status, 200);
  assert.equal((await ad('POST', `/api/admin/orders/${late}/tax-issued`)).status, 200);
  assert.equal((await db.get('orders', late))!.taxIssued, today());
});

test('비밀번호 바꾸기: 지금 비밀번호 확인(확인만 하기 포함), 규칙 검사, 바꾸면 이 기기까지 모든 로그인 끊김', async () => {
  const a = browser(), other = browser();
  await signup(a, 'pw@example.com');
  await other('POST', '/api/auth/login', { email: 'pw@example.com', password: 'abc12345!' });
  assert.equal((await a('POST', '/api/auth/password', { current: 'wrong1234!', password: 'short', check: true })).json.field, 'current');
  assert.equal((await a('POST', '/api/auth/password', { current: 'abc12345!', password: 'short', check: true })).status, 200);
  assert.equal((await a('POST', '/api/auth/password', { current: 'abc12345!', password: 'new12345!', check: true })).status, 200); // 확인만: 바뀌지 않음
  assert.equal((await browser()('POST', '/api/auth/login', { email: 'pw@example.com', password: 'abc12345!' })).status, 200);
  assert.equal((await a('POST', '/api/auth/password', { current: 'wrong1234!', password: 'new12345!' })).json.field, 'current');
  assert.equal((await a('POST', '/api/auth/password', { current: 'abc12345!', password: 'short' })).json.field, 'password');
  assert.equal((await a('POST', '/api/auth/password', { current: 'abc12345!', password: 'abc12345!' })).json.field, 'password');
  assert.equal((await a('POST', '/api/auth/password', { current: 'abc12345!', password: 'new12345!' })).status, 200);
  assert.equal((await a('GET', '/api/auth/me')).json.user, null);
  assert.equal((await other('GET', '/api/auth/me')).json.user, null);
  assert.equal((await browser()('POST', '/api/auth/login', { email: 'pw@example.com', password: 'new12345!' })).status, 200);
});

test('S3 서명(SigV4): AWS 공식 예제와 같은 값', () => {
  const auth = authorization({
    method: 'GET', path: '/test.txt', date: '20130524T000000Z', region: 'us-east-1', service: 's3',
    keyId: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    headers: { host: 'examplebucket.s3.amazonaws.com', range: 'bytes=0-9', 'x-amz-content-sha256': 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'x-amz-date': '20130524T000000Z' },
  });
  assert.match(auth, /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
});

/* ───── 출시 전 점검(2026.12.08)에서 고친 것 ───── */

const { clearHits } = await import('../src/auth.ts');
/** 테스트는 모두 같은 IP 라 가입 횟수 제한(시간당 10번)에 걸리지 않게 비우고 가입 */
const freshSignup = (b: ReturnType<typeof browser>, email: string) => (clearHits('signup:unknown'), signup(b, email));

const bossLogin = async () => {
  const b = browser();
  clearHits('loginip:unknown'); // 테스트는 모두 같은 IP 라 로그인 횟수 제한에 걸리지 않게
  await b('POST', '/api/auth/login', { email: 'boss@novalink.kr', password: 'abc12345!' });
  return b;
};
/** 회원 하나 + 카드 결제 대기 주문 하나 */
const newPendingOrder = async (email: string) => {
  const cu = browser();
  assert.equal((await freshSignup(cu, email)).status, 201);
  const id: string = (await cu('POST', '/api/orders', { name: '결제 앱', agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'] })).json.id;
  return { cu, id };
};
const payReturn = (f: Record<string, string>) =>
  app.request('/api/orders/pay/return', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(f).toString() });

/** 나이스페이 API 흉내: 승인·취소·거래 조회 요청을 기록하고, 응답은 테스트가 정함 (취소·조회는 기본: 성공·결제됨) */
async function withNicepay(
  approveReply: (body: Record<string, unknown>) => Record<string, unknown>,
  run: (calls: string[]) => Promise<void>,
  other: { cancel?: Record<string, unknown>; status?: string } = {},
) {
  const { config } = await import('../src/config.ts');
  const realFetch = globalThis.fetch, mode = config.nicepay.mode;
  const calls: string[] = [];
  config.nicepay.mode = 'sandbox';
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url), body = JSON.parse(String(init?.body ?? '{}'));
    if (!u.includes('nicepay')) return realFetch(url, init);
    if (u.endsWith('/cancel')) {
      calls.push('cancel');
      return Response.json(other.cancel ?? { resultCode: '0000' });
    }
    if ((init?.method ?? 'GET') === 'GET') {
      calls.push('status');
      return Response.json({ resultCode: '0000', status: other.status ?? 'paid' });
    }
    calls.push('approve');
    await new Promise(r => setTimeout(r, 30)); // 승인이 조금 걸리는 동안 같은 결과가 또 옴
    return Response.json(approveReply(body));
  }) as typeof fetch;
  try {
    await run(calls);
  } finally {
    globalThis.fetch = realFetch;
    config.nicepay.mode = mode;
  }
}

test('설정: NODE_ENV 를 빠뜨려도 실서비스로 보고, 결제 방식·관리자 이메일이 없으면 켜지지 않음', async () => {
  const { spawnSync } = await import('node:child_process');
  const load = (env: Record<string, string>) => {
    const r = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', "await import('./src/config.ts')"], {
      cwd: path.resolve(import.meta.dirname, '..'),
      env: { PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '', ...env },
      encoding: 'utf8',
    });
    return { ok: r.status === 0, err: r.stderr };
  };
  assert.equal(load({ NODE_ENV: 'development' }).ok, true); // npm run dev
  const noEnv = load({}); // .env 를 빠뜨리고 켬 → mock 결제가 열리지 않고 멈춤
  assert.equal(noEnv.ok, false);
  assert.match(noEnv.err, /NICEPAY_MODE/);
  const prod = { NICEPAY_MODE: 'live', NICEPAY_CLIENT_ID: 'c', NICEPAY_SECRET_KEY: 's', S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's' };
  assert.match(load(prod).err, /ADMIN_EMAILS/);
  assert.match(load({ ...prod, NICEPAY_SECRET_KEY: '' }).err, /NICEPAY_SECRET_KEY/);
  // 빠뜨리면 조용히 잘못 도는 설정도 막음 (DB 가 파일로, 링크가 localhost 로, 메일이 안 나감)
  const full = { ...prod, ADMIN_EMAILS: 'a@novalink.co.kr', DB: 'firestore', PUBLIC_URL: 'https://vibe.example.com', SITE_ORIGIN: 'https://vibe.example.com', RESEND_API_KEY: 're_x', DATA_KEY: Buffer.alloc(32, 7).toString('base64') };
  assert.equal(load(full).ok, true);
  assert.match(load({ ...full, DATA_KEY: '' }).err, /DATA_KEY/); // 암호화 키가 없거나 짧으면 안 켜짐
  assert.match(load({ ...full, DATA_KEY: 'c2hvcnQ=' }).err, /32바이트/);
  assert.match(load({ ...full, DB: '' }).err, /DB=firestore/);
  assert.match(load({ ...full, PUBLIC_URL: '' }).err, /PUBLIC_URL/);
  assert.match(load({ ...full, PUBLIC_URL: 'http://vibe.example.com' }).err, /PUBLIC_URL/);
  assert.match(load({ ...full, SITE_ORIGIN: '' }).err, /SITE_ORIGIN/);
  assert.match(load({ ...full, RESEND_API_KEY: '' }).err, /RESEND_API_KEY/);
});

test('탈퇴 뒤 같은 이메일로 새로 가입해도 예전 주문·보고서는 안 보임 (관리자는 신청 당시 이메일로 봄)', async () => {
  const { cu, id } = await newPendingOrder('leave@example.com');
  await cu('POST', `/api/orders/${id}/mock-pay`);
  assert.equal((await cu('POST', `/api/orders/${id}/submit`, { url: 'https://leave.app', db: 'no', agree: true })).status, 200);
  const boss2 = await bossLogin();
  assert.equal((await sendReport(boss2, id)).status, 200);
  assert.equal((await cu('POST', '/api/auth/withdraw', { password: 'abc12345!', agree: true })).status, 200);
  const o = (await db.get('orders', id))!;
  assert.equal(o.email, '');
  assert.equal(o.applicant.email, 'leave@example.com'); // 결제 기록용 연락처는 보관
  const other = browser();
  assert.equal((await freshSignup(other, 'leave@example.com')).status, 201);
  assert.equal((await other('GET', '/api/orders')).json.orders.length, 0);
  assert.equal((await other('GET', `/api/orders/${id}`)).status, 404);
  assert.equal((await other('GET', `/api/orders/${id}/report`)).status, 404);
  const a = (await boss2('GET', `/api/admin/orders/${id}`)).json.order;
  assert.equal(a.email, 'leave@example.com');
  assert.equal(a.member, false);
  // 보고서 파일은 탈퇴 때 지움(개인정보처리방침: 탈퇴할 때까지), 기록엔 남김. 탈퇴한 신청엔 다시 올릴 수 없음
  assert.equal(o.report, undefined);
  assert.equal(await files.get(`reports/${id}`), null);
  assert.ok(o.log.some(l => /보고서 파일 삭제 \(회원 탈퇴/.test(l.what)));
  assert.equal((await sendReport(boss2, id)).status, 409);
});

test('결제 결과: 승인됐는데 주문 정보가 다르면 바로 취소, 같은 결과가 동시에 두 번 와도 승인은 한 번·둘 다 성공 화면', async () => {
  const a = await newPendingOrder('pay1@example.com');
  await withNicepay(() => ({ resultCode: '0000', orderId: 'NL-OTHER', amount: 121000 }), async calls => {
    const r = await payReturn({ authResultCode: '0000', orderId: a.id, amount: '121000', tid: 'TID-A' });
    assert.match(r.headers.get('location')!, /\/pay-fail\?order=/);
    assert.deepEqual(calls, ['approve', 'cancel']); // 돈만 빠진 채로 두지 않음
    assert.equal((await db.get('orders', a.id))!.status, 'pending');
    assert.ok(outbox.some(m => /주문 정보 불일치/.test(m.subject) && /자동 취소 성공/.test(m.text)));
  });
  const b = await newPendingOrder('pay2@example.com');
  await withNicepay(body => ({ resultCode: '0000', orderId: b.id, amount: body.amount }), async calls => {
    const f = { authResultCode: '0000', orderId: b.id, amount: '121000', tid: 'TID-B' };
    const [r1, r2] = await Promise.all([payReturn(f), payReturn(f)]);
    assert.match(r1.headers.get('location')!, /\/pay-done\?order=/);
    assert.match(r2.headers.get('location')!, /\/pay-done\?order=/);
    assert.deepEqual(calls, ['approve']);
    assert.equal((await db.get('orders', b.id))!.status, 'paid');
  });
});

test('결제 결과: 승인 뒤 결제완료 저장이 실패하면 결제를 취소하고 운영자에게 알림', async () => {
  const c = await newPendingOrder('pay3@example.com');
  const put = db.put;
  (db as { put: unknown }).put = async (col: string, id: string, doc: { status?: string }) => {
    if (col === 'orders' && doc.status === 'paid') throw new Error('DB 연결 끊김');
    return put.call(db, col as never, id, doc as never);
  };
  try {
    await withNicepay(body => ({ resultCode: '0000', orderId: c.id, amount: body.amount }), async calls => {
      const r = await payReturn({ authResultCode: '0000', orderId: c.id, amount: '121000', tid: 'TID-C' });
      assert.match(r.headers.get('location')!, /\/pay-fail\?order=/);
      assert.deepEqual(calls, ['approve', 'cancel']);
      assert.ok(outbox.some(m => /결제완료 저장 실패/.test(m.subject) && /DB 연결 끊김/.test(m.text) && /자동 취소 성공/.test(m.text)));
    });
  } finally {
    (db as { put: unknown }).put = put;
  }
  assert.equal((await db.get('orders', c.id))!.status, 'pending');
});

test('로그인 잠금은 틀린 쪽(IP)에만: 남이 일부러 틀려도 본인은 다른 곳에서 들어올 수 있음, 여러 IP 로 나눠 찍으면 이메일당 50번에서 막음', async () => {
  const { config } = await import('../src/config.ts');
  config.trustProxy = true;
  try {
    assert.equal((await freshSignup(browser(), 'lock@example.com')).status, 201);
    const tryLogin = (ip: string, password: string) =>
      app.request('/api/auth/login', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ email: 'lock@example.com', password }) });
    for (let i = 0; i < 5; i++) assert.equal((await tryLogin('203.0.113.9', 'wrong')).status, 401);
    assert.equal((await tryLogin('203.0.113.9', 'abc12345!')).status, 429); // 틀린 IP 는 잠김
    assert.equal((await tryLogin('198.51.100.7', 'abc12345!')).status, 200); // 본인은 다른 곳에서 들어옴
    for (let i = 0; i < 45; i++) await tryLogin(`192.0.2.${i}`, 'wrong');
    assert.equal((await tryLogin('198.51.100.8', 'abc12345!')).status, 429); // 이메일당 합계 50번
  } finally {
    config.trustProxy = false;
  }
});

test('자료 내기 전 환불: 받아 둔 업로드 양식으로 다시 올린 파일도 다음 날 지나면 지우고 신청 때 적은 서비스 정보도 파기', async () => {
  const { cu, id } = await newPendingOrder('late-upload@example.com');
  await cu('POST', `/api/orders/${id}/mock-pay`);
  const up = (await cu('POST', `/api/orders/${id}/upload`, { name: 'a.zip', size: 4 })).json;
  const boss2 = await bossLogin();
  assert.equal((await boss2('POST', `/api/admin/orders/${id}/refund`, { reason: '고객 요청 (자료 제출 전)' })).status, 200);
  const fd = new FormData(); // 환불 뒤에 예전 양식으로 올림 (양식은 1시간 유효)
  for (const [k, v] of Object.entries(up.fields as Record<string, string>)) fd.append(k, v);
  fd.append('file', new Blob(['PK']), 'a.zip');
  assert.equal((await cu('POST', up.url, fd)).status, 204);
  assert.ok(await files.size(up.fields.key));
  await runPurge(); // 환불한 날에는 그대로
  assert.ok(await files.size(up.fields.key));
  await runPurge(Date.now() + 2 * 86400_000);
  assert.equal(await files.size(up.fields.key), null);
  const o = (await db.get('orders', id))!;
  assert.ok(o.purged);
  assert.match(o.log.at(-1)!.what, /자료 제출 전 환불/);
});

test('만료된 로그인·인증번호는 하루 한 번 지움', async () => {
  const { cleanExpired } = await import('../src/auth.ts');
  await db.put('sessions', 'old-session', { id: 'old-session', email: 'x@example.com', exp: Date.now() - 1000 });
  await db.put('sessions', 'live-session', { id: 'live-session', email: 'x@example.com', exp: Date.now() + 60_000, seen: Date.now() });
  await db.put('codes', 'old@example.com', { email: 'old@example.com', hash: '', exp: Date.now() - 1000, tries: 0 });
  assert.ok((await cleanExpired()) >= 2);
  assert.equal(await db.get('sessions', 'old-session'), null);
  assert.ok(await db.get('sessions', 'live-session'));
  assert.equal(await db.get('codes', 'old@example.com'), null);
});

test('로그인은 오래 남지 않음: 브라우저를 닫으면 사라지는 쿠키, 2시간 안 쓰면·12시간 지나면·예전 14일 로그인은 끊김', async () => {
  const { sha256, SESSION_IDLE_MS } = await import('../src/auth.ts');
  const carol = browser();
  const r = await signup(carol, 'carol@example.com');
  assert.equal(r.status, 201);
  assert.doesNotMatch(r.setCookie!, /Max-Age|Expires/i); // 기한 없는 쿠키
  const sid = sha256(r.setCookie!.match(/nv_sid=([^;]*)/)![1]);
  assert.ok((await carol('GET', '/api/auth/me')).json.user);
  // 2시간 동안 안 씀 → 끊김
  const s = (await db.get('sessions', sid))!;
  await db.put('sessions', sid, { ...s, seen: Date.now() - SESSION_IDLE_MS - 1000 });
  assert.equal((await carol('GET', '/api/auth/me')).json.user, null);
  assert.equal(await db.get('sessions', sid), null);
  // 로그인한 지 12시간 지남 → 끊김 (그 사이 계속 썼어도)
  await carol('POST', '/api/auth/login', { email: 'carol@example.com', password: 'abc12345!' });
  const [s2] = await db.where('sessions', 'email', 'carol@example.com');
  await db.put('sessions', s2.id, { ...s2, exp: Date.now() - 1 });
  assert.equal((await carol('GET', '/api/auth/me')).json.user, null);
  // 예전 방식(seen 없는 14일 로그인)은 배포하면 끊김
  await carol('POST', '/api/auth/login', { email: 'carol@example.com', password: 'abc12345!' });
  const [s3] = await db.where('sessions', 'email', 'carol@example.com');
  const { seen: _, ...old } = s3;
  await db.put('sessions', s3.id, { ...old, exp: Date.now() + 14 * 86400_000 });
  assert.equal((await carol('GET', '/api/auth/me')).json.user, null);
});

test('같은 주문을 동시에 고치면 하나씩: 환불을 두 번 눌러도 한 번만', async () => {
  const { cu, id } = await newPendingOrder('twice@example.com');
  await cu('POST', `/api/orders/${id}/mock-pay`);
  const boss2 = await bossLogin();
  const rf = () => boss2('POST', `/api/admin/orders/${id}/refund`, { reason: '고객 요청 (자료 제출 전)' });
  const statuses = (await Promise.all([rf(), rf()])).map(r => r.status).sort();
  assert.deepEqual(statuses, [200, 409]);
  assert.equal((await db.get('orders', id))!.log.filter(l => /전액 환불/.test(l.what)).length, 1);
});

/* ───── 두 번째 점검(2026.12.08)에서 고친 것 ───── */

test('문서 id: Firestore 가 거절하는 id(빈 값·__이름__·/ 포함)는 "없음"으로 → 500·오류 메일 대신 404, 상태 확인은 쓸 수 있는 id 로', async () => {
  const { validId } = await import('../src/db.ts');
  for (const bad of ['', '__x__', '__health__', 'a/b', '.', '..']) {
    assert.equal(validId(bad), false, bad);
    assert.equal(await db.get('users', bad), null);
  }
  await assert.rejects(db.put('users', '', {} as never));
  const { cu } = await newPendingOrder('ids@example.com');
  const before = outbox.length;
  assert.equal((await cu('GET', '/api/orders/__x__')).status, 404);
  assert.equal((await (await bossLogin())('GET', '/api/admin/orders/__x__')).status, 404);
  assert.equal((await payReturn({ authResultCode: '0000', orderId: '__x__', amount: '121000', tid: 'T' })).headers.get('location')?.includes('/pay-fail?'), true);
  assert.equal(outbox.slice(before).filter(m => /오류/.test(m.subject)).length, 0);
  // 상태 확인이 실제로 DB 에 닿는 id 를 읽는지 (예약어 id 면 Firestore 에서 늘 오류였음)
  const get = db.get, seen: string[] = [];
  (db as { get: unknown }).get = (col: never, id: string) => (seen.push(id), get.call(db, col, id));
  try {
    assert.equal((await anon('GET', '/api/health')).status, 200);
  } finally {
    (db as { get: unknown }).get = get;
  }
  assert.ok(seen.length && seen.every(validId));
});

test('탈퇴한 고객의 신청도 관리자 화면에서 열림 (email 이 비어 있어도)', async () => {
  const { cu, id } = await newPendingOrder('gone@example.com');
  await cu('POST', `/api/orders/${id}/mock-pay`);
  const boss2 = await bossLogin();
  assert.equal((await boss2('POST', `/api/admin/orders/${id}/refund`, { reason: '고객 요청 (자료 제출 전)' })).status, 200);
  assert.equal((await cu('POST', '/api/auth/withdraw', { password: 'abc12345!', agree: true })).status, 200);
  const r = await boss2('POST', `/api/admin/orders/${id}/note`, { text: '탈퇴 뒤 문의 전화' });
  assert.equal(r.status, 200);
  assert.equal(r.json.order.member, false);
});

test('고객에게는 처리 기록(관리자 메모·관리자 이메일)을 보내지 않음, 관리자에게만', async () => {
  const { cu, id } = await newPendingOrder('memo@example.com');
  await cu('POST', `/api/orders/${id}/mock-pay`);
  const boss2 = await bossLogin();
  await boss2('POST', `/api/admin/orders/${id}/note`, { text: '통화 중 언성 높임' });
  const mineOne = (await cu('GET', `/api/orders/${id}`)).json.order;
  assert.equal(mineOne.log, undefined);
  assert.doesNotMatch(JSON.stringify((await cu('GET', '/api/orders')).json), /언성|boss@novalink/);
  assert.match((await boss2('GET', `/api/admin/orders/${id}`)).json.order.log.at(-1).what, /언성/);
});

test('신청은 회원당 1시간에 10번까지 (무통장입금은 신청마다 메일 2통)', async () => {
  const cu = browser();
  await freshSignup(cu, 'many@example.com');
  let n = 0;
  const make = () => cu('POST', '/api/orders', { name: '앱' + ++n, agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'], method: '계좌이체', depositor: '김많음' });
  for (let i = 0; i < 10; i++) assert.equal((await make()).status, 201);
  const mails = outbox.length;
  assert.equal((await make()).status, 429);
  assert.equal(outbox.length, mails);
});

test('비밀번호 찾기 인증번호는 이메일당 하루 10번까지', async () => {
  const c = browser();
  const send = () => c('POST', '/api/auth/reset/send', { email: 'daycap@example.com' });
  for (let i = 0; i < 10; i++) {
    clearHits('reset:daycap@example.com'); // 10분에 3번 제한은 비우고 하루 제한만 봄
    clearHits('resetip:unknown');
    assert.equal((await send()).status, 200);
  }
  clearHits('reset:daycap@example.com');
  clearHits('resetip:unknown');
  const r = await send();
  assert.equal(r.status, 429);
  assert.match(r.json.error, /오늘은/);
});

test('결제창만 열고 끝내지 않은 신청은 하루 지나면 지움', async () => {
  const { id } = await newPendingOrder('abandon@example.com');
  await runPurge();
  assert.ok(await db.get('orders', id)); // 바로는 안 지움 (결제 결과가 올 수 있음)
  await runPurge(Date.now() + 2 * 86400_000);
  assert.equal(await db.get('orders', id), null);
});

test('카드 환불: 지난번에 결제사 취소만 되고 기록이 안 남았으면, 다시 누를 때 거래 조회로 확인해 기록', async () => {
  const { cu, id } = await newPendingOrder('recancel@example.com');
  await cu('POST', `/api/orders/${id}/mock-pay`);
  const boss2 = await bossLogin();
  const rf = () => boss2('POST', `/api/admin/orders/${id}/refund`, { reason: '고객 요청 (자료 제출 전)' });
  const already = { resultCode: '2015', resultMsg: '기취소 거래' };
  // 결제사에서도 아직 결제 상태면 실패로 두고 기록하지 않음
  await withNicepay(() => ({}), async calls => {
    assert.equal((await rf()).status, 502);
    assert.deepEqual(calls, ['cancel', 'status']);
    assert.equal((await db.get('orders', id))!.refund, undefined);
  }, { cancel: already, status: 'paid' });
  // 결제사에는 이미 취소돼 있으면 환불 기록만 남김
  await withNicepay(() => ({}), async () => {
    assert.equal((await rf()).status, 200);
    const o = (await db.get('orders', id))!;
    assert.ok(o.refund);
    assert.match(o.log.at(-2)!.what, /이미 취소돼 있어 기록만/); // 마지막은 고객 알림
  }, { cancel: already, status: 'cancelled' });
});

test('같은 이메일로 거의 동시에 가입해도 하나만 (뒤의 것이 앞 계정을 덮어쓰지 않음)', async () => {
  clearHits('signup:unknown');
  const a = browser(), b = browser();
  const [ra, rb] = await Promise.all([
    signup(a, 'twin@example.com', { name: '첫째' }),
    signup(b, 'twin@example.com', { name: '둘째' }),
  ]);
  assert.deepEqual([ra.status, rb.status].sort(), [201, 409]);
  const winner = ra.status === 201 ? '첫째' : '둘째';
  assert.equal((await db.get('users', 'twin@example.com'))!.name, winner);
});

test('탈퇴하면 결제창만 연 신청은 지움 → 그 뒤에 결제가 끝나도 승인하지 않음(돈이 안 빠짐)', async () => {
  const { cu, id } = await newPendingOrder('leave-mid-pay@example.com');
  assert.equal((await cu('POST', '/api/auth/withdraw', { password: 'abc12345!', agree: true })).status, 200);
  assert.equal(await db.get('orders', id), null);
  await withNicepay(() => ({ resultCode: '0000', orderId: id, amount: 121000 }), async calls => {
    const r = await payReturn({ authResultCode: '0000', orderId: id, amount: '121000', tid: 'TID-LEAVE' });
    assert.match(r.headers.get('location')!, /\/pay-fail\?order=/);
    assert.deepEqual(calls, []);
  });
});

test('한 시간마다는 입금 대기·결제창 신청만 읽어 기한 취소, 자료 파기는 하루 한 번 전체에서', async () => {
  // 자료 내기 전에 환불한 지 며칠 된 신청 (파기 대상)
  const { cu, id } = await newPendingOrder('hourly@example.com');
  await cu('POST', `/api/orders/${id}/mock-pay`);
  const o = (await db.get('orders', id))!;
  o.refund = { at: addDays(today(), -3), reason: '고객 요청 (자료 제출 전)' };
  await db.put('orders', id, o);
  // 기한이 지난 무통장입금 신청 (취소 대상)
  const bank = (await cu('POST', '/api/orders', { name: '앱', agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'], method: '계좌이체', depositor: '김시간' })).json.id;
  const later = Date.now() + 6 * 86400_000;
  await runPurge(later, false);
  assert.ok((await db.get('orders', bank))!.cancel); // 기한 취소는 한 시간마다
  assert.equal((await db.get('orders', id))!.purged, undefined); // 파기는 안 함
  await runPurge(later, true);
  assert.ok((await db.get('orders', id))!.purged);
});

test('API 응답의 CSP 는 "아무것도 불러오지 않음" (화면 CSP 는 Apache 한 곳에서)', async () => {
  const r = await anon('GET', '/api/auth/me');
  const csp = r.res.headers.get('content-security-policy')!;
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
});

test('인증번호를 한꺼번에 몰아 보내도 5번까지만 비교 (맞는 번호도 그 뒤엔 안 됨)', async () => {
  const c = browser();
  await freshSignup(c, 'burst@example.com');
  clearHits('reset:burst@example.com');
  const before = outbox.length;
  await c('POST', '/api/auth/reset/send', { email: 'burst@example.com' });
  const code = outbox.slice(before).find(m => m.to === 'burst@example.com')!.text.match(/\d{6}/)![0];
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
  const all = await Promise.all(Array.from({ length: 50 }, () => c('POST', '/api/auth/reset/verify', { email: 'burst@example.com', code: wrong })));
  assert.ok(all.every(r => r.status === 400));
  assert.equal((await db.get('codes', 'burst@example.com'))!.tries, 5);
  assert.equal((await c('POST', '/api/auth/reset/verify', { email: 'burst@example.com', code })).status, 400); // 맞는 번호도 막힘
});

test('본문이 JSON 객체가 아니면(null·배열·숫자) 500·오류 메일 없이 400', async () => {
  const before = outbox.length;
  for (const raw of ['null', '[]', '123', '"x"']) {
    for (const url of ['/api/auth/login', '/api/auth/signup', '/api/auth/find-email', '/api/auth/reset/send', '/api/auth/reset/verify', '/api/auth/reset/confirm']) {
      const r = await app.request(url, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: raw });
      assert.ok(r.status === 400 || r.status === 401 || r.status === 429, `${url} ${raw} → ${r.status}`);
    }
  }
  assert.equal(outbox.slice(before).filter(m => /오류/.test(m.subject)).length, 0);
});

/* ───── 출시 전 운영 점검(2026.12.09) ───── */

test('백업: 회원·신청을 날짜 파일로 올리고, 지워진 데이터를 그대로 되살림 (세션·인증번호는 빼요)', async () => {
  const { runBackup, readBackup, restore, backupKey } = await import('../src/backup.ts');
  const { cu, id } = await newPendingOrder('backup@example.com');
  await cu('POST', `/api/orders/${id}/mock-pay`);
  const r = await runBackup();
  assert.equal(r.key, backupKey(today()));
  assert.match(r.key, /^backups\/\d{4}-\d{2}-\d{2}\.json\.gz$/);
  const b = readBackup((await files.get(r.key))!);
  assert.ok(b.users.some(u => u.email === 'backup@example.com'));
  assert.ok(b.orders.some(o => o.id === id));
  assert.equal('sessions' in b || 'codes' in b, false);
  // 사고로 지워졌다고 치고 되살리기: 확인만(apply=false)이면 넣지 않음
  const before = (await db.get('orders', id))!;
  await db.del('orders', id);
  await db.del('users', 'backup@example.com');
  await restore(b, false);
  assert.equal(await db.get('orders', id), null);
  await restore(b, true);
  assert.deepEqual(await db.get('orders', id), before);
  assert.equal((await db.get('users', 'backup@example.com'))!.email, 'backup@example.com');
  assert.throws(() => readBackup(new Uint8Array([1, 2, 3])));
});

test('로그인 쿠키가 우리 토큰 모양이 아니면 DB 를 읽지 않음 (무료 읽기 한도 보호)', async () => {
  const get = db.get, seen: string[] = [];
  (db as { get: unknown }).get = (col: never, id: string) => (seen.push(col), get.call(db, col, id));
  try {
    const r = await app.request('/api/auth/me', { headers: { Cookie: 'nv_sid=junk' } });
    assert.equal(((await r.json()) as { user: unknown }).user, null);
  } finally {
    (db as { get: unknown }).get = get;
  }
  assert.equal(seen.includes('sessions'), false);
  assert.equal((await alice('GET', '/api/auth/me')).status, 200); // 진짜 쿠키는 그대로 동작
});

test('IP 하나가 5분에 정한 수보다 많이 요청하면 429 (DB 를 읽기 전에 막음)', async () => {
  const { config } = await import('../src/config.ts');
  const { clearHitsStartingWith } = await import('../src/auth.ts');
  config.apiPerIp = 3;
  try {
    clearHitsStartingWith('api:');
    for (let i = 0; i < 3; i++) assert.equal((await app.request('/api/auth/me')).status, 200);
    assert.equal((await app.request('/api/auth/me')).status, 429);
  } finally {
    config.apiPerIp = 0;
    clearHitsStartingWith('api:');
  }
});

test.after(() => rmSync(dir, { recursive: true, force: true }));

test('이메일 찾기: 이름+휴대폰이 맞으면 가린 이메일만, 틀리면 빈 목록, 많이 찍으면 429', async () => {
  const c = browser();
  const ok = await c('POST', '/api/auth/find-email', { name: '이도현', phone: '010-1234-5678' });
  assert.equal(ok.status, 200);
  assert.ok(ok.json.emails.includes('b***@example.com'), JSON.stringify(ok.json)); // 3자 이하는 앞 1자만
  assert.ok(!JSON.stringify(ok.json).includes('bob@example.com')); // 전체 주소는 보내지 않음
  const no = await c('POST', '/api/auth/find-email', { name: '김철수', phone: '010-1234-5678' });
  assert.deepEqual(no.json.emails, []);
  assert.equal((await c('POST', '/api/auth/find-email', { name: '이도현', phone: '12' })).json.field, 'phone');
  let last = 0;
  for (let i = 0; i < 12; i++) last = (await c('POST', '/api/auth/find-email', { name: '박영희', phone: '010-9999-0000' })).status;
  assert.equal(last, 429);
});

test('1:1 이메일 문의: 로그인한 회원만, 운영 메일로 가고 답장은 회원에게, 칸 검사·횟수 제한', async () => {
  const anon = browser();
  assert.equal((await anon('POST', '/api/auth/inquiry', { subject: '문의', message: '환불 문의드립니다' })).status, 401);
  const c = browser();
  assert.equal((await signup(c, 'inq@example.com')).status, 201);
  assert.equal((await c('POST', '/api/auth/inquiry', { subject: '', message: '내용입니다' })).json.field, 'subject');
  assert.equal((await c('POST', '/api/auth/inquiry', { subject: '제목', message: '짧음' })).json.field, 'message');
  const r = await c('POST', '/api/auth/inquiry', { subject: '환불 일정', message: '자료 보내기 전에 환불하면 언제 들어오나요?' });
  assert.equal(r.status, 200);
  const m = outbox.at(-1)!;
  assert.equal(m.to, 'connect@novalink.co.kr');
  assert.equal(m.replyTo, 'inq@example.com');
  assert.match(m.subject, /환불 일정/);
  assert.match(m.text, /언제 들어오나요/);
  let last = 0;
  for (let i = 0; i < 6; i++) last = (await c('POST', '/api/auth/inquiry', { subject: '반복', message: '여러 번 보내 봅니다' })).status;
  assert.equal(last, 429);
});

test('환불 요청: 자료 내기 전 본인만, 계좌이체는 계좌 필수, 한 번만, 요청 뒤 자료 제출 막힘, 관리자 신청 불가', async () => {
  const boss = await bossLogin();
  assert.equal((await boss('POST', '/api/orders', { name: '앱', agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'] })).status, 403);
  // 카드: 계좌 없이 요청
  const { cu, id } = await newPendingOrder('rreq@example.com');
  assert.equal((await cu('POST', `/api/orders/${id}/refund-request`, {})).status, 404); // 결제 전
  await cu('POST', `/api/orders/${id}/mock-pay`);
  assert.equal((await browser()('POST', `/api/orders/${id}/refund-request`, {})).status, 401);
  const r = await cu('POST', `/api/orders/${id}/refund-request`, { reason: '일정이 바뀌었어요' });
  assert.equal(r.status, 200);
  assert.equal(r.json.order.refundReq.account, undefined);
  assert.match(outbox.at(-1)!.subject, /환불 요청/);
  assert.equal((await cu('POST', `/api/orders/${id}/refund-request`, {})).status, 409);
  assert.equal((await cu('POST', `/api/orders/${id}/submit`, { agree: true })).status, 409);
  // 고객이 마음을 바꾸면 관리자가 요청을 거둠 → 다시 요청 가능, 고객은 직접 못 거둠
  assert.equal((await cu('POST', `/api/admin/orders/${id}/refund-request/withdraw`)).status, 403);
  const w = await boss('POST', `/api/admin/orders/${id}/refund-request/withdraw`);
  assert.equal(w.status, 200);
  assert.equal(w.json.order.refundReq, undefined);
  assert.match(w.json.order.log.at(-1).what, /환불 요청 철회/);
  assert.equal((await boss('POST', `/api/admin/orders/${id}/refund-request/withdraw`)).status, 409);
  assert.equal((await cu('POST', `/api/orders/${id}/refund-request`, {})).status, 200);
  // 계좌이체: 입금 확인 뒤, 계좌 칸 검사
  const bank = (await cu('POST', '/api/orders', { name: '앱2', agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'], method: '계좌이체', depositor: '김환불' })).json.id;
  assert.equal((await cu('POST', `/api/orders/${bank}/refund-request`, {})).status, 409); // 입금 전엔 신청 취소로
  assert.equal((await boss('POST', `/api/admin/orders/${bank}/deposit`, { confirm: true })).status, 200);
  assert.equal((await cu('POST', `/api/orders/${bank}/refund-request`, { bank: '국민', number: '1234567890', holder: '이도현' })).json.field, 'bank'); // 목록에 없는 이름
  assert.equal((await cu('POST', `/api/orders/${bank}/refund-request`, { bank: 'KB국민은행', number: '12-34', holder: '이도현' })).json.field, 'number');
  const other = await cu('POST', `/api/orders/${bank}/refund-request`, { bank: 'KB국민은행', number: '123456-01-123456', holder: '김남' });
  assert.equal(other.json.field, 'holder'); // 본인 명의만
  assert.match(other.json.error, /이도현/);
  const ok = await cu('POST', `/api/orders/${bank}/refund-request`, { bank: 'KB국민은행', number: '123456-01 123456', holder: '이 도현' });
  // 고객 응답·운영자 메일·처리 기록·관리자 목록에는 가린 계좌만, DB 에는 암호문, 전체는 관리자 상세에서만
  const full = 'KB국민은행 12345601123456 이 도현', masked = 'KB국민은행 123********456 이 도현';
  assert.equal(ok.json.order.refundReq.account, masked);
  assert.ok(outbox.at(-1)!.text.includes(masked));
  assert.ok(!JSON.stringify(outbox).includes('12345601123456'));
  const saved = (await db.get('orders', bank))!;
  assert.match(saved.refundReq!.account!, /^enc1:/);
  assert.ok(!JSON.stringify(saved).includes('12345601123456'));
  assert.ok(saved.log.some(l => l.what.includes(masked)));
  assert.ok(!JSON.stringify((await cu('GET', '/api/orders')).json).includes('12345601123456'));
  assert.ok(!JSON.stringify((await boss('GET', '/api/admin/orders')).json).includes('12345601123456'));
  const one = (await boss('GET', `/api/admin/orders/${bank}`)).json.order;
  assert.equal(one.refundReq.account, full);
  // 관리자가 환불하면 끝
  assert.equal((await boss('POST', `/api/admin/orders/${bank}/refund`, { reason: '고객 요청 (자료 제출 전)', account: one.refundReq.account })).status, 200);
  const after = (await db.get('orders', bank))!;
  assert.equal(open(after.refund!.account!, bank), full);
  assert.ok(!JSON.stringify(after).includes('12345601123456'));
});

test('환불 계좌 예금주: 띄어쓰기·대소문자·회사 표기는 무시, 사업자 증빙 신청은 상호도 받음', async () => {
  const { holderOk, refundHolders, holderErr } = await import('../../shared/data.ts');
  assert.ok(holderOk('JOHN SMITH', refundHolders('John Smith')));
  assert.ok(holderOk('이 도현', refundHolders('이도현')));
  assert.equal(holderOk('김남', refundHolders('이도현')), false);
  const biz = refundHolders('이도현', '노바링크');
  assert.ok(holderOk('(주)노바링크', biz));
  assert.ok(holderOk('㈜ 노바링크', biz));
  assert.ok(holderOk('주식회사 노바링크', biz));
  assert.equal(holderOk('주식회사 다른회사', biz), false);
  assert.match(holderErr(biz), /사업자\(노바링크\)/);
});

test('알림톡 보내기: NHN API 모양(발신 키·템플릿 코드·숫자만 번호·변수), 실패하면 오류 없이 ok=false', async () => {
  const saved = { ...config.kakao }, realFetch = globalThis.fetch;
  Object.assign(config.kakao, { appkey: 'APP', secret: 'SEC', senderKey: 'SND', api: 'https://nhn.test' });
  let req: { url: string; init: RequestInit } | undefined;
  try {
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      req = { url, init };
      return new Response(JSON.stringify({ header: { isSuccessful: true }, message: { sendResults: [{ resultCode: 0 }] } }), { status: 200 });
    }) as typeof fetch;
    const ok = await sendKakao({ template: 'VC_REPORT', to: '010-1234-5678', params: { 이름: '이도현', 프로젝트: '카페', 전달일: '2026.12.10' } });
    assert.deepEqual(ok, { ok: true, msg: '' });
    assert.equal(req!.url, 'https://nhn.test/alimtalk/v2.3/appkeys/APP/messages');
    assert.equal((req!.init.headers as Record<string, string>)['X-Secret-Key'], 'SEC');
    assert.deepEqual(JSON.parse(req!.init.body as string), { senderKey: 'SND', templateCode: 'VC_REPORT', recipientList: [{ recipientNo: '01012345678', templateParameter: { 이름: '이도현', 프로젝트: '카페', 전달일: '2026.12.10' } }] });
    globalThis.fetch = (async () => new Response(JSON.stringify({ header: { isSuccessful: true }, message: { sendResults: [{ resultCode: -3000, resultMessage: '템플릿 승인 전' }] } }), { status: 200 })) as typeof fetch;
    assert.deepEqual(await sendKakao({ template: 'VC_REPORT', to: '010-1234-5678', params: {} }), { ok: false, msg: '템플릿 승인 전' });
    globalThis.fetch = (async () => { throw new Error('down'); }) as typeof fetch;
    assert.deepEqual(await sendKakao({ template: 'VC_REPORT', to: '010-1234-5678', params: {} }), { ok: false, msg: '연결 실패' });
  } finally {
    globalThis.fetch = realFetch;
    Object.assign(config.kakao, saved);
  }
});

test('구글 시트 한 줄: 상태 이름 · 날짜 · 유입 경로', async () => {
  const { sheetRow, sheetStatus, HEADER } = await import('../src/sheet.ts');
  const { parseVisit, describeVisit } = await import('../../shared/visit.ts');
  const v = parseVisit({ utm_source: 'ig', utm_medium: 'paid_social', utm_campaign: 'c1', utm_content: '광고A', landing: 'checkout', bogus: 'x', referrer: 5 });
  assert.deepEqual(Object.keys(v).sort(), ['landing', 'utm_campaign', 'utm_content', 'utm_medium', 'utm_source']);
  assert.equal(describeVisit(v, 'vibe.novalink.co.kr'), '캠페인 링크 (ig · paid_social / c1)');
  assert.equal(describeVisit({ referrer: 'https://www.novalink.co.kr/service/mvp' }, 'vibe.novalink.co.kr'), '노바링크 공홈');
  assert.equal(describeVisit({ referrer: 'https://vibe.novalink.co.kr/' }, 'vibe.novalink.co.kr', 'Mozilla KAKAOTALK'), '카카오톡 (게시물·프로필·공유 링크)');
  const base = { id: 'NL-1', name: '앱', amount: 121000, method: '계좌이체', createdAt: '2026.12.11 10:05', applicant: { name: '홍길동', email: 'a@b.kr', phone: '010-1111-2222' }, visit: { ...v, via: '캠페인 링크' } } as never as import('../src/types.ts').OrderDoc;
  assert.equal(sheetStatus({ ...base, status: 'wait' }), '입금 대기');
  assert.equal(sheetStatus({ ...base, status: 'wait', cancel: { at: '2026.12.16', why: '입금 기한이 지나 자동 취소' } }), '기한 만료 취소');
  assert.equal(sheetStatus({ ...base, status: 'wait', cancel: { at: '2026.12.12', why: '고객이 입금 전 취소' } }), '신청 취소');
  assert.equal(sheetStatus({ ...base, status: 'paid', refund: { at: '2026.12.13', reason: 'x' } }), '환불');
  const row = sheetRow({ ...base, status: 'paid', paidAt: '2026.12.11 11:00', refund: { at: '2026.12.13', reason: 'x' } });
  assert.equal(row.length, HEADER.length);
  const { serial } = await import('../src/sheet.ts');
  assert.equal(serial('2026.12.11 10:05'), Date.UTC(2026, 11, 11, 10, 5) / 86400000 + 25569);
  assert.equal(serial(''), '');
  assert.deepEqual(row.slice(0, 11), [serial('2026.12.11 10:05'), serial('2026.12.11 11:00'), 'NL-1', '앱', '홍길동', 'a@b.kr', '010-1111-2222', 121000, '계좌이체', '환불', serial('2026.12.13')]);
  assert.deepEqual(row.slice(11), ['캠페인 링크', '광고A', '진단 신청', 'ig', 'paid_social', 'c1', '']);
});

test('주문 저장 때 시트 훅이 불리고, 신청에 유입 경로가 저장됨', async () => {
  const { hooks } = await import('../src/db.ts');
  const seen: string[] = [];
  hooks.orderSaved = o => seen.push(o.status);
  try {
    const a = browser();
    await signup(a, 'sheet@example.com');
    const r = await a('POST', '/api/orders', { name: '앱', agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'], method: '계좌이체', depositor: '앨리스', visit: { utm_source: 'ig', landing: 'home' } });
    assert.equal(r.status, 201);
    const o = (await db.get('orders', r.json.id))!;
    assert.equal(o.visit?.utm_source, 'ig');
    assert.equal(o.visit?.via, '캠페인 링크 (ig)');
    assert.ok(seen.includes('wait'));
  } finally { delete hooks.orderSaved; }
});

test('무통장입금 확인 → 메타 잠재고객 1건: 확인할 때만, 개인정보 없이, 실패해도 입금 확인은 그대로', async () => {
  const a = browser(), ad = browser(), realFetch = globalThis.fetch;
  await signup(a, 'meta@example.com');
  await ad('POST', '/api/auth/login', { email: 'boss@novalink.kr', password: 'abc12345!' });
  const sent: { url: string; init: RequestInit }[] = [];
  let status = 200;
  config.meta.token = 'TOK';
  globalThis.fetch = (async (url: string, init: RequestInit) => { sent.push({ url, init }); return new Response('{}', { status }); }) as typeof fetch;
  let n = 0; // 같은 신청을 연달아 보내면 거절되므로 이름을 다르게
  const apply = async (visit = {}) => (await a('POST', '/api/orders', { name: '앱' + ++n, agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'], method: '계좌이체', depositor: '메타', visit }, { 'User-Agent': 'UA-1' })).json;
  try {
    const r = await apply({ fbclid: 'IwAR0abcdefghij' });
    assert.equal(sent.length, 0); // 신청만으로는 세지 않음
    assert.equal(r.order.ad, undefined); // 고객 응답에 없음
    const saved = (await db.get('orders', r.id))!;
    assert.equal(saved.ad!.ua, 'UA-1');
    assert.match(saved.ad!.fbc!, /^fb\.1\.\d+\.IwAR0abcdefghij$/);
    const ok = await ad('POST', `/api/admin/orders/${r.id}/deposit`, { confirm: true });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.order.ad, undefined);
    assert.equal(sent.length, 1);
    const text = sent[0].init.body as string, ev = JSON.parse(text).data[0];
    assert.equal(ev.event_name, 'Lead');
    assert.deepEqual(ev.custom_data, { content_name: 'payment', site: 'vibe', page: 'deposit' });
    assert.equal(ev.user_data.client_user_agent, 'UA-1');
    for (const x of ['meta@example.com', '1234-5678', '이도현', r.id]) assert.ok(!text.includes(x), x);
    assert.ok(!sent[0].url.includes('TOK')); // 토큰은 주소가 아니라 헤더로
    assert.equal((await db.get('orders', r.id))!.ad, undefined); // 보낸 뒤 지움
    assert.equal((await ad('POST', `/api/admin/orders/${r.id}/deposit`, { confirm: true })).status, 409);
    assert.equal(sent.length, 1); // 두 번 눌러도 1건
    status = 500;
    const r2 = await apply();
    assert.equal((await ad('POST', `/api/admin/orders/${r2.id}/deposit`, { confirm: true })).status, 200);
    assert.equal((await db.get('orders', r2.id))!.status, 'paid');
    // 입금이 없으면 30일 뒤 단서만 지움
    const r3 = await apply();
    await runPurge(Date.now() + 29 * 86400_000);
    assert.ok((await db.get('orders', r3.id))!.ad);
    await runPurge(Date.now() + 31 * 86400_000);
    assert.equal((await db.get('orders', r3.id))!.ad, undefined);
  } finally {
    globalThis.fetch = realFetch;
    config.meta.token = '';
  }
});

test('메타 이중 전송: 구간·버튼·가입·카드 결제를 화면과 같은 번호로, 모르는 이벤트는 버림', async () => {
  const a = browser(), realFetch = globalThis.fetch;
  const sent: any[] = [];
  config.meta.token = 'TOK';
  globalThis.fetch = (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(init.body as string).data[0]); return new Response('{}'); }) as typeof fetch;
  const H = { 'User-Agent': 'iPhone', Cookie: '_fbp=fb.1.1797987000000.123; _fbc=<script>' };
  const sig = (b: object, h = {}) => anon('POST', '/api/signal', b, { ...H, ...h });
  try {
    assert.equal((await sig({ e: 'ViewContent', id: 'abcd-1234', name: 'view2', page: 'home' })).status, 204);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].event_id, 'abcd-1234');
    assert.deepEqual(sent[0].custom_data, { content_name: 'view2', site: 'vibe', page: 'home' });
    assert.equal(sent[0].user_data.fbp, 'fb.1.1797987000000.123');
    assert.equal(sent[0].user_data.fbc, undefined); // 이상한 쿠키는 버림
    await sig({ e: 'PageView', id: 'abcd-1235', name: '', page: 'home' });
    await sig({ e: 'FormNavigated', id: 'abcd-1236', name: 'form1', page: 'home' });
    assert.equal(sent.length, 3);
    // 가입·결제를 꾸며 보내거나, 모르는 값·수집기·다른 사이트면 보내지 않음
    for (const b of [{ e: 'Lead', name: 'payment' }, { e: 'CompleteRegistration', name: 'signup' }, { e: 'constructor', name: '' }, { e: 'ViewContent', name: 'view9' }, { e: 'PageView', name: '', page: 'a?order=1' }])
      await sig({ id: 'abcd-9999', page: 'home', ...b });
    await sig({ e: 'PageView', id: 'abcd-9999', name: '', page: 'home' }, { 'User-Agent': 'Googlebot' });
    assert.equal((await sig({ e: 'PageView', id: 'abcd-9999', name: '', page: 'home' }, { Origin: 'https://evil.test' })).status, 403);
    assert.equal(sent.length, 3);

    const s = await a('POST', '/api/auth/signup', { name: '이도현', email: 'dual@example.com', phone: '01012345678', password: 'abc12345!', agree }, { 'User-Agent': 'iPhone' });
    assert.equal(sent.at(-1).event_name, 'CompleteRegistration');
    assert.equal(sent.at(-1).event_id, s.json.eventId);
    const o = await a('POST', '/api/orders', { name: '앱', agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'], method: '카드' }, { 'User-Agent': 'iPhone' });
    assert.equal(sent.length, 4); // 결제창만 연 것은 세지 않음
    await a('POST', `/api/orders/${o.json.id}/mock-pay`);
    const mine = (await a('GET', '/api/orders')).json.orders[0];
    assert.equal(sent.length, 5);
    assert.equal(sent[4].event_name, 'Lead');
    assert.equal(sent[4].event_id, mine.leadId); // 완료 화면의 픽셀과 같은 번호 → 한 건
    assert.equal(sent[4].custom_data.page, 'pay-done');
    assert.equal(sent[4].user_data.client_user_agent, 'iPhone'); // 신청할 때 브라우저
    assert.equal(mine.ad, undefined);
  } finally {
    globalThis.fetch = realFetch;
    config.meta.token = '';
  }
});

test('점검용 계정: DB 에는 암호문, 고객·관리자 목록에는 냈는지만, 관리자 상세에서만 내용', async () => {
  const { cu, id } = await newPendingOrder('acct@example.com');
  await cu('POST', `/api/orders/${id}/mock-pay`);
  const r = await cu('POST', `/api/orders/${id}/submit`, { agree: true, repo: 'github.com/a/b', db: 'no', accounts: '계정1: t@a.app / qwer-7788' });
  assert.equal(r.status, 200);
  assert.equal(r.json.order.info.accounts, '제출함');
  assert.match((await db.get('orders', id))!.info!.accounts!, /^enc1:/);
  const boss = await bossLogin();
  for (const x of [await cu('GET', '/api/orders'), await cu('GET', `/api/orders/${id}`), await boss('GET', '/api/admin/orders')]) assert.ok(!JSON.stringify(x.json).includes('qwer-7788'));
  assert.ok(!JSON.stringify(outbox).includes('qwer-7788'));
  assert.equal((await boss('GET', `/api/admin/orders/${id}`)).json.order.info.accounts, '계정1: t@a.app / qwer-7788');
});

test('암호화: 다른 주문에 옮기거나 값을 바꾸면 안 풀림, 예전 평문은 한 번에 바꾸고 다시 돌려도 그대로', async () => {
  const s = seal('신한은행 110123456789 홍길동', 'NL-A');
  assert.equal(open(s, 'NL-A'), '신한은행 110123456789 홍길동');
  assert.notEqual(s, seal('신한은행 110123456789 홍길동', 'NL-A')); // 같은 값도 매번 다른 암호문
  assert.throws(() => open(s, 'NL-B'));
  const raw = Buffer.from(s.slice(5), 'base64'); raw[raw.length - 1] ^= 1;
  assert.throws(() => open('enc1:' + raw.toString('base64'), 'NL-A'));
  const { maskAccount } = await import('../../shared/validate.ts');
  assert.equal(maskAccount('신한은행 110-123-456789 홍길동'), '신한은행 110-***-***789 홍길동');
  assert.equal(maskAccount('국민 123-45 김고객'), '국민 ***-** 김고객');

  const { sealOldOrders } = await import('../src/orders.ts');
  await sealOldOrders(); // 앞 테스트들이 평문으로 넣어 둔 것 먼저
  const { id } = await newPendingOrder('oldplain@example.com');
  const acc = '우리은행 1002123456789 이도현', o = (await db.get('orders', id))!;
  o.status = 'done';
  o.refundReq = { at: today(), reason: '고객 요청', account: acc };
  o.refund = { at: today(), reason: '고객 요청', account: acc };
  o.info = { db: 'no', accounts: 'id/pw-9900' };
  o.log.push({ at: today(), by: 'x', what: `고객이 환불 요청 (환불 계좌 ${acc})` }, { at: today(), by: 'x', what: `전액 환불 · 고객 요청 (자료 제출 전) (계좌로 직접 이체: ${acc})` });
  await db.put('orders', id, o);
  assert.equal(await sealOldOrders(), 1);
  const now = (await db.get('orders', id))!;
  assert.doesNotMatch(JSON.stringify(now), /1002123456789|pw-9900/);
  assert.equal(open(now.refund!.account!, id), acc);
  assert.match(now.log.at(-1)!.what, /직접 이체: 우리은행 100\*+789 이도현\)$/);
  assert.equal(await sealOldOrders(), 0);
});

test('같은 무통장입금 신청을 30초 안에 또 보내면 거절 (동시에 와도 하나), 내용이 다르거나 30초가 지나면 받음', async t => {
  const cu = browser();
  await freshSignup(cu, 'double@example.com');
  const send = (name = '두 번') => cu('POST', '/api/orders', { name, agree: true, tools: ['Cursor'], worries: ['잦은 오류·버그'], method: '계좌이체', depositor: '김두번' });
  const mails = outbox.length;
  assert.deepEqual((await Promise.all([send(), send()])).map(r => r.status).sort(), [201, 409]);
  assert.equal(outbox.length - mails, 2); // 고객 안내 1통 + 운영자 알림 1통
  assert.equal((await send('다른 앱')).status, 201);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 31_000 });
  assert.equal((await send()).status, 201);
});

test('관리자 계정은 탈퇴할 수 없음', async () => {
  const boss = await bossLogin();
  assert.equal((await boss('POST', '/api/auth/withdraw', { password: 'abc12345!', agree: true })).status, 403);
  assert.ok(await db.get('users', 'boss@novalink.kr'));
});

test('결제 결과 주소에 깨진 요청이 와도 오류·메일 없이 실패 화면으로', async () => {
  const mails = outbox.length;
  for (const [type, body] of [['multipart/form-data', 'x'], ['multipart/form-data; boundary=a', '--b'], ['application/json', '{'], ['', '']]) {
    const r = await app.request('/api/orders/pay/return', { method: 'POST', body, headers: type ? { 'Content-Type': type } : {} });
    assert.equal(r.status, 303);
    assert.match(r.headers.get('location')!, /\/pay-fail\?order=/);
  }
  assert.equal(outbox.length, mails);
});

test('오류 메일은 하루 30통까지, 결제·환불 오류는 상한과 관계없이 계속, 다음 날 다시 30통', async t => {
  const { alertError, ALERTS_PER_DAY } = await import('../src/mail.ts');
  t.mock.method(console, 'error', () => {});
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 3 * 86400_000 });
  const start = outbox.length;
  for (let i = 0; i < 50; i++) await alertError('시험', new Error('다른 오류 ' + i));
  assert.equal(outbox.length - start, ALERTS_PER_DAY);
  assert.match(outbox.at(-1)!.text, /내일까지 더 보내지 않습니다/);
  await alertError('결제 자동 취소', new Error('취소 실패'), true);
  assert.equal(outbox.length - start, ALERTS_PER_DAY + 1);
  t.mock.timers.setTime(Date.now() + 86400_000);
  await alertError('시험', new Error('다음 날 오류'));
  assert.equal(outbox.length - start, ALERTS_PER_DAY + 2);
});

/* ───── 간편 로그인 (카카오·네이버 응답은 흉내) ───── */
const social = async (t: any, who: Record<string, any>) => {
  (await import('../src/auth.ts')).clearHits('signup:unknown'); // 앞 테스트들이 쓴 가입 횟수(1시간 10번) 비우기
  for (const p of ['kakao', 'naver'] as const) Object.assign(config.social[p], { id: p + '-id', secret: p + '-secret' });
  t.after(() => { for (const p of ['kakao', 'naver'] as const) Object.assign(config.social[p], { id: '', secret: '' }); });
  const calls: { url: string; body: string }[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, o: any = {}) => {
    calls.push({ url: String(url), body: String(o.body ?? '') });
    if (url.endsWith('/token')) return Response.json({ access_token: 'at', refresh_token: 'rt' });
    if (url.endsWith('/unlink')) return Response.json({ id: 1 });
    return Response.json(who.kakao && url.includes('kakao') ? who.kakao : { response: who.naver });
  });
  const jar = new Map<string, string>();
  const req = async (method: string, url: string, body?: unknown) => {
    const r = await app.request(url, { method, body: body ? JSON.stringify(body) : undefined, headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Cookie: [...jar].map(([k, v]) => k + '=' + v).join('; ') } });
    for (const c of r.headers.getSetCookie()) { const [, k, v] = c.match(/^([^=]+)=([^;]*)/)!; if (v) jar.set(k, v); else jar.delete(k); }
    return { status: r.status, to: r.headers.get('location') || '', json: r.headers.get('content-type')?.includes('json') ? ((await r.json()) as any) : null };
  };
  const login = async (p: string) => {
    const state = new URL((await req('GET', '/api/auth/' + p)).to).searchParams.get('state');
    return (await req('GET', `/api/auth/${p}/callback?code=c&state=${state}`)).to.replace(ORIGIN, '');
  };
  return { req, login, jar, calls };
};
const kakaoUser = (id: number, email: string, verified = true) => ({ kakao: { id, kakao_account: { email, is_email_valid: true, is_email_verified: verified } } });

test('카카오: 처음이면 이름·휴대폰·동의로 가입, 다음부터 바로 로그인, 탈퇴하면 연결도 끊음', async t => {
  const k = await social(t, kakaoUser(77, 'kko@example.com'));
  assert.equal(await k.login('kakao'), '/signup?social=join');
  assert.deepEqual((await k.req('GET', '/api/auth/social/pending')).json, { provider: 'kakao', email: 'kko@example.com', name: '', phone: '', exists: false });
  assert.equal((await k.req('POST', '/api/auth/social/join', { name: '이도현', phone: '010-1234-5678', agree: { age: true } })).json.field, 'agree');
  assert.equal((await k.req('POST', '/api/auth/social/join', { name: '이도현', phone: '01099990001', agree })).status, 201);
  const u = (await db.get('users', 'kko@example.com'))!;
  assert.equal(u.kakaoId, '77');
  assert.ok(!JSON.stringify(u).includes('"rt"')); // 토큰은 암호문으로만
  assert.equal((await k.req('GET', '/api/auth/me')).json.user.noPw, true);
  // 비밀번호가 없는 계정은 빈 비밀번호로도 로그인 안 됨
  assert.equal((await browser()('POST', '/api/auth/login', { email: 'kko@example.com', password: '' })).status, 401);
  k.jar.clear();
  assert.equal(await k.login('kakao'), '/login?social=ok');
  assert.equal((await k.req('GET', '/api/auth/me')).json.user.email, 'kko@example.com');
  assert.equal((await k.req('POST', '/api/auth/withdraw', { agree: true })).status, 200);
  assert.ok(k.calls.some(c => c.url.endsWith('/v1/user/unlink')));
  assert.equal(await db.get('users', 'kko@example.com'), null);
});

test('같은 이메일로 가입한 회원이 있으면 비밀번호를 확인해야 연결됨', async t => {
  await signup(browser(), 'both@example.com');
  const n = await social(t, { naver: { id: 'nv-1', email: 'both@example.com' } });
  assert.equal(await n.login('naver'), '/signup?social=join');
  assert.equal((await n.req('GET', '/api/auth/social/pending')).json.exists, true);
  assert.equal((await n.req('GET', '/api/auth/me')).json.user, null); // 아직 로그인 아님
  assert.equal((await n.req('POST', '/api/auth/social/join', { name: '이도현', phone: '01012345678', agree })).status, 409);
  assert.equal((await n.req('POST', '/api/auth/social/link', { password: 'wrong' })).json.field, 'password');
  assert.equal((await n.req('POST', '/api/auth/social/link', { password: 'abc12345!' })).status, 200);
  n.jar.clear();
  assert.equal(await n.login('naver'), '/login?social=ok');
});

test('간편 로그인: 다른 곳에서 시작한 요청·취소·확인 안 된 이메일·관리자·꾸민 쿠키는 받지 않음', async t => {
  const k = await social(t, kakaoUser(88, 'no@example.com', false));
  assert.match((await k.req('GET', '/api/auth/kakao/callback?code=c&state=x')).to, /social=fail/);
  assert.equal(await k.login('kakao'), '/login?social=noemail');
  const state = new URL((await k.req('GET', '/api/auth/kakao')).to).searchParams.get('state');
  assert.match((await k.req('GET', `/api/auth/kakao/callback?error=access_denied&state=${state}`)).to, /social=cancel/);
  k.jar.set('nv_social', Buffer.from(JSON.stringify({ p: 'kakao', id: '1', email: 'a@b.com', exp: 9e15 })).toString('base64'));
  assert.equal((await k.req('GET', '/api/auth/social/pending')).status, 410);
});

test('간편 로그인: 받은 이름·번호를 쓰고, 같은 번호로 가입한 계정이 있으면 알려 줌', async t => {
  await signup(browser(), 'first@example.com', { phone: '010-7777-0001' });
  const k = await social(t, { kakao: { id: 501, kakao_account: { email: 'second@example.com', is_email_valid: true, is_email_verified: true, name: '김철수', phone_number: '+82 10-7777-0001' } } });
  await k.login('kakao');
  const p = (await k.req('GET', '/api/auth/social/pending')).json;
  assert.deepEqual([p.name, p.phone], ['김철수', '010-7777-0001']);
  // 화면에서 다른 값을 보내도 받은 값으로 확인 → 이름이 달라도 번호가 같으면 알려 줌
  const r = await k.req('POST', '/api/auth/social/join', { name: '다른이름', phone: '01000000000', agree });
  assert.equal(r.status, 409);
  assert.deepEqual(r.json.dup[0].by, ['email']);
  assert.ok(!JSON.stringify(r.json).includes('first@example.com')); // 이메일은 가려서
  assert.equal((await k.req('POST', '/api/auth/social/join', { agree, force: true })).status, 201);
  const u = (await db.get('users', 'second@example.com'))!;
  assert.deepEqual([u.name, u.phone], ['김철수', '010-7777-0001']);
});

test('간편 로그인: 직접 적은 번호는 이름까지 같을 때만 알려 줌', async t => {
  await signup(browser(), 'typed@example.com', { phone: '010-7777-0002' });
  const k = await social(t, kakaoUser(502, 'typed2@example.com'));
  await k.login('kakao');
  assert.equal((await k.req('POST', '/api/auth/social/join', { name: '이도현', phone: '01077770002', agree })).json.dup.length, 1);
  assert.equal((await k.req('POST', '/api/auth/social/join', { name: '박영희', phone: '01077770002', agree })).status, 201);
});

test('카카오에서 연결을 끊으면 우리 쪽 연결도 지움 (어드민 키가 맞는 요청만)', async t => {
  const k = await social(t, kakaoUser(601, 'cut@example.com'));
  await k.login('kakao');
  assert.equal((await k.req('POST', '/api/auth/social/join', { name: '홍길동', phone: '01066660001', agree })).status, 201);
  const hook = (auth: string, id = '601') => app.request('/api/auth/kakao/unlinked', { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `app_id=1&user_id=${id}&referrer_type=UNLINK_FROM_APPS` });
  assert.equal((await hook('KakaoAK ')).status, 401); // 키를 안 넣은 서버는 받지 않음
  config.social.kakao.adminKey = 'adm';
  t.after(() => { config.social.kakao.adminKey = ''; });
  assert.equal((await hook('KakaoAK wrong')).status, 401);
  assert.equal((await db.get('users', 'cut@example.com'))!.kakaoId, '601');
  assert.equal((await hook('KakaoAK adm', '999')).status, 200);
  assert.equal((await hook('KakaoAK adm')).status, 200);
  const u = (await db.get('users', 'cut@example.com'))!;
  assert.deepEqual([u.kakaoId, u.kakaoRefresh], [undefined, undefined]);
  assert.equal((await k.req('GET', '/api/auth/me')).json.user, null);
  // 다시 들어오면 비밀번호 찾기로 이어지는 연결 화면
  await k.login('kakao');
  const p = (await k.req('GET', '/api/auth/social/pending')).json;
  assert.deepEqual([p.exists, p.by], [true, undefined]);
});

test('간편 로그인: 다른 계정 사용하기를 누르면 계정을 다시 입력받음', async t => {
  await social(t, {});
  const go = async (path: string, ua = 'Chrome') => new URL((await app.request('/api/auth/' + path, { headers: { 'User-Agent': ua } })).headers.get('location')!).searchParams;
  assert.equal((await go('kakao')).get('prompt'), null);
  assert.equal((await go('kakao?other=1')).get('prompt'), 'login');
  assert.equal((await go('kakao?other=1', 'KAKAOTALK 11')).get('prompt'), 'select_account');
  assert.equal((await go('naver?other=1')).get('auth_type'), 'reauthenticate');
});

test('네이버 검수 전 설정을 켜면 화면에 개발 중으로 알려 줌', async t => {
  const k = await social(t, {});
  assert.deepEqual((await k.req('GET', '/api/auth/me')).json.socialSoon, []);
  config.social.naver.soon = true;
  t.after(() => { config.social.naver.soon = false; });
  const r = (await k.req('GET', '/api/auth/me')).json;
  assert.deepEqual([r.social, r.socialSoon], [['kakao', 'naver'], ['naver']]);
});

test('간편 로그인으로 관리자 계정에 들어갈 수 없음', async t => {
  const k = await social(t, kakaoUser(99, 'boss@novalink.kr'));
  assert.equal(await k.login('kakao'), '/login?social=fail');
});

test('간편 로그인 키가 없으면 꺼져 있음', async () => {
  assert.deepEqual((await browser()('GET', '/api/auth/me')).json.social, []);
  assert.match((await app.request('/api/auth/kakao')).headers.get('location')!, /social=fail/);
});
