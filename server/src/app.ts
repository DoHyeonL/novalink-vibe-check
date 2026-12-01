// API 한 곳에 모으기: 보안 헤더 → 다른 사이트 요청 차단 → 크기 제한 → 로그인 확인 → 각 기능
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { serveStatic } from '@hono/node-server/serve-static';
import { config, isTest } from './config.ts';
import { alertError } from './mail.ts';
import { type Vars, loadUser } from './auth.ts';
import { account } from './routes/account.ts';
import { orders } from './routes/orders.ts';
import { admin } from './routes/admin.ts';

export const app = new Hono<{ Variables: Vars }>();

app.use('*', secureHeaders());

/* 다른 사이트가 우리 고객의 로그인 쿠키로 몰래 요청을 보내지 못하게(CSRF):
   값을 바꾸는 요청은 우리 화면 주소에서 온 것만 받음. 나이스페이 결제 결과는 서버가 승인 API 로 따로 확인하니 예외 */
app.use('/api/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && c.req.path !== '/api/orders/pay/return') {
    const origin = c.req.header('origin');
    if (!origin || !config.siteOrigins.includes(origin)) return c.json({ error: '허용되지 않은 요청입니다.' }, 403);
  }
  await next();
});

/* 요청 크기: 보통 64KB까지 (보고서 올리기만 관리자 라우트에서 20MB) */
app.use('/api/*', async (c, next) =>
  /\/api\/admin\/orders\/[^/]+\/report$/.test(c.req.path) ? next() : bodyLimit({ maxSize: 64 * 1024, onError: cc => cc.json({ error: '요청이 너무 큽니다.' }, 413) })(c, next),
);

app.use('/api/*', loadUser);
app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store'); // 개인 정보가 담긴 응답을 브라우저·중간 서버가 저장하지 않게
});

app.route('/api/auth', account);
app.route('/api/orders', orders);
app.route('/api/admin', admin);
app.get('/api/health', c => c.json({ ok: true }));
if (isTest) app.get('/api/_test/boom', () => { throw new Error('테스트 오류'); });

app.notFound(c => (c.req.path.startsWith('/api/') ? c.json({ error: '없는 주소입니다.' }, 404) : c.text('Not Found', 404)));

/* 오류: 고객에게는 내부 내용 없이 한 문장, 운영자에게는 메일 */
app.onError(async (err, c) => {
  await alertError(`${c.req.method} ${c.req.path}`, err);
  return c.json({ error: '잠시 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.' }, 500);
});

/* 빌드한 화면을 같이 내보낼 때 (한 주소에서 화면 + API → 쿠키·CORS 걱정 없음) */
if (config.siteDist) {
  app.use('/*', serveStatic({ root: config.siteDist }));
  app.get('*', serveStatic({ path: `${config.siteDist}/index.html` }));
}
