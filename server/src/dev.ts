// 개발 실행 입구 (npm run dev · npm run seed). NODE_ENV 를 development 로 정한 뒤 서버나 샘플 넣기를 켜요.
// 서버는 NODE_ENV 가 development·test 가 아니면 실서비스로 보고 mock 결제·기본 관리자를 막아요(config.ts).
import { readFile } from 'node:fs/promises';
// 설정을 읽기 전에 정해야 해서 import 를 나중에(동적으로) 해요.
process.env.NODE_ENV ||= 'development';
// .env 에서 간편 로그인 키만 읽음 (전부 읽으면 개발 중에 실제 DB·메일·결제 키가 쓰여요)
const env = await readFile(new URL('../.env', import.meta.url), 'utf8').catch(() => '');
for (const [, k, v] of env.matchAll(/^((?:KAKAO|NAVER)_LOGIN_(?:KEY|SECRET|SCOPE|SOON))=(.*)$/gm)) process.env[k] ??= v.trim();
await import(process.argv[2] === 'seed' ? './seed.ts' : './index.ts');
export {};
