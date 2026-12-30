// 회원: 가입·로그인·로그아웃·내 정보·비밀번호 찾기·탈퇴
import { Hono, type Context } from 'hono';
import { randomInt } from 'node:crypto';
import { checkEmail, checkName, checkPassword as checkPwRule, checkPhone, maskEmail } from '../../../shared/validate.ts';
import { db } from '../db.ts';
import { body } from '../body.ts';
import { sendLater, sendMail } from '../mail.ts';
import { resetCodeMail } from '../mailHtml.ts';
import { config } from '../config.ts';
import {
  type Vars, hashPassword, checkPassword, burnTime, startSession, endSession, endAllSessions,
  needUser, allow, clearHits, clearHitsStartingWith, clientIp, sha256, token,
} from '../auth.ts';
import { oneAtATime, logTo } from '../orders.ts';
import { files } from '../files.ts';
import { sendSignup } from '../metaCapi.ts';
import { stamp } from '../days.ts';
import { enabled, unlinkAll } from './social.ts';

export const account = new Hono<{ Variables: Vars }>();

const bad = (field: string, error: string) => ({ field, error });
const me = (u: NonNullable<Vars['user']>) => ({ email: u.email, name: u.name, phone: u.phone, admin: u.admin, noPw: !u.pw });

/* 가입: 화면과 같은 규칙(validate.ts)으로 서버에서 다시 검사 → 통과한 정리된 값만 저장 */
account.post('/signup', async c => {
  const b = await body(c);
  const rn = checkName(String(b.name ?? '')), re = checkEmail(String(b.email ?? '')), rp = checkPhone(String(b.phone ?? ''));
  const rw = checkPwRule(String(b.password ?? ''));
  if (!rn.ok) return c.json(bad('name', rn.msg), 400);
  if (!re.ok) return c.json(bad('email', re.msg), 400);
  if (!rp.ok) return c.json(bad('phone', rp.msg), 400);
  if (!rw.ok) return c.json(bad('password', rw.msg), 400);
  if (!(b.agree?.age === true && b.agree?.terms === true && b.agree?.privacy === true))
    return c.json(bad('agree', '필수 항목에 모두 동의해 주세요.'), 400);
  // 관리자 주소로는 가입할 수 없음: 관리자는 ADMIN_EMAILS 주소로만 정해서, 남이 먼저 가입하면 관리자가 돼요.
  // 관리자 계정은 서버에서 makeAdmin.ts 로만 만듦
  if (config.adminEmails.includes(re.value)) return c.json(bad('email', '사용할 수 없는 이메일입니다. 다른 이메일로 가입해 주세요.'), 400);
  if (!allow('signup:' + clientIp(c), 10, 3600_000)) return c.json({ error: '잠시 후 다시 시도해 주세요.' }, 429);
  if (await db.get('users', re.value)) return c.json(bad('email', '이미 가입된 이메일입니다.'), 409);
  // 없을 때만 만들기: 같은 이메일로 거의 동시에 가입해도 먼저 온 하나만 (뒤의 것이 앞 계정을 덮어쓰지 않게)
  const made = await db.create('users', re.value, {
    email: re.value, name: rn.value, phone: rp.value, pw: await hashPassword(rw.value),
    createdAt: stamp(),
  });
  if (!made) return c.json(bad('email', '이미 가입된 이메일입니다.'), 409);
  await startSession(c, re.value);
  return c.json({ ok: true, eventId: sendSignup(c) }, 201);
});

/* 로그인: 같은 이메일을 같은 IP 에서 5번 / 같은 IP 30번 / 같은 이메일을 모든 곳에서 합쳐 50번 틀리면 15분 쉬기.
   이메일만으로 5번에 잠그면, 남이 아무 고객 이메일로 일부러 틀려 그 고객을 계속 못 들어오게 할 수 있어요.
   그래서 잠금은 시도한 IP 에만 걸고, 여러 IP 로 나눠 찍는 것은 이메일당 50번에서 막아요. 없는 이메일·틀린 비밀번호는 같은 문구 */
