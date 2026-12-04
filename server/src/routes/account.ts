// 회원: 가입·로그인·로그아웃·내 정보·비밀번호 찾기·탈퇴
import { Hono } from 'hono';
import { randomInt } from 'node:crypto';
import { checkEmail, checkName, checkPassword as checkPwRule, checkPhone } from '../../../site/src/validate.ts';
import { db } from '../db.ts';
import { sendMail } from '../mail.ts';
import {
  type Vars, hashPassword, checkPassword, burnTime, startSession, endSession, endAllSessions,
  needUser, allow, clearHits, clientIp, sha256, token,
} from '../auth.ts';
import { stamp } from '../days.ts';

export const account = new Hono<{ Variables: Vars }>();

const bad = (field: string, error: string) => ({ field, error });
const me = (u: NonNullable<Vars['user']>) => ({ email: u.email, name: u.name, phone: u.phone, admin: u.admin, marketing: u.marketing });

/* 가입: 화면과 같은 규칙(validate.ts)으로 서버에서 다시 검사 → 통과한 정리된 값만 저장 */
account.post('/signup', async c => {
  const b = await c.req.json().catch(() => ({}));
  const rn = checkName(String(b.name ?? '')), re = checkEmail(String(b.email ?? '')), rp = checkPhone(String(b.phone ?? ''));
  const rw = checkPwRule(String(b.password ?? ''));
  if (!rn.ok) return c.json(bad('name', rn.msg), 400);
  if (!re.ok) return c.json(bad('email', re.msg), 400);
  if (!rp.ok) return c.json(bad('phone', rp.msg), 400);
  if (!rw.ok) return c.json(bad('password', rw.msg), 400);
  if (!(b.agree?.age === true && b.agree?.terms === true && b.agree?.privacy === true))
    return c.json(bad('agree', '필수 항목에 모두 동의해 주세요.'), 400);
  if (!allow('signup:' + clientIp(c), 10, 3600_000)) return c.json({ error: '잠시 후 다시 시도해 주세요.' }, 429);
  if (await db.get('users', re.value)) return c.json(bad('email', '이미 가입된 이메일입니다.'), 409);
  await db.put('users', re.value, {
    email: re.value, name: rn.value, phone: rp.value, pw: await hashPassword(rw.value),
    marketing: b.marketing === true, createdAt: stamp(),
  });
  await startSession(c, re.value);
  return c.json({ ok: true }, 201);
});

/* 로그인: 같은 이메일 5번 / 같은 IP 30번 틀리면 15분 쉬기. 없는 이메일·틀린 비밀번호는 같은 문구 */
account.post('/login', async c => {
  const b = await c.req.json().catch(() => ({}));
  const email = String(b.email ?? '').trim().toLowerCase().slice(0, 100);
  const pw = String(b.password ?? '').slice(0, 64);
  const ip = clientIp(c);
  const keys = ['login:' + email, 'loginip:' + ip];
  if (!allow(keys[0], 5, 900_000) || !allow(keys[1], 30, 900_000))
    return c.json({ error: '로그인 시도가 많습니다. 15분 뒤에 다시 시도해 주세요.' }, 429);
  const u = email ? await db.get('users', email) : null;
  const ok = u ? await checkPassword(pw, u.pw) : (await burnTime(pw), false);
  if (!ok) return c.json({ error: '이메일 또는 비밀번호가 맞지 않습니다.' }, 401);
  clearHits(keys[0]);
  await startSession(c, u!.email);
  return c.json({ ok: true });
});

account.post('/logout', async c => {
  await endSession(c);
  return c.json({ ok: true });
});

account.get('/me', c => c.json({ user: c.var.user ? me(c.var.user) : null }));

/* 회원 정보 고치기 (이름·휴대폰·마케팅 수신). 이메일은 아이디라 못 바꿈 */
account.put('/me', needUser, async c => {
  const b = await c.req.json().catch(() => ({}));
  const rn = checkName(String(b.name ?? '')), rp = checkPhone(String(b.phone ?? ''));
  if (!rn.ok) return c.json(bad('name', rn.msg), 400);
  if (!rp.ok) return c.json(bad('phone', rp.msg), 400);
  const u = (await db.get('users', c.var.user!.email))!;
  u.name = rn.value;
  u.phone = rp.value;
  if (typeof b.marketing === 'boolean') u.marketing = b.marketing;
  await db.put('users', u.email, u);
  return c.json({ ok: true });
});

/* 비밀번호 바꾸기 (로그인한 상태): 지금 비밀번호 확인 → 가입과 같은 규칙 → 다른 기기의 로그인은 끊고 지금 기기는 새로 로그인 */
account.post('/password', needUser, async c => {
  const b = await c.req.json().catch(() => ({}));
  const u = c.var.user!;
  if (!allow('pwchange:' + u.email, 5, 900_000)) return c.json({ error: '잠시 후 다시 시도해 주세요.' }, 429);
  if (!(await checkPassword(String(b.current ?? '').slice(0, 64), u.pw))) return c.json(bad('current', '지금 비밀번호가 맞지 않습니다.'), 400);
  const rw = checkPwRule(String(b.password ?? ''));
  if (!rw.ok) return c.json(bad('password', rw.msg), 400);
  if (rw.value === b.current) return c.json(bad('password', '지금 비밀번호와 다른 비밀번호로 만들어 주세요.'), 400);
  const doc = (await db.get('users', u.email))!;
  doc.pw = await hashPassword(rw.value);
  await db.put('users', u.email, doc);
  await endAllSessions(u.email);
  await startSession(c, u.email);
  clearHits('pwchange:' + u.email);
  return c.json({ ok: true });
});

