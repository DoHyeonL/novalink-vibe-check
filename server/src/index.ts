// 서버 시작: API + 자동 파기 작업
import './google-dns.ts'; // Google API 주소 찾기를 국내 경로로 (firebase-admin 보다 먼저)
import { serve } from '@hono/node-server';
import { app } from './app.ts';
import { config } from './config.ts';
import { runPurge, sealOldOrders } from './orders.ts';
import { alertError } from './mail.ts';
import { cleanExpired } from './auth.ts';
import { runBackup } from './backup.ts';
import { hooks } from './db.ts';
import { syncSheet } from './sheet.ts';

/* 주문이 저장될 때마다 구글 시트 「바이브코딩 진단」 탭의 그 줄을 고침 (sheet.ts, SHEET_ID 가 있을 때만) */
hooks.orderSaved = syncSheet;

/* 입금 기한 취소·자료 파기 (orders.ts runPurge)
   켜질 때 + 하루마다: 전체를 읽어 자료 파기까지 → 이어서 백업(파기한 자료가 백업에 들어가지 않게 파기 뒤에)
   한 시간마다: 입금 대기·결제창 신청만 골라 읽어 기한 취소 */
const purgeNow = (daily: boolean) =>
  runPurge(Date.now(), daily)
    .then(n => n && console.log(`[파기] 진단 자료 ${n}건 자동 파기`))
    .catch(e => alertError('자동 파기', e));
const dailyNow = () =>
  purgeNow(true).then(() =>
    runBackup()
      .then(r => console.log(`[백업] ${r.key} · 회원 ${r.users} · 신청 ${r.orders}`))
      .catch(e => alertError('백업', e)),
  );
// 암호화 전에 저장된 값부터 바꾼 뒤 (백업에 그대로 남지 않게) 하루 작업
sealOldOrders()
  .then(n => n && console.log(`[암호화] 예전에 저장된 환불 계좌·점검용 계정 ${n}건을 암호화했어요`))
  .catch(e => alertError('예전 값 암호화', e))
  .then(dailyNow);
setInterval(() => purgeNow(false), 3600_000).unref();
setInterval(dailyNow, 86400_000).unref();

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