account.post('/login', async c => {
  const b = await body(c);
  const email = String(b.email ?? '').trim().toLowerCase().slice(0, 100);
  const pw = String(b.password ?? '').slice(0, 64);
  const ip = clientIp(c);
  const mine = `login:${email}|${ip}`;
  if (!allow(mine, 5, 900_000) || !allow('loginip:' + ip, 30, 900_000) || !allow('loginall:' + email, 50, 900_000))
    return c.json({ error: '로그인 시도가 많습니다. 15분 뒤에 다시 시도해 주세요.' }, 429);
  const u = email ? await db.get('users', email) : null;
  const ok = u?.pw ? await checkPassword(pw, u.pw) : (await burnTime(pw), false);
  if (!ok) return c.json({ error: '이메일 또는 비밀번호가 맞지 않습니다.' }, 401);
  clearHits(mine);
  await startSession(c, u!.email);
  return c.json({ ok: true });
});

account.post('/logout', async c => {
  await endSession(c);
  return c.json({ ok: true });
});

account.get('/me', c => c.json({ user: c.var.user ? me(c.var.user) : null, social: enabled(), socialSoon: enabled().filter(p => p === 'naver' && config.social.naver.soon) }));

/* 회원 정보 고치기 (이름·휴대폰). 이메일은 아이디라 못 바꿈 */
account.put('/me', needUser, async c => {
  const b = await body(c);
  const rn = checkName(String(b.name ?? '')), rp = checkPhone(String(b.phone ?? ''));
  if (!rn.ok) return c.json(bad('name', rn.msg), 400);
  if (!rp.ok) return c.json(bad('phone', rp.msg), 400);
  const u = (await db.get('users', c.var.user!.email))!;
  u.name = rn.value;
  u.phone = rp.value;
  await db.put('users', u.email, u);
  return c.json({ ok: true });
});

/* 비밀번호 바꾸기 (로그인한 상태): 지금 비밀번호 확인 → 가입과 같은 규칙 → 이 기기까지 모든 로그인을 끊음(바뀐 비밀번호로 다시 로그인) */
account.post('/password', needUser, async c => {
  const b = await body(c);
  const u = c.var.user!;
  if (!allow('pwchange:' + u.email, 10, 900_000)) return c.json({ error: '잠시 후 다시 시도해 주세요.' }, 429);
  if (!(await checkPassword(String(b.current ?? '').slice(0, 64), u.pw))) return c.json(bad('current', '지금 비밀번호가 맞지 않습니다.'), 400);
  // check: 화면에서 새 비밀번호가 규칙에 안 맞을 때, 지금 비밀번호가 맞는지만 같이 알려 주려고 확인만 (바꾸지 않음. 시도 횟수는 같이 셈)
  if (b.check === true) return c.json({ ok: true });
  const rw = checkPwRule(String(b.password ?? ''));
  if (!rw.ok) return c.json(bad('password', rw.msg), 400);
  if (rw.value === b.current) return c.json(bad('password', '지금 비밀번호와 다른 비밀번호로 만들어 주세요.'), 400);
  const doc = (await db.get('users', u.email))!;
  doc.pw = await hashPassword(rw.value);
  await db.put('users', u.email, doc);
  // 이 기기까지 모든 로그인을 끊음 → 화면이 「바뀐 비밀번호로 다시 로그인」 안내 후 로그인 화면으로
  await endAllSessions(u.email);
  await endSession(c);
  clearHits('pwchange:' + u.email);
  return c.json({ ok: true });
});

/* ───── 이메일(아이디) 찾기: 가입 때 쓴 이름 + 휴대폰 번호 → 일부만 가린 이메일 (no****@gmail.com)
   전체 주소는 보내지 않음. 이름·번호를 바꿔 가며 찍어 보지 못하게 IP 당 1시간 10번, 같은 번호는 하루 10번 ───── */
account.post('/find-email', async c => {
  const b = await body(c);
  const rn = checkName(String(b.name ?? '')), rp = checkPhone(String(b.phone ?? ''));
  if (!rn.ok) return c.json(bad('name', rn.msg), 400);
  if (!rp.ok) return c.json(bad('phone', rp.msg), 400);
  if (!allow('findip:' + clientIp(c), 10, 3600_000) || !allow('findphone:' + rp.value, 10, 86400_000))
    return c.json({ error: '찾기 요청이 많습니다. 잠시 후 다시 시도해 주세요.' }, 429);
  const same = (a: string) => a.replace(/\s/g, '').toLowerCase();
  const found = (await db.where('users', 'phone', rp.value)).filter(u => same(u.name) === same(rn.value));
  return c.json({ ok: true, emails: found.map(u => maskEmail(u.email)).sort() });
});

