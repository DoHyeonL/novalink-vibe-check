// 날짜는 서버가 어느 나라에 있든 한국 시간(KST) 기준으로 계산해요.
// 화면과 같은 모양: 날짜 "2026.12.01", 시각 "2026.12.01 14:02"

import { HOLIDAYS } from '../../shared/data.ts';

const KST = 9 * 3600_000;
const p2 = (n: number) => String(n).padStart(2, '0');
const fmt = (d: Date) => `${d.getUTCFullYear()}.${p2(d.getUTCMonth() + 1)}.${p2(d.getUTCDate())}`;
const parse = (day: string) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)));

/** 오늘 (KST) */
export const today = (now = Date.now()): string => fmt(new Date(now + KST));

/** 지금 시각 (KST) */
export const stamp = (now = Date.now()): string => {
  const d = new Date(now + KST);
  return `${fmt(d)} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
};

export const addDays = (day: string, n: number): string => {
  const d = parse(day);
  d.setUTCDate(d.getUTCDate() + n);
  return fmt(d);
};

/** 영업일: 토·일요일과 공휴일(shared/data.ts HOLIDAYS)을 뺀 날 (약관 제7조) */
const isBizDay = (d: Date) => d.getUTCDay() % 6 !== 0 && !HOLIDAYS.has(fmt(d));

/** 영업일 더하기 */
export const addBizDays = (day: string, n: number): string => {
  const d = parse(day);
  while (n > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (isBizDay(d)) n--;
  }
  return fmt(d);
};

/** 두 날짜 사이 영업일 수 (from 다음 날 ~ to) */
export const bizDaysBetween = (from: string, to: string): number => {
  const d = parse(from), end = parse(to).getTime();
  let n = 0;
  while (d.getTime() < end) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (isBizDay(d)) n++;
  }
  return n;
};

/** 보고서 전달 기한: 자료 제출일로부터 7영업일 + 보완을 기다린 영업일 (약관 제7조) */
export const dueDay = (prep: string, paused = 0) => addBizDays(prep, 7 + paused);

/** 보완 기한 7일 (약관 제7조). 요청한 날은 빼고 세며, 주말·공휴일도 포함한 날짜 수 */
export const HOLD_DAYS = 7;
/** 고객에게 알리는 보완 기한 ("이날까지 보완해 주세요") */
export const holdLastDay = (at: string) => addDays(at, HOLD_DAYS);
/** 이날부터 회사가 계약을 끝내고 환불할 수 있음 (보완 기한 다음 날) */
export const holdEnd = (at: string) => addDays(at, HOLD_DAYS + 1);

/** 진단 자료 파기일: 보고서 전달(또는 환불) 후 180일 (약관 제8조, 개인정보처리방침 2조) */
export const PURGE_DAYS = 180;
export const purgeDay = (from: string) => addDays(from, PURGE_DAYS);
