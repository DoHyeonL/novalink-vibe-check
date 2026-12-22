// 실서비스 빌드(VITE_API=1)에서 demo.ts 대신 들어가는 빈 자리 (vite.config.ts alias).
// 체험판 코드·샘플 계정이 실서비스 JS 에 섞이지 않게 해요. store.ts 는 이 값을 쓰지 않아요
import type { Backend } from './backend';
export const demo = undefined as unknown as Backend;
