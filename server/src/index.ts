// 서버 시작: API + 자동 파기 작업
import { serve } from '@hono/node-server';
import { app } from './app.ts';
import { config } from './config.ts';
import { runPurge } from './orders.ts';
import { alertError } from './mail.ts';

/* 진단 자료 자동 파기: 켜질 때 한 번 + 한 시간마다 (기한이 된 것만 지움) */
const purgeNow = () =>
  runPurge()
    .then(n => n && console.log(`[파기] 진단 자료 ${n}건 자동 파기`))
    .catch(e => alertError('자동 파기', e));
purgeNow();
setInterval(purgeNow, 3600_000).unref();

process.on('unhandledRejection', e => alertError('처리되지 않은 오류', e));

serve({ fetch: app.fetch, port: config.port, hostname: '127.0.0.1' }, i =>
  console.log(`진단 서버: http://127.0.0.1:${i.port} (DB: ${config.db}, 결제: ${config.nicepay.mode})`),
);
