// 데모 데이터 저장소 (브라우저 localStorage)
// 실서비스에서는 이 파일이 서버 API 호출로 바뀌어요. 회원 정보·세션을 localStorage에 두면 안 돼요.
import type { DemoState, Project, User } from './types';
import { parseDay, fmtDay, today, stampAt } from './util';
import { CANCEL_EXPIRED } from './data';

const KEY = 'novalink-demo-v7'; // 데이터 모양이 바뀌면 숫자를 올려 새 샘플로 시작

/** 처리 기록 문구 (결제·자료 제출은 고객 쪽 화면에서도 같은 문구로 남김) */
export const PAID = '결제 완료 (환불 규정·진단 시작 후 환불 불가 안내에 동의)';
/** 무통장입금: 신청 때 / 관리자가 통장에서 입금을 확인했을 때 */
export const BANK_APPLY = (due: string, depositor: string) => `무통장입금 신청 (입금자명 ${depositor}, 입금 기한 ${due}, 환불 규정·진단 시작 후 환불 불가 안내에 동의)`;
export const BANK_OK = '입금 확인 → 결제 완료';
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
      // 무통장입금 신청 샘플: 입금 기한은 샘플을 만든 날부터 3일 (지나면 자동 취소)
      { id: 'NL-1204-04', name: '중고 거래 커뮤니티', status: 'wait', paid: today(), method: '계좌이체', tax: '현금영수증', taxInfo: { phone: '010-1234-5678' }, bank: { depositor: '김데모', due: stampAt(Date.now() + 5 * 86400000) }, tools: ['Bolt'], stage: '아직 공개 전', worries: ['해킹·개인정보 유출'],
        log: [L(today() + ' 10:00', D, BANK_APPLY(stampAt(Date.now() + 5 * 86400000), '김데모'))] },
      { id: 'NL-1124-03', name: '동네 카페 주문 웹', status: 'paid', paid: '2026.11.24', method: '카드', tools: ['Lovable'], stage: '지인끼리 사용', worries: ['해킹·개인정보 유출'], svcUrl: 'https://cafe-order.lovable.app',
        log: [L('2026.11.24 14:02', D, PAID)] },
      { id: 'NL-1118-02', name: 'AI 일기 앱', status: 'prep', paid: '2026.11.18', prep: '2026.11.19', method: '간편결제', tools: ['Cursor'], stage: '아직 공개 전', worries: ['해킹·개인정보 유출', '이대로 공개·판매해도 되는지'], svcUrl: 'https://diary-demo.app', note: '로그인과 결제 연동이 안전한지 궁금합니다.',
        info: { repo: 'https://github.com/demo/ai-diary', url: 'https://diary-demo.app', db: 'supabase', dbText: '{"tables": [{"table": "diaries", "rls": true}], "policies": []}', accounts: '계정1: test1@diary-demo.app / 점검용 비밀번호\n계정2: test2@diary-demo.app / 점검용 비밀번호' },
        log: [L('2026.11.18 21:40', D, PAID), L('2026.11.19 10:15', D, SUBMIT)] },
      { id: 'NL-1103-01', name: '예약 관리 SaaS', status: 'done', paid: '2026.11.03', prep: '2026.11.04', done: '2026.11.10', method: '카드', tools: ['Claude·Claude Code'], stage: '유료 판매 중', worries: ['사용자가 늘면 멈춤'], svcUrl: 'https://booking-demo.app',
        info: { zip: { name: 'booking.zip', size: 8388608 }, url: 'https://booking-demo.app', db: 'no' },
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

/** 진단 자료 파기 기한: 보고서 전달 후 180일 (약관 제8조, 개인정보처리방침 2조) */
export const PURGE_DAYS = 180;
export const purgeDue = (p: Project): string => {
  const d = parseDay(p.done!);
  d.setDate(d.getDate() + PURGE_DAYS);
  return fmtDay(d);
};

/*
 * 자동 파기: 기한이 된 진단 자료(제출 정보·받은 파일)를 사람 손 없이 지우고 기록을 남겨요.
 * 데모는 사이트를 열 때 한 번 돌고, 실서비스는 서버가 매일 한 번(예: 새벽 4시) 돌려요:
 *   S3 의 zip 삭제(S3 수명 주기 규칙으로 한 번 더 막기) → DB 의 제출 정보 삭제 → 처리 기록 (고객에게 따로 알리지 않음. 권한 회수 방법은 보고서 전달 메일에 넣음)
 */
/** 진단 자료 파기: 제출 자료 + 신청 때 받은 서비스 주소·설명·따로 알려 준 점 (주문·결제 기록은 남김) */
export const purgeInfo = (p: Project): void => {
  p.info = undefined;
  p.svcUrl = p.desc = p.note = undefined;
};

export const autoPurge = (): void => {
  const t = today();
  let changed = false;
  // 입금 기한(그날 자정)이 지난 무통장입금 신청은 자동 취소 (실서비스: 서버가 한 시간마다)
  for (const ps of Object.values(S.projects))
    for (const p of ps)
      if (p.status === 'wait' && !p.cancel && p.bank && p.bank.due < stampAt()) {
        p.cancel = { at: t, why: CANCEL_EXPIRED };
        logTo(p, CANCEL_EXPIRED + ` (기한 ${p.bank.due})`, '시스템');
        changed = true;
      }
  for (const ps of Object.values(S.projects))
    for (const p of ps)
      if (p.status === 'done' && !p.purged && !p.refund && purgeDue(p) <= t) {
        purgeInfo(p);
        p.purged = t;
        logTo(p, `진단 자료 자동 파기 (기한 ${purgeDue(p)}, 받은 파일·접근 정보 삭제)`, '시스템');
        changed = true;
      }
  if (changed) save();
};
