// 서버는 하나만 돌아야 해요. 이 프로세스 메모리에만 있는 것들이 있어서예요:
//   - 주문번호마다 줄 세우기(orders.ts oneAtATime): 둘이면 환불·결제 처리가 두 번 될 수 있음
//   - 시도 횟수 제한(auth.ts allow): 둘이면 제한이 서버 수만큼 느슨해짐
//   - 오류 메일 중복 막기(mail.ts)
// pm2 를 cluster 모드나 instances 2 이상으로 켜면 같은 포트를 나눠 쓰며 둘 이상이 떠요(포트 충돌도 안 남).
// 그래서 켤 때 dataDir/server.pid 를 잡고, 살아 있는 다른 서버가 잡고 있으면 켜지지 않게 막아요.
// 정말 여러 대로 늘려야 할 때는 위 세 가지를 DB(Firestore 트랜잭션 등)로 옮긴 뒤 이 파일을 지워요.
import { mkdirSync, openSync, writeSync, closeSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';

const file = path.join(config.dataDir, 'server.pid');
mkdirSync(config.dataDir, { recursive: true });

const alive = (pid: number) => {
  try {
    process.kill(pid, 0); // 신호는 안 보내고 살아 있는지만 확인
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'; // 있는데 권한만 없음 = 살아 있음
  }
};

try {
  const fd = openSync(file, 'wx'); // 없을 때만 만들기 (둘이 동시에 켜져도 하나만 성공)
  writeSync(fd, String(process.pid));
  closeSync(fd);
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
  const pid = Number(readFileSync(file, 'utf8'));
  if (pid && pid !== process.pid && alive(pid))
    throw new Error(`서버가 이미 돌고 있어요(pid ${pid}). 서버는 하나만 켜요 — pm2 는 fork 모드, instances 1 로 (이유: server/src/onlyOne.ts)`);
  writeFileSync(file, String(process.pid)); // 꺼진 서버가 남긴 파일 → 넘겨받음
}

process.on('exit', () => {
  try {
    if (readFileSync(file, 'utf8') === String(process.pid)) rmSync(file);
  } catch {}
});
