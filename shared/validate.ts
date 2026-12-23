// 입력값 검사·정리 (회원 정보가 잘못된 모양으로 저장되지 않게)
// 화면에 의존하지 않는 순수 함수라, 서버를 만들 때 같은 규칙으로 한 번 더 검사하는 데 그대로 써요.
// 화면 검사만으로는 막을 수 없어요. 저장 직전에 서버에서도 반드시 다시 검사해요.

/** 검사 결과: ok면 저장할 값(value), 아니면 보여 줄 문구(msg) */
export type Check = { ok: true; value: string } | { ok: false; msg: string };

const fail = (msg: string): Check => ({ ok: false, msg });

/** 칸별 최대 글자 수 (화면 입력 제한과 서버 DB 칸 크기의 기준)
    휴대폰은 숫자 11자리지만 "+82 (0)10-1234-5678"처럼 기호가 섞여 들어와도 받을 수 있게 20자 */
export const LIMITS = { name: 30, email: 100, phone: 20, password: 64 } as const;

const tooLong = (what: string, max: number) => fail(`${what} ${max}자까지 입력할 수 있습니다.`);

/** 전각 숫자·기호(０１０, ＠ 등)를 보통 글자로 */
// (주의: NFKC는 ㅇ·ㅏ 같은 낱자모를 첫가끝 자모 U+1100~11FF로 바꿔요 → 한글 검사에 그 범위도 포함)
// 주의: NFKC는 ㅇ·ㅏ 같은 낱자모를 첫가끝 자모(U+1100~11FF)로 바꿔요 → 한글 검사에 그 범위도 넣어요
const half = (s: string) => s.normalize('NFKC');

/* ───── 휴대폰 번호 ─────
   자동완성·붙여넣기는 "+82 10-1234-5678", "+82 010-…", "0082…", "82-10-…" 같은 국제 형식으로 들어오는 경우가 많아요.
   국가번호를 떼고 앞에 0을 붙여 국내 형식으로 바꾼 뒤 검사해요.
   자릿수가 맞지 않으면 절대 잘라 내지 않고 다시 입력하게 해요 (예전 공홈 버그: 앞 11자리만 남겨 821-0980-7686으로 저장됨). */

/** 입력값 → 숫자만 남긴 국내 번호 (국가번호 82 제거) */
export function phoneDigits(input: string): string {
  const s = half(input).trim();
  let d = s.replace(/\D/g, '');
  const intl = /^\+/.test(s) || d.startsWith('00');
  if (d.startsWith('00')) d = d.slice(2); // 0082…
  // 국가번호 82: "+82…"이거나, 국내 휴대폰 번호는 82로 시작할 수 없으므로 "8210…"도 국제 형식으로 봄
  if ((intl && d.startsWith('82')) || /^821\d{8,9}$/.test(d) || /^8201\d{8,9}$/.test(d)) {
    d = d.slice(2);
    if (!d.startsWith('0')) d = '0' + d; // +82 10-… → 010-…  (+82 010-…처럼 0이 겹친 경우는 그대로)
  }
  // 자동완성이 +82만 떼고 앞의 0 없이 넣는 경우: 10-1234-5678 → 010-1234-5678
  if (/^1[016789]\d{7,8}$/.test(d)) d = '0' + d;
  return d;
}

