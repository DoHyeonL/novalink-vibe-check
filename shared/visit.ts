/*
 * 방문 출처(유입 경로) — 이 신청자가 어디서 진단 사이트로 들어왔는지. 구글 시트 「바이브코딩 진단」 탭의 유입 열에 씀.
 * 공홈(novalink-web lib/visit-source.ts)과 같은 키 · 같은 표현이라 시트 탭끼리 같은 기준으로 비교할 수 있어요. 한쪽만 바꾸지 않기.
 *   1. 사이트를 처음 열 때 화면(site/src/lib/visit.ts)이 주소의 UTM · 광고 클릭 ID 와 직전 사이트 주소를 sessionStorage 에 한 번 적어 둠
 *   2. 진단 신청 때 그 값을 같이 보냄 → 서버가 parseVisit 으로 걸러 주문에 저장, describeVisit 으로 사람이 읽는 이름을 붙임
 * 한계: 검색어는 알 수 없음(구글 · 네이버가 안 넘겨 줌), 앱 안 브라우저는 직전 주소가 비어 "직접 방문"으로 잡힐 수 있음, UTM 은 위조를 막지 않음
 */
export const VISIT_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid', 'landing', 'referrer'] as const;
export type Visit = Partial<Record<(typeof VISIT_KEYS)[number], string>> & { via?: string };

/** 화면이 보낸 값에서 아는 키만, 200자까지 (형식이 깨졌으면 빈 값 — 유입 정보 때문에 신청을 막지 않음) */
export function parseVisit(raw: unknown): Visit {
  const v: Visit = {};
  if (!raw || typeof raw !== 'object') return v;
  for (const k of VISIT_KEYS) {
    const x = (raw as Record<string, unknown>)[k];
    if (typeof x === 'string' && x.trim()) v[k] = x.trim().slice(0, 200);
  }
  return v;
}

const hostOf = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return null; }
};
const is = (h: string, d: string) => h === d || h.endsWith('.' + d);

/* 직전 사이트 → 이름 (위에서부터 먼저 맞는 것). 목록에 없으면 도메인 그대로 — 새 유입처를 알아챌 수 있게 */
const REFERRER: [(h: string) => boolean, string][] = [
  [h => h === 'novalink.co.kr', '노바링크 공홈'],
  [h => h === 'one.novalink.co.kr', '원링크 (해커톤)'],
  [h => h === 'go.novalink.co.kr', '노바링크 랜딩페이지'],
  [h => is(h, 'inpock.co.kr'), '인스타그램 프로필 (인포크링크)'],
  [h => /(^|\.)google\.[a-z.]+$/.test(h), '구글 검색'],
  [h => is(h, 'search.naver.com'), '네이버 검색'],
  [h => is(h, 'blog.naver.com'), '네이버 블로그'],
  [h => is(h, 'cafe.naver.com'), '네이버 카페'],
  [h => is(h, 'naver.com'), '네이버'],
  [h => is(h, 'search.daum.net'), '다음 검색'],
  [h => is(h, 'daum.net'), '다음'],
  [h => is(h, 'bing.com'), '빙 검색'],
  [h => is(h, 'instagram.com'), '인스타그램'],
  [h => is(h, 'facebook.com'), '페이스북'],
  [h => is(h, 'kakao.com'), '카카오'],
  [h => is(h, 'youtube.com'), '유튜브'],
  [h => is(h, 'chatgpt.com') || is(h, 'openai.com'), 'ChatGPT'],
  [h => is(h, 'perplexity.ai'), 'Perplexity'],
];
/* 앱 안 브라우저(직전 주소를 잘 안 넘겨 줌) */
const IN_APP: [RegExp, string][] = [
  [/Instagram/i, '인스타그램 앱'],
  [/FBAN|FBAV|FB_IAB/i, '페이스북 앱'],
  [/KAKAOTALK/i, '카카오톡'],
  [/NAVER\(inapp/i, '네이버 앱'],
  [/DaumApps/i, '다음 앱'],
];

/** 한 줄 요약: 광고 표시(UTM · 클릭 ID) → 직전 사이트 → 직접 방문 순 (공홈 describeSource 와 같은 표현) */
export function describeVisit(v: Visit, ownHost: string, userAgent = ''): string {
  if (v.utm_source) {
    const d = [v.utm_medium, v.utm_campaign].filter(Boolean).join(' / ');
    return d ? `캠페인 링크 (${v.utm_source} · ${d})` : `캠페인 링크 (${v.utm_source})`;
  }
  if (v.gclid) return '구글 광고';
  if (v.fbclid) return '메타 광고 (페이스북·인스타그램)';
  const host = v.referrer ? hostOf(v.referrer) : null;
  if (!host || host === ownHost.replace(/^www\./, '').toLowerCase()) {
    const app = IN_APP.find(([re]) => re.test(userAgent))?.[1];
    return app ? `${app} (게시물·프로필·공유 링크)` : '직접 방문 (주소 입력·즐겨찾기·앱 등)';
  }
  return REFERRER.find(([m]) => m(host))?.[1] ?? host;
}

/* 처음 들어온 화면(#주소) → 이름 */
const PAGES: Record<string, string> = { home: '홈', checkout: '진단 신청', login: '로그인', signup: '회원가입', mypage: '마이페이지', terms: '이용약관', privacy: '개인정보처리방침', refund: '환불 규정' };
export const landingName = (hash?: string) => (hash ? PAGES[hash] ?? hash : '');
