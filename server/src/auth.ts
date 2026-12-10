// 비밀번호 해시, 로그인 세션(쿠키), 권한 확인, 시도 횟수 제한
import { randomBytes, scrypt as _scrypt, timingSafeEqual, createHash, type ScryptOptions } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { getConnInfo } from '@hono/node-server/conninfo';
import { config } from './config.ts';
import { db } from './db.ts';
import type { UserDoc } from './types.ts';

/* ───── 비밀번호: scrypt (Node 기본 내장, 추가 설치 없음. OWASP 권장 방식 중 하나)
   서버 메모리가 작아 N=2^15(약 32MB)로. 저장 모양: scrypt$N$r$p$salt$hash ───── */
const N = 32768, R = 8, P = 1, LEN = 32;
const scrypt = (pw: string, salt: Buffer, o: ScryptOptions) =>
  new Promise<Buffer>((ok, no) => _scrypt(pw, salt, LEN, o, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function checkPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const want = Buffer.from(hash, 'base64');
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), { N: +n, r: +r, p: +p, maxmem: 64 * 1024 * 1024 });
  return got.length === want.length && timingSafeEqual(got, want);
}

/** 로그인에 없는 이메일이어도 같은 시간이 걸리게 (가입 여부를 시간으로 알아내지 못하게) */
let dummy: string | null = null;
export const burnTime = async (pw: string) => checkPassword(pw, (dummy ||= await hashPassword('dummy-password')));

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const token = () => randomBytes(32).toString('base64url');

/* ───── 세션: 쿠키에는 무작위 토큰만, DB 에는 그 해시만 저장 (DB 가 새도 쿠키를 만들 수 없음)
   로그인은 오래 남기지 않아요 (컴퓨터를 껐다 켜도 로그인돼 있으면 안 됨):
   - 쿠키에 유효 기간을 주지 않음 → 브라우저를 닫으면 사라짐
   - 브라우저가 "이전 탭 다시 열기"로 쿠키를 되살려도, 서버가 2시간 동안 안 쓴 로그인·로그인한 지 12시간 지난 로그인은 끊음
   - 탭(사이트)만 닫았다 다시 연 경우는 화면이 끊음 (site/src/store.ts startMe) ───── */
// 실서비스(HTTPS)는 __Host- 접두사: 다른 하위 도메인(공홈 등)이 이 쿠키를 덮어쓰거나 심지 못함
const COOKIE = config.cookieSecure ? '__Host-nv_sid' : 'nv_sid';
export const SESSION_MAX_MS = 12 * 3600_000;
export const SESSION_IDLE_MS = 2 * 3600_000;
/** 마지막 사용 시각은 5분에 한 번만 고쳐 씀 (요청마다 쓰면 Firestore 쓰기 한도를 씀) */
const TOUCH_MS = 5 * 60_000;

export async function startSession(c: Context, email: string) {
  const t = token();
  const id = sha256(t);
  const now = Date.now();
  await db.put('sessions', id, { id, email, exp: now + SESSION_MAX_MS, seen: now });
  setCookie(c, COOKIE, t, {
    httpOnly: true, // 화면 스크립트에서 못 읽음
    secure: config.cookieSecure,
    sameSite: 'Lax', // 다른 사이트가 보내는 요청에는 안 붙음
    path: '/',
    // maxAge 없음 = 브라우저를 닫으면 사라지는 쿠키
  });
}

export async function endSession(c: Context) {
  const t = getCookie(c, COOKIE);
  if (t) await db.del('sessions', sha256(t));
  deleteCookie(c, COOKIE, { path: '/', secure: config.cookieSecure });
}

/** 한 회원의 모든 로그인 끊기 (비밀번호 변경·탈퇴) */
export async function endAllSessions(email: string) {
  for (const s of await db.where('sessions', 'email', email)) await db.del('sessions', s.id);
}

export type Vars = { user: (UserDoc & { admin: boolean }) | null };

