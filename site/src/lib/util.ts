// 공용 도구
import { HOLIDAYS } from '../shared/data';

/** HTML에 넣을 값 이스케이프 */
export const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const won = (n: number): string => n.toLocaleString('ko-KR') + '원';

/** 오늘 날짜 "2026.12.01" */
export const today = (): string => fmtDay(new Date());

/** id로 요소 찾기 (화면에 반드시 있는 요소용) */
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** "2026.12.01" → Date */
export const parseDay = (s: string): Date => new Date(s.replace(/\./g, '-') + 'T00:00');

/** Date → "2026.12.01" */
export const fmtDay = (d: Date): string =>
  d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');

/** 영업일: 토·일요일과 공휴일을 뺀 날 (약관 제7조. 서버 days.ts 와 같은 표) */
const isBizDay = (d: Date): boolean => d.getDay() % 6 !== 0 && !HOLIDAYS.has(fmtDay(d));

/** 영업일 더하기 */
export const addBizDays = (from: string, n: number): string => {
  const d = parseDay(from);
  while (n > 0) { d.setDate(d.getDate() + 1); if (isBizDay(d)) n--; }
  return fmtDay(d);
};

/** 두 날짜 사이 영업일 수 (from 다음 날 ~ to) */
export const bizDaysBetween = (from: string, to: string): number => {
  const d = parseDay(from), end = parseDay(to).getTime();
  let n = 0;
  while (d.getTime() < end) { d.setDate(d.getDate() + 1); if (isBizDay(d)) n++; }
  return n;
};

/** 보고서 전달 기한: 자료 제출일로부터 7영업일 + 보완을 기다린 영업일 (약관 제7조. 서버 days.ts 와 같은 계산) */
export const dueDay = (prep: string, paused = 0): string => addBizDays(prep, 7 + paused);

/** 시각 "2026.12.04 14:32" (기본은 지금. 입금 기한 = 지금 + BANK_DAYS 일) */
export const stampAt = (ms = Date.now()): string => { const d = new Date(ms); return `${fmtDay(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** 이날부터 회사가 계약을 끝내고 환불할 수 있어요: 보완 기한(요청 다음 날부터 7일)의 다음 날 (약관 제7조, 서버 days.ts 와 같음) */
export const HOLD_DAYS = 7;
export const holdEnd = (at: string): string => { const d = parseDay(at); d.setDate(d.getDate() + HOLD_DAYS + 1); return fmtDay(d); };

/** 파일 크기 "2.4MB" */
export const fsize = (b: number): string => (b < 1048576 ? Math.max(1, Math.round(b / 1024)) + 'KB' : (b / 1048576).toFixed(1) + 'MB');

/** 휴대폰·좁은 화면(860 이하): 스크롤마다 다시 그리는 효과 대신 한 번만 재생하는 가벼운 효과를 씀 */
export const lightFx = (): boolean => matchMedia('(max-width:860px)').matches;
export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
