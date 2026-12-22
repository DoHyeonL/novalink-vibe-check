// 방문 출처를 처음 연 화면에서 한 번 붙잡아 둠 (흐름 · 한계는 shared/visit.ts). 진단 신청 때 같이 보냄 → 구글 시트 유입 열
// sessionStorage: 사이트 안에서 화면을 옮기면 주소의 UTM 이 사라지고 직전 주소도 바뀌어서, 첫 진입 값을 이 탭에 보관(덮어쓰지 않음)
import type { Visit } from '../../../shared/visit';

const KEY = 'novalink:visit';
const URL_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid'] as const;

export function captureVisit(): void {
  try {
    if (sessionStorage.getItem(KEY)) return;
    const q = new URLSearchParams(location.search);
    const v: Visit = {};
    for (const k of URL_KEYS) { const x = q.get(k); if (x) v[k] = x.slice(0, 200); }
    v.landing = location.hash.slice(1).split('?')[0] || 'home';
    if (document.referrer) v.referrer = document.referrer.slice(0, 200);
    sessionStorage.setItem(KEY, JSON.stringify(v));
  } catch { /* 저장이 막힌 브라우저(시크릿 창 등)는 그냥 넘어감 */ }
}

export function readVisit(): Visit {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
