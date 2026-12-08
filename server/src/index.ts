// 서버 시작: API + 자동 파기 작업
import './onlyOne.ts'; // 맨 먼저: 서버가 이미 돌고 있으면 여기서 멈춤
import { serve } from '@hono/node-server';
import { app } from './app.ts';
import { config } from './config.ts';
import { runPurge } from './orders.ts';
import { alertError } from './mail.ts';
import { cleanExpired } from './auth.ts';

/* 입금 기한 취소·자료 파기 (orders.ts runPurge)
   켜질 때 + 하루마다: 전체를 읽어 자료 파기까지 / 한 시간마다: 입금 대기·결제창 신청만 골라 읽어 기한 취소 */
const purgeNow = (daily: boolean) =>
  runPurge(Date.now(), daily)
    .then(n => n && console.log(`[파기] 진단 자료 ${n}건 자동 파기`))
    .catch(e => alertError('자동 파기', e));
purgeNow(true);
setInterval(() => purgeNow(false), 3600_000).unref();
setInterval(() => purgeNow(true), 86400_000).unref();

/* 만료된 로그인·인증번호 정리: 켜질 때 한 번 + 하루마다 */
const cleanNow = () => cleanExpired().catch(e => alertError('만료 세션 정리', e));
cleanNow();
setInterval(cleanNow, 86400_000).unref();

process.on('unhandledRejection', e => alertError('처리되지 않은 오류', e));
/* 서버가 죽을 만큼의 오류: 운영자에게 메일을 보낸 뒤 끝내요. 이상한 상태로 계속 돌지 않게 하고,
   pm2 가 바로 다시 켜요(서버에서 pm2 로 실행. 다시 켜지지 않고 멈춰 있으면 외부 감시가 /api/health 로 알아챔) */
process.on('uncaughtException', e => {
  alertError('서버 중단 오류', e).finally(() => process.exit(1));
  setTimeout(() => process.exit(1), 10_000).unref(); // 메일이 늦어도 10초 뒤엔 끝냄
});

serve({ fetch: app.fetch, port: config.port, hostname: '127.0.0.1' }, i =>
  console.log(`진단 서버: http://127.0.0.1:${i.port} (DB: ${config.db}, 결제: ${config.nicepay.mode})`),
);
