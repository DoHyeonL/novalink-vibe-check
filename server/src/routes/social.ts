// 간편 로그인: 카카오·네이버 (주소: /api/auth/kakao, /api/auth/kakao/callback … 네이버도 같음)
//   버튼 → 카카오·네이버 로그인 → callback →
//     이미 연결된 회원   : 바로 로그인
//     처음 온 사람       : /signup?social=join 에서 동의를 받아 가입 (join). 이름·휴대폰은 카카오·네이버가 준 값, 없을 때만 직접 입력
//     같은 이메일 회원   : 비밀번호를 한 번 확인한 뒤 연결 (link)
// 이메일이 같다고 자동으로 연결하지 않아요: 가입할 때 이메일 인증을 안 해서, 남의 이메일로 먼저 가입해 둔 사람이
// 나중에 카카오로 들어온 진짜 주인의 신청·보고서를 보게 될 수 있어요.
import { Hono, type Context } from 'hono';
import { timingSafeEqual } from 'node:crypto';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { checkEmail, checkName, checkPhone, maskEmail } from '../../../shared/validate.ts';
import { config } from '../config.ts';
import { db } from '../db.ts';
import { body } from '../body.ts';
import { stamp } from '../days.ts';
import { seal, open } from '../secret.ts';
import { sendSignup } from '../metaCapi.ts';
import { type Vars, allow, clearHits, clientIp, checkPassword, startSession, endAllSessions, sha256, token } from '../auth.ts';
import type { UserDoc } from '../types.ts';

export type Provider = 'kakao' | 'naver';
const NAME = { kakao: '카카오', naver: '네이버' };
const ID = { kakao: 'kakaoId', naver: 'naverId' } as const;
const REFRESH = { kakao: 'kakaoRefresh', naver: 'naverRefresh' } as const;
const URLS = {
  kakao: { login: 'https://kauth.kakao.com/oauth/authorize', token: 'https://kauth.kakao.com/oauth/token', me: 'https://kapi.kakao.com/v2/user/me' },
  naver: { login: 'https://nid.naver.com/oauth2.0/authorize', token: 'https://nid.naver.com/oauth2.0/token', me: 'https://openapi.naver.com/v1/nid/me' },
};

/** 키가 있는 것만 켜짐 → 화면도 켜진 버튼만 보여 줌 (네이버 검수 전에는 실서비스 .env 에서 네이버 키를 비워 둠) */
export const enabled = (): Provider[] => (['kakao', 'naver'] as const).filter(p => config.social[p].id && config.social[p].secret);
const provider = (c: Context): Provider | undefined => enabled().find(p => p === c.req.param('p'));
const callbackUrl = (p: Provider) => `${config.publicUrl}/api/auth/${p}/callback`;

/* 쿠키 둘 다 화면 스크립트에서 못 읽고, 실서비스에서는 다른 하위 도메인이 심지 못하게 __Host- 를 붙여요 */
const pre = config.cookieSecure ? '__Host-' : '';
const STATE = pre + 'nv_oauth'; // 로그인을 시작한 브라우저인지 확인하는 값
const PENDING = pre + 'nv_social'; // 가입·연결을 마치기 전까지 들고 있는 카카오·네이버 정보 (암호문)
const PENDING_MS = 15 * 60_000;
const cookie = (c: Context, name: string, value: string, sec: number) =>
  setCookie(c, name, value, { httpOnly: true, secure: config.cookieSecure, sameSite: 'Lax', path: '/', maxAge: sec });
const drop = (c: Context, name: string) => deleteCookie(c, name, { path: '/', secure: config.cookieSecure });

interface Pending { p: Provider; id: string; email: string; name: string; phone: string; refresh: string; exp: number }
const readPending = (c: Context): Pending | null => {
  try {
    const d: Pending = JSON.parse(open(getCookie(c, PENDING) || '', PENDING));
    return d.exp > Date.now() && enabled().includes(d.p) ? d : null;
  } catch {
    return null;
  }
};

type Json = Record<string, any>;
const post = async (url: string, form: Record<string, string>): Promise<Json> =>
  (await fetch(url, { method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(10_000) })).json() as Promise<Json>;
const keys = (p: Provider) => ({ client_id: config.social[p].id, client_secret: config.social[p].secret });