/** 휴대폰 번호 검사 → 010-1234-5678 모양으로 정리 */
export function checkPhone(input: string): Check {
  if (!half(input).trim()) return fail('휴대폰 번호를 입력해 주세요.');
  const d = phoneDigits(input);
  // 예시 번호(010-…)는 넣지 않음: 010만 되는 것처럼 읽혀서 (2026.12.01 사용자 지적). 일반 전화·070은 따로 알려 줌
  const bad = /^0[2-9]/.test(d)
    ? fail('휴대폰 번호만 입력할 수 있습니다. 일반 전화나 인터넷 전화(070)는 쓸 수 없습니다.')
    : fail('휴대폰 번호를 정확히 입력해 주세요.');
  if (half(input).trim().length > LIMITS.phone) return bad;
  // 010: 가운데 4자리 / 011·016·017·018·019: 가운데 3~4자리 (서버 규칙 ^01[016789]-?\d{3,4}-?\d{4}$ 와 같은 범위, 010만 4자리로 더 엄격)
  if (/^010\d{8}$/.test(d)) return { ok: true, value: `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` };
  if (/^01[16789]\d{7,8}$/.test(d)) {
    const mid = d.length === 11 ? 4 : 3;
    return { ok: true, value: `${d.slice(0, 3)}-${d.slice(3, 3 + mid)}-${d.slice(3 + mid)}` };
  }
  return bad;
}

/* ───── 이메일 ───── */

// 오타인 줄 모르고 가입하면 안내 메일·보고서 알림을 영영 못 받아요. 확실한 오타만 막고 바른 주소를 알려 줘요.
// 실제로 있을 법한 주소는 막지 않도록, 목록은 "그런 메일 서비스가 없는" 오타만 넣어요.

// 자주 쓰는 메일 서비스: 바른 주소 → 이름 오타
const MAIL: Record<string, string[]> = {
  'gmail.com': ['gmial', 'gamil', 'gmaill', 'gnail', 'gmal', 'gmali', 'gmeil', 'gmaiil', 'gmil', 'gmai'],
  'naver.com': ['navr', 'nvaer', 'naevr', 'naveer', 'navre'],
  'hanmail.net': ['hanmial', 'hanmai', 'hamail', 'hanmeil', 'hanmaill', 'hnmail', 'hanmali'],
  'daum.net': ['duam'],
  'nate.com': [],
  'kakao.com': ['kakoa', 'kaako'],
  'hotmail.com': ['hotmial', 'hotmai', 'hotmal', 'hotamil'],
  'outlook.com': ['outlok', 'outllok'],
  'icloud.com': ['iclod', 'icoud', 'icluod'],
  'yahoo.com': ['yaho', 'yahooo'],
};
// 유명 서비스 이름은 맞는데 뒤가 틀린 경우: gmail.co, naver.con, hanmail.com, daum.com …
const WRONG_END = new Set(['co', 'cm', 'om', 'c', 'ne', 'nt', 'com', 'net']);
// 어떤 도메인이든 실제로 없는 최상위 도메인 오타
const TLD_FIX: Record<string, string> = { con: 'com', cmo: 'com', ocm: 'com', vom: 'com', xom: 'com', comm: 'com', cpm: 'com', cim: 'com', coom: 'com', cokm: 'com', ent: 'net', nte: 'net', ner: 'net', nett: 'net' };

/** 도메인 오타면 바른 도메인, 아니면 null */
function suggestDomain(domain: string): string | null {
  const parts = domain.split('.');
  const name = parts[0], end = parts.slice(1).join('.');
  for (const [real, typos] of Object.entries(MAIL)) {
    if (domain === real) return null;
    const realName = real.split('.')[0];
    if (typos.includes(name) && parts.length === 2) return real; // gmial.com
    // gmail.co / hanmail.com 처럼 유명 이름 + 틀린 끝 (naver.co.kr · yahoo.co.jp 같은 실제 주소는 WRONG_END에 없어 통과)
    if (name === realName && (WRONG_END.has(end) || TLD_FIX[end])) return real;
  }
  const last = parts[parts.length - 1];
  if (TLD_FIX[last]) return [...parts.slice(0, -1), TLD_FIX[last]].join('.');
  return null;
}