/** 모든 요청: 쿠키로 로그인한 회원을 찾아 c.var.user 에 (없으면 null) */
export const loadUser: MiddlewareHandler<{ Variables: Vars }> = async (c, next) => {
  c.set('user', null);
  const t = getCookie(c, COOKIE);
  // 우리가 만든 토큰 모양(43자)일 때만 DB 를 읽어요. 아무 값이나 붙인 요청으로 Firestore 무료 읽기 한도를 쓰지 못하게
  if (t && /^[A-Za-z0-9_-]{43}$/.test(t)) {
    const s = await db.get('sessions', sha256(t));
    const now = Date.now();
    if (s && s.exp > now && s.seen && now - s.seen < SESSION_IDLE_MS) {
      const u = await db.get('users', s.email);
      if (u) c.set('user', { ...u, admin: config.adminEmails.includes(u.email) });
      if (now - s.seen > TOUCH_MS) await db.put('sessions', s.id, { ...s, seen: now });
    } else if (s) {
      await db.del('sessions', sha256(t));
      deleteCookie(c, COOKIE, { path: '/', secure: config.cookieSecure });
    }
  }
  await next();
};

export const needUser: MiddlewareHandler<{ Variables: Vars }> = async (c, next) => {
  if (!c.var.user) return c.json({ error: '로그인해 주세요.' }, 401);
  await next();
};

export const needAdmin: MiddlewareHandler<{ Variables: Vars }> = async (c, next) => {
  if (!c.var.user) return c.json({ error: '로그인해 주세요.' }, 401);
  if (!c.var.user.admin) return c.json({ error: '접근 권한이 없습니다.' }, 403);
  await next();
};

/* ───── 시도 횟수 제한 (메모리. 서버를 다시 켜면 초기화돼도 괜찮은 정도) ───── */
const hits = new Map<string, { n: number; until: number }>();
// 기한 지난 기록은 10분마다 비움 (주소를 바꿔 가며 계속 요청해도 메모리가 쌓이지 않게)
setInterval(() => {
  const now = Date.now();
  for (const [k, h] of hits) if (h.until < now) hits.delete(k);
}, 600_000).unref();
/** key 로 windowMs 동안 max 번까지. 넘으면 false */
export function allow(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.until < now) {
    hits.set(key, { n: 1, until: now + windowMs });
    return true;
  }
  h.n++;
  return h.n <= max;
}
export const clearHits = (key: string) => hits.delete(key);
/** 이 글자로 시작하는 기록 모두 비우기 (예: 한 이메일의 IP 별 로그인 기록 전부) */
export const clearHitsStartingWith = (prefix: string) => {
  for (const k of hits.keys()) if (k.startsWith(prefix)) hits.delete(k);
};

/* ───── 만료된 로그인·인증번호 지우기 (하루 한 번) ─────
   세션은 만료돼도 그 쿠키로 다시 오기 전엔 안 지워져서 쌓여요. 쌓이면 "모든 로그인 끊기"가 읽는 양(Firestore 읽기 한도)이 늘어요 */
export async function cleanExpired(now = Date.now()) {
  let n = 0;
  for (const s of await db.all('sessions')) if (s.exp < now || !s.seen || now - s.seen >= SESSION_IDLE_MS) (await db.del('sessions', s.id), n++);
  for (const d of await db.all('codes')) if (Math.max(d.exp, d.reset?.exp ?? 0) < now) (await db.del('codes', d.email), n++);
  return n;
}

export function clientIp(c: Context): string {
  if (config.trustProxy) {
    // 맨 뒤 값 = 우리 프록시(Apache·Nginx)가 직접 붙인 실제 접속 주소.
    // 맨 앞 값은 요청하는 쪽이 마음대로 넣을 수 있어서, 그걸 믿으면 주소를 바꿔 가며 시도 횟수 제한을 피할 수 있어요
    const f = c.req.header('x-forwarded-for');
    const last = f?.split(',').pop()?.trim();
    if (last) return last;
  }
  try {
    return getConnInfo(c).remote.address || 'unknown';
  } catch {
    return 'unknown';
  }
}
