// 개발용 샘플 데이터 (파일 DB 에만). 데모 계정: demo@novalink.kr / demo1234!, 관리자: admin@novalink.kr / admin1234!
// 실서비스(Firestore)에서는 돌지 않아요.
import { config } from './config.ts';
import { db } from './db.ts';
import { hashPassword } from './auth.ts';
import { stamp, today, addDays } from './days.ts';
import { PAID, SUBMIT } from './orders.ts';
import type { OrderDoc } from './types.ts';

if (config.db !== 'file') throw new Error('샘플 데이터는 개발용 파일 DB 에만 넣어요');

const D = 'demo@novalink.kr';
const t = today();
await db.put('users', D, { email: D, name: '김데모', phone: '010-1234-5678', pw: await hashPassword('demo1234!'), marketing: false, createdAt: stamp() });
await db.put('users', 'admin@novalink.kr', { email: 'admin@novalink.kr', name: '관리자', phone: '010-0000-0000', pw: await hashPassword('admin1234!'), marketing: false, createdAt: stamp() });

const base = { email: D, amount: 121000, method: '카드', tax: '없음', worries: [] as string[], applicant: { name: '김데모', email: D, phone: '010-1234-5678' } };
const L = (day: string, by: string, what: string) => ({ at: day + ' 10:00', by, what });
const orders: OrderDoc[] = [
  { ...base, id: 'NL-DEMO-PAID01', name: '동네 카페 주문 웹', status: 'paid', tools: ['Lovable'], stage: '지인끼리 사용', svcUrl: 'https://cafe-order.lovable.app', worries: ['해킹·개인정보 유출'], createdAt: addDays(t, -1), paid: addDays(t, -1), tid: 'MOCK', log: [L(addDays(t, -1), D, PAID)] },
  { ...base, id: 'NL-DEMO-PREP01', name: 'AI 일기 앱', status: 'prep', tools: ['Cursor'], stage: '아직 공개 전', svcUrl: 'https://diary-demo.app', worries: ['해킹·개인정보 유출', '이대로 공개·판매해도 되는지'], note: '로그인과 결제 연동이 안전한지 궁금합니다.', createdAt: addDays(t, -4), paid: addDays(t, -4), prep: addDays(t, -3), tid: 'MOCK',
    info: { code: 'git', repo: 'github.com/demo/ai-diary', url: 'https://diary-demo.app', db: 'supabase', dbText: '{"tables": [{"table": "diaries", "rls": true}], "policies": []}' },
    log: [L(addDays(t, -4), D, PAID), L(addDays(t, -3), D, SUBMIT)] },
];
for (const o of orders) await db.put('orders', o.id, o);
console.log(`샘플 넣음: 회원 2명, 신청 ${orders.length}건 (${config.dataDir})`);