/** 이메일 검사 → 소문자로 정리 */
export function checkEmail(input: string): Check {
  const raw = half(input).trim();
  if (!raw) return fail('이메일을 입력해 주세요.');
  const form = fail('이메일을 name@example.com 형식으로 입력해 주세요.');
  if (/\s/.test(raw)) return fail('이메일에는 띄어쓰기를 넣을 수 없습니다.');
  if (/[ㄱ-ㅎㅏ-ㅣ가-힣\u1100-\u11ff]/.test(raw)) return fail('이메일에는 한글을 넣을 수 없습니다. 영문 자판으로 입력해 주세요.');
  const email = raw.toLowerCase();
  if (email.length > LIMITS.email) return tooLong('이메일은', LIMITS.email);
  const at = email.split('@');
  if (at.length !== 2) return form;
  const [local, domain] = at;
  // 아이디 부분: 영문·숫자·. _ % + - , 점으로 시작·끝나거나 점 두 개 연속 불가, 64자까지
  if (!local || local.length > 64 || !/^[a-z0-9._%+-]+$/.test(local) || /^\.|\.$|\.\./.test(local)) return form;
  // 도메인: 점으로 나뉜 2칸 이상, 칸마다 영문·숫자·하이픈(앞뒤 하이픈 불가), 마지막 칸은 영문 2자 이상
  const labels = domain.split('.');
  if (labels.length < 2 || domain.length > 253) return form;
  if (!labels.every(l => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return form;
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(labels[labels.length - 1])) return form;
  const fix = suggestDomain(domain);
  if (fix) return fail(`이메일 주소를 다시 확인해 주세요. 혹시 ${local}@${fix} 인가요?`);
  return { ok: true, value: email };
}

/* ───── 이름 ─────
   본인인증이 없어 고객이 직접 치므로 오타(이도현d, ㅇㄷㅎ)를 막아요.
   한글만(2자 이상) 또는 영문만(외국인: 띄어쓰기·하이픈·아포스트로피·마침표 허용, John Smith / O'Neil / Mary-Jane) */
const KO_NAME = /^[가-힣]+(?: [가-힣]+)*$/;
const EN_NAME = /^[a-z]+(?:(?:\. |[ '.-])[a-z]+)*\.?$/i;

/** 이름: 앞뒤·중복 공백 정리 후 한글만 또는 영문만 */
export function checkName(input: string): Check {
  const v = half(input).trim().replace(/\s+/g, ' ');
  if (!v) return fail('이름을 입력해 주세요.');
  if (v.length > LIMITS.name) return tooLong('이름은', LIMITS.name);
  if (KO_NAME.test(v)) return v.replace(/ /g, '').length < 2 ? fail('이름을 2자 이상 입력해 주세요.') : { ok: true, value: v };
  if (EN_NAME.test(v)) return v.replace(/[^a-z]/gi, '').length < 2 ? fail('이름을 2자 이상 입력해 주세요.') : { ok: true, value: v };
  if (/[ㄱ-ㅎㅏ-ㅣ\u1100-\u11ff]/.test(v)) return fail('이름을 정확히 입력해 주세요.'); // 자음·모음만 (ㅇㄷㅎ, 이도ㅎ)
  if (/[가-힣]/.test(v) && /[a-z]/i.test(v)) return fail('이름은 한글이나 영문 중 하나로만 입력해 주세요.'); // 이도현d
  return fail('이름에는 한글이나 영문만 쓸 수 있습니다.'); // 숫자·특수문자
}

/* ───── 비밀번호 ─────
   영문·숫자·특수문자를 모두 넣어 8자 이상 (국내 해설서 예시 "3가지 조합 8자 이상"과 같음, 2026.12.01 사용자 결정: 규칙은 하나로 단순하게)
   한/영 전환을 깜빡하고 한글로 치는 실수가 많아 영문 자판 글자(띄어쓰기 제외)만 받아요. */
export const PASSWORD_RULE = '영문, 숫자, 특수문자를 섞어 8자 이상으로 만들어 주세요.';

export function checkPassword(input: string): Check {
  if (!input) return fail('비밀번호를 입력해 주세요.');
  if (input.length > LIMITS.password) return tooLong('비밀번호는', LIMITS.password);
  if (/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(input)) return fail('비밀번호에 한글이 들어갔습니다. 한/영 키를 확인해 주세요.');
  if (/\s/.test(input)) return fail('비밀번호에는 띄어쓰기를 넣을 수 없습니다.');
  if (!/^[\x21-\x7e]+$/.test(input)) return fail('비밀번호는 영문, 숫자, 특수문자로만 만들 수 있습니다.');
  // 규칙 전체는 칸 아래 안내(PASSWORD_RULE)에 있으니, 오류는 지금 빠진 것만 짧게
  const missing = [[/[a-z]/i, '영문'], [/\d/, '숫자'], [/[^a-z\d]/i, '특수문자']]
    .filter(([r]) => !(r as RegExp).test(input)).map(([, name]) => name as string);
  // 예: "특수문자를 넣어 주세요." / "숫자와 특수문자를 넣어 주세요." (마지막 말이 '영문'이면 '을')
  if (missing.length) {
    const last = missing[missing.length - 1];
    const prev = missing[missing.length - 2];
    const words = prev ? `${missing.slice(0, -1).join(', ')}${prev === '영문' ? '과' : '와'} ${last}` : last;
    return fail(`${words}${last === '영문' ? '을' : '를'} 넣어 주세요.`);
  }
  if (input.length < 8) return fail('8자 이상으로 만들어 주세요.');
  return { ok: true, value: input };
}

/* ───── 비밀값처럼 보이는 글 ─────
   진단 신청·자료 보내기 칸에 API 키·비밀번호를 실수로 적으면 막아요. 서버도 저장 직전에 같은 함수로 다시 검사.
   점검용 계정 칸은 비밀번호를 받는 칸이라 검사하지 않아요.
   service_role 이라는 낱말만으로는 막지 않아요: Supabase 구조 결과(policies의 roles)에 정상적으로 나옴. 키 값(eyJ…·sb_secret_…)을 막음 */
const SECRET = /(sk-[A-Za-z0-9_-]{16,}|sb_secret_[A-Za-z0-9_-]{10,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}|-----BEGIN|AKIA[0-9A-Z]{16}|(?<![.a-z0-9])(api[_-]?key|secret|password)["']?\s*(?::|=(?!=))\s*["']?(?![\s"'=]|(?:string|number|boolean|text|varchar|null|true|false)\b)[^\s"',;)]{6,})/i;
// 마지막 묶음: api_key=… · secret: … · "password": "…" 처럼 값을 넣은 줄만.
// Firebase 규칙의 비교(resource.data.secret == 'x')·필드 이름(request.auth.token.password)은 막지 않음
export const looksSecret = (s: string): boolean => SECRET.test(s);
export const SECRET_MSG = '비밀번호나 API 키로 보이는 내용이 있어요. 지우고 다시 적어 주세요.';

/* ───── 사업자등록번호 (세금계산서 발급용) ─────
   10자리 + 국세청 검증 숫자(마지막 자리). 하이픈·공백은 빼고 받아 000-00-00000 모양으로 정리 */
export function checkBizNo(input: string): Check {
  const d = String(input).replace(/[\s-]/g, '');
  if (!d) return { ok: false, msg: '사업자등록번호를 입력해 주세요.' };
  if (!/^\d{10}$/.test(d)) return { ok: false, msg: '사업자등록번호 10자리를 입력해 주세요.' };
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = w.reduce((s, x, i) => s + x * +d[i], 0);
  sum += Math.floor((+d[8] * 5) / 10);
  if ((10 - (sum % 10)) % 10 !== +d[9]) return { ok: false, msg: '사업자등록번호를 다시 확인해 주세요.' };
  return { ok: true, value: `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` };
}

/* ───── 서비스 주소 · GitHub 저장소 주소 (진단 신청·자료 보내기 공통, 서버도 같은 함수) ─────
   앞에 https:// 가 없으면 붙여서 정리해요(예: myapp.vercel.app → https://myapp.vercel.app).
   점(.)이 있는 도메인(한글 도메인 포함) 또는 공인 IP 주소만 받아요. localhost·내부망 주소(192.168… 등)는 밖에서 진단할 수 없어 받지 않아요 */
export const URL_MAX = 500;
const HOST = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}|xn--[a-z0-9-]{1,59})$/i;
const IP4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const URL_MSG = '주소를 정확히 입력해 주세요. 예: https://myapp.vercel.app';

/** 밖에서 열 수 있는 IP 주소인지 (내 컴퓨터·내부망·잘못된 숫자는 아님) */
function publicIp(h: string): boolean {
  const m = IP4.exec(h);
  if (!m || m.slice(1).some(x => +x > 255)) return false;
  const a = +m[1], b = +m[2];
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127));
}

export function checkUrl(input: string): Check {
  let s = half(input).trim();
  if (!s) return fail('서비스 주소를 입력해 주세요.');
  if (s.length > URL_MAX) return tooLong('주소는', URL_MAX);
  if (/\s/.test(s)) return fail(URL_MSG);
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return fail(URL_MSG);
  }
  if (/^(localhost|.+\.local|.+\.localhost)$/i.test(u.hostname) || (IP4.test(u.hostname) && !publicIp(u.hostname)))
    return fail('내 컴퓨터나 회사 안에서만 열리는 주소는 진단할 수 없어요. 인터넷에 공개된 주소를 입력해 주세요.');
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !(HOST.test(u.hostname) || publicIp(u.hostname))) return fail(URL_MSG);
  return { ok: true, value: s.replace(/\/$/, '') };
}

