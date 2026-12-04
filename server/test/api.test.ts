// API 테스트: 임시 폴더의 파일 DB 로 서버를 띄우지 않고 요청을 바로 넣어 확인해요. (npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ZIP_MAX_MB } from '../../site/src/data.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'vibe-check-test-'));
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = dir;
process.env.ADMIN_EMAILS = 'boss@novalink.kr';
const { app } = await import('../src/app.ts');
const { outbox } = await import('../src/mail.ts');
const { db } = await import('../src/db.ts');
const { runPurge, purge } = await import('../src/orders.ts');
const { files } = await import('../src/files.ts');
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
const pdf = (name = 'report.pdf', head = '%PDF-1.7') => {
  const fd = new FormData();
  fd.append('file', new File([head + '\n' + 'x'.repeat(2000)], name, { type: 'application/pdf' }));
  return fd;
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
  assert.equal((await signup(boss, 'boss@novalink.kr')).status, 201);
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
  assert.match(r.headers.get('location')!, /#pay-fail$/);
  r = await post({ authResultCode: '9999', orderId, amount: '121000', tid: 'T1' });
  assert.match(r.headers.get('location')!, /#pay-fail$/);
  assert.equal((await db.get('orders', orderId))!.status, 'pending');
  r = await post({ authResultCode: '0000', orderId, amount: '121000', tid: 'T1' });
  assert.match(r.headers.get('location')!, /\?order=NL-.*#pay-done$/);
  const o = await db.get('orders', orderId);
  assert.equal(o!.status, 'paid');
  assert.equal(o!.paid, today());
  assert.equal(o!.log[0].by, 'alice@example.com');
  assert.ok(outbox.some(m => m.to === 'alice@example.com' && /접수되었습니다/.test(m.subject) && /환불 규정/.test(m.text)));
  assert.ok(outbox.some(m => /새 결제/.test(m.subject)));
  r = await post({ authResultCode: '0000', orderId, amount: '121000', tid: 'T1' }); // 새로고침으로 또 와도 그대로
  assert.match(r.headers.get('location')!, /#pay-done$/);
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
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/hold`, { what: '또' })).status, 409);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/report`, pdf('a.pdf'))).status, 409);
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
});

test('보고서: PDF만, 올리면 전달완료, 주인·관리자만 받음', async () => {
  assert.equal((await alice('POST', `/api/admin/orders/${orderId}/report`, pdf())).status, 403);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/report`, pdf('a.pdf', 'MZ fake'))).status, 400);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/report`, pdf('a.exe'))).status, 400);
  const r = await boss('POST', `/api/admin/orders/${orderId}/report`, pdf('카페_진단보고서.pdf'));
  assert.equal(r.status, 200);
  assert.equal(r.json.order.status, 'done');
  assert.equal(r.json.order.purgeDue, addDays(today(), PURGE_DAYS));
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
  assert.equal(o!.log.at(-1)!.by, 'boss@novalink.kr');
  // 잘못 올린 파일 바꾸기: 전달일은 그대로, 기록 남김
  const again = await boss('POST', `/api/admin/orders/${orderId}/report`, pdf('카페_진단보고서_수정.pdf'));
  assert.equal(again.status, 200);
  assert.equal(again.json.order.report.name, '카페_진단보고서_수정.pdf');
  assert.equal(again.json.order.done, today());
  assert.match(again.json.order.log.at(-1).what, /^보고서 다시 올림/);
});

test('환불: 사유 확인, 자료 낸 뒤에는 "제출 전" 사유 불가, 두 번 안 됨', async () => {
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/refund`, { reason: '아무거나' })).status, 400);
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}/refund`, { reason: '고객 요청 (자료 제출 전)' })).status, 400);
  const r = await boss('POST', `/api/admin/orders/${orderId}/refund`, { reason: '보고서 전달 기한(7영업일) 초과' });
  assert.equal(r.status, 200);
  assert.equal(r.json.order.refund.reason, '보고서 전달 기한(7영업일) 초과');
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
  // 관리자만 받기, 받으면 처리 기록
  assert.equal((await bob('GET', `/api/admin/orders/${id}/zip`)).status, 403);
  const boss2 = browser();
  await boss2('POST', '/api/auth/login', { email: 'boss@novalink.kr', password: 'abc12345!' });
  const z = await boss2('GET', `/api/admin/orders/${id}/zip`);
  assert.equal(z.status, 200);
  assert.equal(await z.res.text(), 'PK');
  assert.match((await db.get('orders', id))!.log.at(-1)!.what, /코드 ZIP 내려받음/);
  const o = (await db.get('orders', id))!;
  const key = o.upload!.key;
  assert.ok(await files.size(key));
  await purge(o, '시스템', '테스트 파기');
  assert.equal(await files.size(key), null);
  assert.equal((await boss2('GET', `/api/admin/orders/${id}/zip`)).status, 404); // 파기 뒤엔 없음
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
  assert.match(o.bank!.due, /^\d{4}\.\d\d\.\d\d \d\d:\d\d$/); // 분 단위까지
  assert.ok(Math.abs(Date.parse(o.bank!.due.replace(/\./g, '-').replace(' ', 'T') + ':00+09:00') - (Date.now() + 5 * 86400_000)) < 120_000); // 신청 시각 + 5일
  assert.ok(outbox.slice(mails).some(m => m.subject.includes('입금 안내') && m.text.includes('김고객') && m.text.includes('121,000원')));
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
  assert.equal((await ad('POST', `/api/admin/orders/${id}/deposit`, { confirm: true })).status, 200);
  o = (await db.get('orders', id))!;
  assert.equal(o.status, 'paid');
  assert.equal(o.tid, undefined);
  assert.ok(o.log.some(l => l.what === '입금 확인 → 결제 완료' && l.by === 'boss@novalink.kr'));
  assert.ok(outbox.slice(m2).some(m => m.text.includes('입금이 확인되었습니다')));
  assert.equal((await ad('POST', `/api/admin/orders/${id}/deposit`, { confirm: true })).status, 409);
  // 계좌 환불: 돌려줄 계좌 필수, 결제사 취소 없이 기록
  assert.equal((await ad('POST', `/api/admin/orders/${id}/refund`, { reason: '고객 요청 (자료 제출 전)' })).json.field, 'account');
  assert.equal((await ad('POST', `/api/admin/orders/${id}/refund`, { reason: '고객 요청 (자료 제출 전)', account: '국민 123-45 김고객' })).status, 200);
  assert.equal((await db.get('orders', id))!.refund!.account, '국민 123-45 김고객');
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

test('비밀번호 바꾸기: 지금 비밀번호 확인, 규칙 검사, 다른 기기 로그인 끊고 이 기기는 유지', async () => {
  const a = browser(), other = browser();
  await signup(a, 'pw@example.com');
  await other('POST', '/api/auth/login', { email: 'pw@example.com', password: 'abc12345!' });
  assert.equal((await a('POST', '/api/auth/password', { current: 'wrong1234!', password: 'new12345!' })).json.field, 'current');
  assert.equal((await a('POST', '/api/auth/password', { current: 'abc12345!', password: 'short' })).json.field, 'password');
  assert.equal((await a('POST', '/api/auth/password', { current: 'abc12345!', password: 'abc12345!' })).json.field, 'password');
  assert.equal((await a('POST', '/api/auth/password', { current: 'abc12345!', password: 'new12345!' })).status, 200);
  assert.equal((await a('GET', '/api/auth/me')).json.user.email, 'pw@example.com');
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

test.after(() => rmSync(dir, { recursive: true, force: true }));
