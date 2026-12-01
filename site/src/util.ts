// 공용 도구

/** HTML에 넣을 값 이스케이프 */
export const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const won = (n: number): string => n.toLocaleString('ko-KR') + '원';

/** 오늘 날짜 "2026.12.01" */
export const today = (): string => {
  const d = new Date();
  return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
};

/** id로 요소 찾기 (화면에 반드시 있는 요소용) */
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