/** GitHub 저장소: github.com/아이디/저장소 (https://·끝의 .git·뒤의 /tree/…·?… 는 정리, git@github.com:아이디/저장소 도 받음) */
export function checkRepo(input: string): Check {
  const s = half(input).trim();
  if (!s) return fail('GitHub 저장소 주소를 입력해 주세요.');
  if (s.length > URL_MAX) return tooLong('주소는', URL_MAX);
  if (/^(?:https?:\/\/)?(?:www\.)?(?:gitlab\.com|bitbucket\.org)(?:[/:]|$)/i.test(s)) return fail('GitHub 저장소만 받을 수 있어요. 다른 곳에 있는 코드는 ZIP 파일로 보내 주세요.');
  const m = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|git@github\.com:)([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?(?:[/?#].*)?$/i.exec(s);
  if (!m || m[2] === '.' || m[2] === '..') return fail('GitHub 저장소 주소를 정확히 입력해 주세요. 예: github.com/아이디/저장소이름');
  return { ok: true, value: `https://github.com/${m[1]}/${m[2]}` };
}

/* ───── 이메일(아이디) 찾기: 이메일을 일부만 보여 줌 (no****@gmail.com)
   앞 2자(3자 이하면 1자)만 보이고 나머지는 *, 도메인은 그대로. 서버가 가려서 보내고 화면은 받은 그대로 보여 줌 ───── */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '****';
  const id = email.slice(0, at), keep = id.length <= 3 ? 1 : 2;
  return id.slice(0, keep) + '*'.repeat(Math.max(3, id.length - keep)) + email.slice(at);
}

/** 계좌번호 가리기: 앞 3자리와 뒤 3자리만 (신한은행 110123456789 홍길동 → 신한은행 110******789 홍길동). 하이픈은 그대로 둠.
    8자리보다 짧으면 숫자를 모두 가림 */
export const maskAccount = (v: string) =>
  v.replace(/\d(?:[\d\s-]*\d)?/g, run => {
    const n = run.replace(/\D/g, '').length;
    let i = 0;
    return run.replace(/\d/g, d => (i++, n >= 8 && (i <= 3 || i > n - 3) ? d : '*'));
  });