/* ───── 비밀번호 찾기: 이메일 → 인증번호 6자리(5분, 5번 틀리면 다시 받기, 한 번만) → 새 비밀번호
   가입하지 않은 이메일도 같은 응답 (회원인지 알아낼 수 없게) ───── */
const CODE_MS = 5 * 60_000;
const SENT = { ok: true, msg: '가입한 이메일이면 인증번호를 보냈습니다. 5분 안에 입력해 주세요.' };

account.post('/reset/send', async c => {
  const b = await body(c);
  const re = checkEmail(String(b.email ?? ''));
  if (!re.ok) return c.json(bad('email', re.msg), 400);
  if (!allow('reset:' + re.value, 3, 600_000) || !allow('resetip:' + clientIp(c), 20, 3600_000))
    return c.json({ error: '인증번호 요청이 많습니다. 10분 뒤에 다시 시도해 주세요.' }, 429);
  // 하루 10번까지: 인증번호마다 5번씩 맞혀 볼 수 있어, 10분에 3번만 막으면 하루 400번 넘게 찍을 수 있음(여러 날 이어 가면 뚫릴 수 있음)
  if (!allow('resetday:' + re.value, 10, 86400_000))
    return c.json({ error: '오늘은 인증번호를 더 받을 수 없습니다. 내일 다시 시도하거나 고객센터(070-7537-0823)로 연락해 주세요.' }, 429);
  if (await db.get('users', re.value)) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    // 확인(verify)과 같은 줄에서 저장: 확인 도중에 새 번호가 덮이지 않게
    await oneAtATime('code:' + re.value, () => db.put('codes', re.value, { email: re.value, hash: sha256(code), exp: Date.now() + CODE_MS, tries: 0 }));
    // 기다리지 않고 보냄: 회원일 때만 메일 시간만큼 느려지면, 응답 시간으로 가입 여부를 알아낼 수 있어요
    sendLater({ to: re.value, ...resetCodeMail(code, config.publicUrl) });
  }
  return c.json(SENT);
});

account.post('/reset/verify', async c => {
  const b = await body(c);
  const email = String(b.email ?? '').trim().toLowerCase();
  const code = String(b.code ?? '');
  if (!email) return c.json({ field: 'code', error: '인증번호가 만료되었습니다. 다시 받아 주세요.' }, 400);
  // 같은 이메일의 확인은 하나씩: 한꺼번에 몰아 보내면 모두 "아직 0번 틀림"을 읽어 5번 제한을 넘겨 찍을 수 있었어요
  return oneAtATime('code:' + email, () => verify(c, email, code));
});

async function verify(c: Context, email: string, code: string) {
  const d = await db.get('codes', email);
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
}

account.post('/reset/confirm', async c => {
  const b = await body(c);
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
  clearHitsStartingWith(`login:${email}|`); // 본인 확인을 마쳤으니 로그인 잠금도 풀어 줌
  clearHits('loginall:' + email);
  return c.json({ ok: true });
});

/* ───── 1:1 이메일 문의: 로그인한 회원이 사이트에서 쓰면 운영 메일(connect@)로 보냄. 답장 주소는 회원 이메일
   (메일 앱이 없는 PC 에서는 mailto 링크가 아무 일도 안 해서 사이트 안에서 보냄). 한 사람 1시간 5번·하루 20번 ───── */
