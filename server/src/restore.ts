// 백업 되살리기 (사람이 직접 실행, 서버 프로그램과 따로).
//   서버에서:  node --env-file=.env dist/restore.js backups/2026-12-09.json.gz          → 건수만 보여 줌
//              node --env-file=.env dist/restore.js backups/2026-12-09.json.gz --apply  → 실제로 넣기
//   S3 키(backups/…) 대신 내려받은 파일 경로를 줘도 돼요.
// 같은 id 는 백업 값으로 덮어써요. 백업 뒤에 생긴 신청·가입은 그대로 남아요(지우지 않음).
// 넣기 전에 지금 DB 를 먼저 백업해 둬요(되살리기가 잘못돼도 돌아갈 수 있게).
import { readFile } from 'node:fs/promises';
import { files } from './files.ts';
import { readBackup, restore, runBackup } from './backup.ts';
import { sealOldOrders } from './orders.ts';

const [src, flag] = process.argv.slice(2);
if (!src) {
  console.log('사용법: restore.js <백업 파일 경로 또는 backups/날짜.json.gz> [--apply]');
  process.exit(1);
}
const data = src.startsWith('backups/') ? await files.get(src) : await readFile(src);
if (!data) throw new Error(`백업을 찾지 못했어요: ${src}`);
const b = readBackup(data);
const apply = flag === '--apply';
if (apply) {
  // 그날 백업 파일(되살릴 원본일 수 있음)을 덮지 않게 이름을 따로. backups/ 아래라 7일 뒤 같이 지워져요
  const now = await runBackup(Date.now(), `backups/before-restore-${Date.now()}.json.gz`);
  console.log(`되살리기 전 지금 상태를 먼저 백업했어요: ${now.key}`);
}
const r = await restore(b, apply);
if (apply) await sealOldOrders(); // 암호화 전 백업을 되살렸으면 바로 암호화
console.log(`${r.at} 백업 · 회원 ${r.users}명 · 신청 ${r.orders}건 ${apply ? '→ 넣었어요' : '(확인만. 넣으려면 --apply)'}`);