/** 받은 code 로 회원번호·이메일 읽기. 이메일은 카카오가 확인했다고 한 것만 씀 */
async function profile(p: Provider, code: string, state: string) {
  const t = await post(URLS[p].token, { grant_type: 'authorization_code', ...keys(p), redirect_uri: callbackUrl(p), code, state });
  if (!t.access_token) throw new Error(`토큰 받기 실패: ${t.error_code || t.error}`);
  const r = await fetch(URLS[p].me, { headers: { Authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(10_000) });
  const j = (await r.json()) as Json;
  const a: Json = (p === 'kakao' ? j.kakao_account : j.response) || {};
  const id = String((p === 'kakao' ? j.id : a.id) ?? '');
  if (!r.ok || !id) throw new Error(`회원 정보 받기 실패: ${r.status}`);
  const trusted = p === 'naver' || (a.is_email_valid === true && a.is_email_verified === true);
  const e = checkEmail(trusted ? String(a.email ?? '') : '');
  // 이름·휴대폰은 권한을 받은 뒤에만 옴 (카카오 +82 10-… , 네이버 010-…). 우리 규칙에 안 맞으면 직접 입력받음
  const n = checkName(String(a.name ?? '')), ph = checkPhone(String((p === 'kakao' ? a.phone_number : a.mobile) ?? ''));
  return { id, email: e.ok ? e.value : '', name: n.ok ? n.value : '', phone: ph.ok ? ph.value : '', refresh: String(t.refresh_token ?? '') };
}

const setLink = (u: UserDoc, d: Pick<Pending, 'p' | 'id' | 'refresh'>) => {
  u[ID[d.p]] = d.id;
  // 탈퇴할 때 연결을 끊는 데만 씀. DB 에는 암호문으로
  if (d.refresh) u[REFRESH[d.p]] = seal(d.refresh, 'social:' + u.email);
};

/** 탈퇴: 카카오·네이버 쪽 연결도 끊기. 실패해도 탈퇴는 그대로 진행 */
export async function unlinkAll(u: UserDoc): Promise<void> {
  for (const p of enabled()) {
    const saved = u[REFRESH[p]];
    if (!saved) continue;
    try {
      const t = await post(URLS[p].token, { grant_type: 'refresh_token', ...keys(p), refresh_token: open(saved, 'social:' + u.email) });
      if (!t.access_token) throw new Error(String(t.error_code || t.error));
      if (p === 'naver') await post(URLS.naver.token, { grant_type: 'delete', ...keys(p), access_token: t.access_token });
      else {
        const r = await fetch('https://kapi.kakao.com/v1/user/unlink', { method: 'POST', headers: { Authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(10_000) });
        if (!r.ok) throw new Error(String(r.status));
      }
    } catch (e) {
      console.error(`[간편 로그인] ${NAME[p]} 연결 끊기 실패`, (e as Error).message);
    }
  }
}

export const social = new Hono<{ Variables: Vars }>();
const EXPIRED = { error: '시간이 지났습니다. 로그인 화면에서 다시 시작해 주세요.' };

/* 가입·연결 화면이 처음 묻는 것. exists: 같은 이메일로 가입한 회원이 있음, by: 그 회원이 비밀번호 없이 다른 간편 로그인으로 가입함 */
social.get('/social/pending', async c => {
  const d = readPending(c);
  if (!d) return c.json(EXPIRED, 410);
  const u = await db.get('users', d.email);
  // 카카오에서 연결을 끊어 로그인 방법이 하나도 없는 회원은 by 없음 → 비밀번호 찾기(이메일 인증번호)로 비밀번호를 만들고 연결
  const by = u && !u.pw ? (u.kakaoId ? 'kakao' : u.naverId ? 'naver' : undefined) : undefined;
  return c.json({ provider: d.p, email: d.email, name: d.name, phone: d.phone, exists: !!u, by });
});

/* 처음 온 사람: 이름·휴대폰·필수 동의 → 가입 (일반 가입과 같은 규칙) */
social.post('/social/join', async c => {
  const d = readPending(c);
  if (!d) return c.json(EXPIRED, 410);
  const b = await body(c);
  // 카카오·네이버가 준 값이 있으면 그 값 (화면에서 온 값은 안 믿음)
  const rn = checkName(d.name || String(b.name ?? '')), rp = checkPhone(d.phone || String(b.phone ?? ''));
  if (!rn.ok) return c.json({ field: 'name', error: rn.msg }, 400);
  if (!rp.ok) return c.json({ field: 'phone', error: rp.msg }, 400);
  if (!(b.agree?.age === true && b.agree?.terms === true && b.agree?.privacy === true))
    return c.json({ field: 'agree', error: '필수 항목에 모두 동의해 주세요.' }, 400);
  if (!allow('signup:' + clientIp(c), 10, 3600_000)) return c.json({ error: '잠시 후 다시 시도해 주세요.' }, 429);
  /* 같은 사람이 이미 가입했으면 알려 줌 (계정이 둘이 되면 신청 내역이 나뉨). 번호가 바뀐 경우 등이 있어 막지는 않고, 고객이 고르면(force) 새로 가입.
     직접 적은 번호는 확인된 게 아니라 이름까지 같을 때만 (이메일 찾기와 같은 기준) */
  if (b.force !== true) {
    const same = (s: string) => s.replace(/\s/g, '').toLowerCase();
    const dup = (await db.where('users', 'phone', rp.value)).filter(x => !config.adminEmails.includes(x.email) && (d.phone || same(x.name) === same(rn.value)));
    if (dup.length) return c.json({
      error: '이미 가입한 계정이 있습니다.',
      dup: dup.map(x => ({ email: maskEmail(x.email), by: [x.pw && 'email', x.kakaoId && 'kakao', x.naverId && 'naver'].filter(Boolean) })),
    }, 409);
  }
  const u: UserDoc = { email: d.email, name: rn.value, phone: rp.value, pw: '', createdAt: stamp() };
  setLink(u, d);
  if (!(await db.create('users', u.email, u))) return c.json({ error: '이미 가입된 이메일입니다. 로그인 화면에서 다시 시작해 주세요.' }, 409);
  drop(c, PENDING);
  await startSession(c, u.email);
  return c.json({ ok: true, eventId: sendSignup(c) }, 201);
});

/* 이미 이메일로 가입한 회원: 비밀번호를 한 번 확인하고 연결 (횟수 제한은 로그인과 같은 기준) */
social.post('/social/link', async c => {
  const d = readPending(c);
  if (!d) return c.json(EXPIRED, 410);
  const b = await body(c);
  const mine = `login:${d.email}|${clientIp(c)}`;
  if (!allow(mine, 5, 900_000) || !allow('loginall:' + d.email, 50, 900_000))
    return c.json({ field: 'password', error: '로그인 시도가 많습니다. 15분 뒤에 다시 시도해 주세요.' }, 429);
  const u = await db.get('users', d.email);
  if (!u || !(await checkPassword(String(b.password ?? '').slice(0, 64), u.pw)))
    return c.json({ field: 'password', error: '비밀번호가 맞지 않습니다.' }, 400);
  setLink(u, d);
  await db.put('users', u.email, u);
  clearHits(mine);
  drop(c, PENDING);
  await startSession(c, u.email);
  return c.json({ ok: true });
});

/* 고객이 카카오톡 설정 등 카카오 쪽에서 연결을 끊음 → 우리도 회원번호·토큰을 지우고 로그아웃.
   계정과 신청 내역은 남김(진행 중인 진단·결제 기록이 있을 수 있음). 우리가 끊은 경우(탈퇴)에는 오지 않음.
   카카오 규격: 3초 안에 200, 모르는 회원이어도 200 */
social.post('/kakao/unlinked', async c => {
  const key = config.social.kakao.adminKey;
  const same = timingSafeEqual(Buffer.from(sha256(c.req.header('authorization') || '')), Buffer.from(sha256('KakaoAK ' + key)));
  if (!key || !same) return c.json({ error: '허용되지 않은 요청입니다.' }, 401);
  const id = new URLSearchParams(await c.req.text()).get('user_id');
  for (const u of id ? await db.where('users', 'kakaoId', id) : []) {
    delete u.kakaoId;
    delete u.kakaoRefresh;
    await db.put('users', u.email, u);
    await endAllSessions(u.email);
  }
  return c.json({ ok: true });
});

/* 버튼을 누르면: 카카오·네이버 로그인 화면으로 */
social.get('/:p{kakao|naver}', c => {
  const p = provider(c);
  if (!p || !allow('social:' + clientIp(c), 30, 900_000)) return c.redirect(config.publicUrl + '/login?social=fail');
  const state = token();
  cookie(c, STATE, `${p}.${state}`, 600);
  const q = new URLSearchParams({ response_type: 'code', client_id: config.social[p].id, redirect_uri: callbackUrl(p), state });
  if (p === 'kakao') q.set('scope', config.social.kakao.scope);
  /* 가입 화면의 「다른 계정 사용하기」: 브라우저에 로그인돼 있어도 계정을 다시 입력받음.
     카카오톡 안의 브라우저는 login 을 지원하지 않아 계정 선택으로 */
  if (c.req.query('other')) {
    if (p === 'kakao') q.set('prompt', /KAKAOTALK/i.test(c.req.header('user-agent') || '') ? 'select_account' : 'login');
    else q.set('auth_type', 'reauthenticate');
  }
  return c.redirect(`${URLS[p].login}?${q}`);
});

/* 로그인하고 돌아온 주소 (카카오·네이버 개발자센터에 등록한 주소와 글자 하나까지 같아야 함) */
social.get('/:p{kakao|naver}/callback', async c => {
  const to = (path: string) => c.redirect(config.publicUrl + path);
  const p = provider(c);
  const started = getCookie(c, STATE);
  drop(c, STATE);
  const { code, state, error } = c.req.query();
  // 이 브라우저에서 시작한 로그인이 아니면 받지 않음 (남의 계정으로 로그인시키는 링크 막기)
  if (!p || !state || started !== `${p}.${state}`) return to('/login?social=fail');
  if (error || !code) return to(`/login?social=${error === 'access_denied' ? 'cancel' : 'fail'}`);
  try {
    const d = await profile(p, code, state);
    const u = (await db.where('users', ID[p], d.id))[0];
    // 관리자는 간편 로그인을 쓰지 않음 (비밀번호로만)
    if (config.adminEmails.includes(u?.email ?? d.email)) return to('/login?social=fail');
    if (u) {
      setLink(u, { p, ...d });
      await db.put('users', u.email, u);
      await startSession(c, u.email);
      return to('/login?social=ok');
    }
    if (!d.email) return to('/login?social=noemail');
    cookie(c, PENDING, seal(JSON.stringify({ p, ...d, exp: Date.now() + PENDING_MS } satisfies Pending), PENDING), PENDING_MS / 1000);
    return to('/signup?social=join');
  } catch (e) {
    console.error(`[간편 로그인] ${NAME[p]}`, (e as Error).message);
    return to('/login?social=fail');
  }
});
