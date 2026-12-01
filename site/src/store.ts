// 데모 데이터 저장소 (브라우저 localStorage)
// 실서비스에서는 이 파일이 서버 API 호출로 바뀌어요. 회원 정보·세션을 localStorage에 두면 안 돼요.
import type { DemoState, Project, User } from './types';

const KEY = 'novalink-demo-v4'; // 데이터 모양이 바뀌면 숫자를 올려 새 샘플로 시작

/** 처리 기록 문구 (결제·자료 제출은 고객 쪽 화면에서도 같은 문구로 남김) */
export const PAID = '결제 완료 (환불 규정·진단 시작 후 환불 불가 안내에 동의)';
export const SUBMIT = '고객이 자료 제출 → 진단 시작 (환불 불가 안내 확인)';
const D = 'demo@novalink.kr';
const L = (at: string, by: string, what: string) => ({ at, by, what });

const seed = (): DemoState => ({
  users: [
    { email: 'demo@novalink.kr', pw: 'demo1234', name: '김데모', phone: '010-1234-5678' },
    { email: 'admin@novalink.kr', pw: 'admin1234', name: '관리자', phone: '010-0000-0000', admin: true },
  ],
  session: null,
  projects: {
    'demo@novalink.kr': [
      { id: 'NL-1124-03', name: '동네 카페 주문 웹', status: 'paid', paid: '2026.11.24', method: '카드', tools: ['Lovable'],
        log: [L('2026.11.24 14:02', D, PAID)] },
      { id: 'NL-1118-02', name: 'AI 일기 앱', status: 'prep', paid: '2026.11.18', prep: '2026.11.19', method: '간편결제', tools: ['Cursor'], info: { url: 'https://diary-demo.app', repo: 'github.com/demo/ai-diary', worry: '로그인과 결제 연동이 안전한지 궁금합니다.' },
        log: [L('2026.11.18 21:40', D, PAID), L('2026.11.19 10:15', D, SUBMIT)] },
      { id: 'NL-1103-01', name: '예약 관리 SaaS', status: 'done', paid: '2026.11.03', prep: '2026.11.04', done: '2026.11.10', method: '카드', tools: ['Claude Code'], info: { url: 'https://booking-demo.app', repo: 'github.com/demo/booking', worry: '사용자가 늘어도 괜찮을지 알고 싶습니다.' },
        report: { name: '예약관리SaaS_진단보고서.pdf', size: 2411724, at: '2026.11.10' },
        log: [L('2026.11.03 09:20', D, PAID), L('2026.11.04 11:05', D, SUBMIT), L('2026.11.10 17:30', 'admin@novalink.kr', '보고서 전달 (예약관리SaaS_진단보고서.pdf, 2.3MB)')] },
    ],
  },
});

const load = (): DemoState => {
  try {
    return JSON.parse(localStorage.getItem(KEY)!) || seed();
  } catch (e) {
    return seed();
  }
};

/** 전체 데모 데이터. 고친 뒤 save() 호출 */
export const S: DemoState = load();

export const save = (): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {}
};

/** 처리 기록 남기기 (누가 언제 무엇을). 실서비스는 서버가 시각·처리자를 정해 바꿀 수 없게 저장 */
export const logTo = (p: Project, what: string, by = S.session || '시스템'): void => {
  const d = new Date();
  const at = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  (p.log ||= []).push({ at, by, what });
};

/** 로그인한 회원 (없으면 undefined) */
export const me = (): User | undefined => S.users.find(u => u.email === S.session);

/** 로그인한 회원의 프로젝트 목록 */
export const myProjects = (): Project[] => S.projects[S.session!] || (S.projects[S.session!] = []);