account.post('/inquiry', needUser, async c => {
  const u = c.var.user!;
  const b = await body(c);
  const subject = String(b.subject ?? '').trim().replace(/\s+/g, ' ');
  const message = String(b.message ?? '').trim();
  if (!subject) return c.json(bad('subject', '제목을 입력해 주세요.'), 400);
  if (subject.length > 80) return c.json(bad('subject', '제목은 80자까지 쓸 수 있습니다.'), 400);
  if (message.length < 5) return c.json(bad('message', '문의 내용을 5자 이상 적어 주세요.'), 400);
  if (message.length > 2000) return c.json(bad('message', '문의 내용은 2,000자까지 쓸 수 있습니다.'), 400);
  if (!allow('inq:' + u.email, 5, 3600_000) || !allow('inqday:' + u.email, 20, 86400_000))
    return c.json({ error: '문의를 많이 보내셨습니다. 잠시 후 다시 보내 주시거나 전화(070-7537-0823)로 문의해 주세요.' }, 429);
  const ok = await sendMail({
    to: config.mail.staff, replyTo: u.email, subject: `[진단·문의] ${subject}`,
    text: `${message}\n\n──\n보낸 회원: ${u.name} · ${u.email} · ${u.phone}\n보낸 시각: ${stamp()}\n이 메일에 답장하면 회원에게 갑니다.`,
  });
  if (!ok) return c.json({ error: '문의를 보내지 못했습니다. 잠시 후 다시 시도하거나 connect@novalink.co.kr 로 메일을 보내 주세요.' }, 502);
  return c.json({ ok: true });
});

/* ───── 탈퇴: 진행 중인 진단이 있으면 막음(약관 제4조). 회원 정보는 지우고 결제 기록(주문)은 5년 보관 ───── */
account.post('/withdraw', needUser, async c => {
  const b = await body(c);
  const u = c.var.user!;
  if (u.admin) return c.json({ error: '관리자 계정은 탈퇴할 수 없습니다.' }, 403);
  if (b.agree !== true) return c.json(bad('agree', '안내를 확인하고 체크해 주세요.'), 400);
  if (!allow('withdraw:' + u.email, 5, 900_000)) return c.json({ error: '잠시 후 다시 시도해 주세요.' }, 429);
  // 카카오·네이버로만 가입한 회원은 비밀번호가 없어 로그인·동의만 확인
  if (u.pw && !(await checkPassword(String(b.password ?? '').slice(0, 64), u.pw))) return c.json(bad('password', '비밀번호가 맞지 않습니다.'), 400);
  const owned = await db.where('orders', 'email', u.email);
  const open = owned.filter(o => !o.refund && !o.cancel && (o.status === 'wait' || o.status === 'paid' || o.status === 'prep'));
  if (open.length) return c.json({ error: '진행 중인 진단이 있어 탈퇴할 수 없습니다.', open: open.map(o => ({ id: o.id, name: o.name })) }, 409);
  /* 남기는 주문은 계정과 연결을 끊어요(email 을 비움). 주문은 이메일로 주인을 찾기 때문에,
     그대로 두면 나중에 누가 같은 이메일로 새로 가입했을 때 예전 주문·연락처·진단 보고서가 그 사람에게 보여요.
     신청 당시 연락처(applicant)는 결제 기록과 함께 5년 보관 */
  for (const listed of owned) {
    await oneAtATime(listed.id, async () => {
      const o = await db.get('orders', listed.id);
      if (!o || o.email !== u.email) return;
      // 결제창만 연 신청(pending)은 지움: 탈퇴 뒤에 결제가 끝나도 주문이 없으니 승인하지 않고 실패로 끝나요(돈이 안 빠짐).
      // 남겨 두면 어느 계정에도 연결되지 않은 결제가 생겨요
      if (o.status === 'pending') return db.del('orders', o.id);
      o.email = '';
      logTo(o, '회원 탈퇴 → 계정과 연결 끊음 (결제 기록·신청 당시 연락처는 보관)', '시스템');
      // 보고서는 회원 탈퇴 때까지 보관(개인정보처리방침) → 파일을 지우고 이름·전달일만 기록에 남김
      if (o.report) {
        await files.del(o.report.key);
        logTo(o, `보고서 파일 삭제 (회원 탈퇴, ${o.report.name})`, '시스템');
        o.report = undefined;
      }
      await db.put('orders', o.id, o);
    });
  }
  await unlinkAll(u);
  await db.del('users', u.email);
  await db.del('codes', u.email);
  await endAllSessions(u.email);
  await endSession(c);
  return c.json({ ok: true });
});