/* ───── 비밀번호 찾기: 이메일 → 인증번호 6자리(5분, 5번 틀리면 다시 받기, 한 번만) → 새 비밀번호
   가입하지 않은 이메일도 같은 응답 (회원인지 알아낼 수 없게) ───── */
const CODE_MS = 5 * 60_000;
const SENT = { ok: true, msg: '가입한 이메일이면 인증번호를 보냈습니다. 5분 안에 입력해 주세요.' };

account.post('/reset/send', async c => {
  const b = await c.req.json().catch(() => ({}));
  const re = checkEmail(String(b.email ?? ''));
  if (!re.ok) return c.json(bad('email', re.msg), 400);
  if (!allow('reset:' + re.value, 3, 600_000) || !allow('resetip:' + clientIp(c), 20, 3600_000))
    return c.json({ error: '인증번호 요청이 많습니다. 10분 뒤에 다시 시도해 주세요.' }, 429);
  if (await db.get('users', re.value)) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await db.put('codes', re.value, { email: re.value, hash: sha256(code), exp: Date.now() + CODE_MS, tries: 0 });
    await sendMail({
      to: re.value,
      subject: '[노바링크] 비밀번호 찾기 인증번호',
      text: `인증번호: ${code}\n\n5분 안에 입력해 주세요. 요청하지 않았다면 이 메일은 무시하셔도 됩니다.`,
    });
  }
  return c.json(SENT);
});

account.post('/reset/verify', async c => {
  const b = await c.req.json().catch(() => ({}));
  const email = String(b.email ?? '').trim().toLowerCase();
  const code = String(b.code ?? '');
  const d = email ? await db.get('codes', email) : null;
  const fail = (error: string) => c.json({ field: 'code', error }, 400);
  if (!d || d.exp < Date.now()) return fail('인증번호가 만료되었습니다. 다시 받아 주세요.');
  if (d.tries >= 5) return fail('5번 틀렸습니다. 인증번호를 다시 받아 주세요.');
  if (sha256(code) !== d.hash) {
    d.tries++;
    await db.put('codes', email, d);
    return fail(d.tries >= 5 ? '5번 틀렸습니다. 인증번호를 다시 받아 주세요.' : '인증번호가 맞지 않습니다.');
  }
  const t = token();
  d.hash = ''; // 인증번호는 한 번만
  d.reset = { hash: sha256(t), exp: Date.now() + 10 * 60_000 };
  await db.put('codes', email, d);
  return c.json({ ok: true, resetToken: t });
});

account.post('/reset/confirm', async c => {
  const b = await c.req.json().catch(() => ({}));
  const email = String(b.email ?? '').trim().toLowerCase();
  const d = email ? await db.get('codes', email) : null;
  if (!d?.reset || d.reset.exp < Date.now() || d.reset.hash !== sha256(String(b.resetToken ?? '')))
    return c.json({ error: '인증이 만료되었습니다. 처음부터 다시 해 주세요.' }, 400);
  const rw = checkPwRule(String(b.password ?? ''));
  if (!rw.ok) return c.json(bad('password', rw.msg), 400);
  const u = await db.get('users', email);
  await db.del('codes', email);
  if (!u) return c.json({ error: '인증이 만료되었습니다. 처음부터 다시 해 주세요.' }, 400);
  u.pw = await hashPassword(rw.value);
  await db.put('users', email, u);
  await endAllSessions(email); // 다른 곳의 로그인도 끊음
  clearHits('login:' + email); // 본인 확인을 마쳤으니 로그인 잠금도 풀어 줌
  return c.json({ ok: true });
});

/* ───── 탈퇴: 진행 중인 진단이 있으면 막음(약관 제4조). 회원 정보는 지우고 결제 기록(주문)은 5년 보관 ───── */
account.post('/withdraw', needUser, async c => {
  const b = await c.req.json().catch(() => ({}));
  const u = c.var.user!;
  if (b.agree !== true) return c.json(bad('agree', '안내를 확인하고 체크해 주세요.'), 400);
  if (!allow('withdraw:' + u.email, 5, 900_000)) return c.json({ error: '잠시 후 다시 시도해 주세요.' }, 429);
  if (!(await checkPassword(String(b.password ?? '').slice(0, 64), u.pw))) return c.json(bad('password', '비밀번호가 맞지 않습니다.'), 400);
  const open = (await db.all('orders')).filter(o => o.email === u.email && !o.refund && !o.cancel && (o.status === 'wait' || o.status === 'paid' || o.status === 'prep'));
  if (open.length) return c.json({ error: '진행 중인 진단이 있어 탈퇴할 수 없습니다.', open: open.map(o => ({ id: o.id, name: o.name })) }, 409);
  await db.del('users', u.email);
  await db.del('codes', u.email);
  await endAllSessions(u.email);
  await endSession(c);
  return c.json({ ok: true });
});
