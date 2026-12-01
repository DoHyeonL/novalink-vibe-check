// 데모 데이터 저장소 (브라우저 localStorage)
// 실서비스에서는 이 파일이 서버 API 호출로 바뀌어요. 회원 정보·세션을 localStorage에 두면 안 돼요.
import type { DemoState, Project, User } from './types';

const KEY = 'novalink-demo-v2';

const seed = (): DemoState => ({
  users: [{ email: 'demo@novalink.kr', pw: 'demo1234', name: '김데모', phone: '010-1234-5678' }],
  session: null,
  projects: {
    'demo@novalink.kr': [
      { id: 'NL-1124-03', name: '동네 카페 주문 웹', status: 'paid', paid: '2026.11.24', method: '카드', tools: ['Lovable'] },
      { id: 'NL-1118-02', name: 'AI 일기 앱', status: 'prep', paid: '2026.11.18', prep: '2026.11.19', method: '간편결제', tools: ['Cursor'], info: { url: 'https://diary-demo.app', repo: 'github.com/demo/ai-diary', worry: '로그인과 결제 연동이 안전한지 궁금합니다.' } },
      { id: 'NL-1103-01', name: '예약 관리 SaaS', status: 'done', paid: '2026.11.03', prep: '2026.11.04', done: '2026.11.10', method: '카드', tools: ['Claude Code'], info: { url: 'https://booking-demo.app', repo: 'github.com/demo/booking', worry: '사용자가 늘어도 괜찮을지 알고 싶습니다.' } },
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

/** 로그인한 회원 (없으면 undefined) */
export const me = (): User | undefined => S.users.find(u => u.email === S.session);

/** 로그인한 회원의 프로젝트 목록 */
export const myProjects = (): Project[] => S.projects[S.session!] || (S.projects[S.session!] = []);
