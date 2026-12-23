// 관리자 계정 만들기 (사람이 서버에서 직접 실행). 사이트 가입으로는 관리자 주소를 쓸 수 없어서 여기서만 만들어요.
//   1) .env 의 ADMIN_EMAILS 에 주소를 먼저 넣고
//   2) 서버에서:  node --env-file=.env dist/makeAdmin.js admin@example.com "이름" 010-1234-5678
// 임시 비밀번호를 화면에 한 번만 보여 줘요. 로그인한 뒤 회원 정보에서 바로 바꿔 주세요.
import { randomInt } from 'node:crypto';
import { checkEmail, checkName, checkPhone } from '../../shared/validate.ts';
import { config } from './config.ts';
import { db } from './db.ts';
import { hashPassword } from './auth.ts';
import { stamp } from './days.ts';

const stop = (m: string): never => { console.error(m); process.exit(1); };
const [mail = '', nameIn = '', tel = ''] = process.argv.slice(2);
const email = checkEmail(mail), name = checkName(nameIn), phone = checkPhone(tel);
if (!email.ok || !name.ok || !phone.ok) {
  stop('사용법: node --env-file=.env dist/makeAdmin.js <이메일> "<이름>" <휴대폰>\n' + [email, name, phone].map(r => (r.ok ? '' : r.msg)).filter(Boolean).join('\n'));
} else {
  if (!config.adminEmails.includes(email.value)) stop(`${email.value} 이 ADMIN_EMAILS 에 없어요. .env 에 먼저 넣어 주세요.`);
  const ABC = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pw = Array.from({ length: 16 }, () => ABC[randomInt(ABC.length)]).join('') + '-7a';
  const made = await db.create('users', email.value, { email: email.value, name: name.value, phone: phone.value, pw: await hashPassword(pw), marketing: false, createdAt: stamp() });
  if (!made) stop(`${email.value} 계정이 이미 있어요. 바꾸지 않았어요.`);
  console.log(`관리자 계정을 만들었어요: ${email.value}\n임시 비밀번호: ${pw}\n로그인한 뒤 회원 정보에서 비밀번호를 바꿔 주세요.`);
  process.exit(0);
}
