// API 한 곳에 모으기: 보안 헤더 → 다른 사이트 요청 차단 → 크기 제한 → 로그인 확인 → 각 기능
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { serveStatic } from '@hono/node-server/serve-static';
import { config, isTest } from './config.ts';
import { alertError } from './mail.ts';
import { db } from './db.ts';
import { files } from './files.ts';
import { ZIP_MAX_MB, ZIP_MAX_TEXT } from '../../shared/data.ts';
import { type Vars, loadUser, allow, clientIp } from './auth.ts';
import { signal } from './metaCapi.ts';
import { account } from './routes/account.ts';
import { social } from './routes/social.ts';
import { orders } from './routes/orders.ts';
import { admin } from './routes/admin.ts';

export const app = new Hono<{ Variables: Vars }>();

/* 보안 헤더 (HSTS·클릭재킹 막기·MIME 추측 금지 등은 Hono 기본값).
   화면(HTML)의 콘텐츠 보안 정책(CSP)은 화면을 내보내는 Apache 한 곳에서만 관리해요(deploy/apache-site.conf, CSP-BEGIN~END).
   이 서버는 API 만 답하니, API 응답에는 "아무것도 불러오지 않음 + 다른 사이트 안에 못 넣음"만 붙여요 */
const API_CSP = { defaultSrc: ["'none'"], frameAncestors: ["'none'"] };
// 보고서 PDF를 브라우저에서 열 때: default-src 'none' 이면 브라우저 PDF 보기가 막힐 수 있어
// 이 응답만 "다른 사이트 안에 못 넣음"만 남김 (secureHeaders 뒤에 덮어쓰도록 먼저 등록)
app.use('/api/orders/:id/report', async (c, next) => {
  await next();
  if (c.res.headers.get('Content-Type') === 'application/pdf') c.res.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
});
app.use('/api/*', secureHeaders({ contentSecurityPolicy: API_CSP }));
app.use('*', secureHeaders()); // 개발용 화면(SITE_DIST)에도 기본 보안 헤더는

/* 다른 사이트가 우리 고객의 로그인 쿠키로 몰래 요청을 보내지 못하게(CSRF):
   값을 바꾸는 요청은 우리 화면 주소에서 온 것만 받음. 나이스페이 결제 결과는 서버가 승인 API 로, 카카오 연결 해제 알림은 어드민 키로 따로 확인하니 예외 */
const FROM_OUTSIDE = ['/api/orders/pay/return', '/api/auth/kakao/unlinked'];
app.use('/api/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && !FROM_OUTSIDE.includes(c.req.path)) {
    const origin = c.req.header('origin');
    if (!origin || !config.siteOrigins.includes(origin)) return c.json({ error: '허용되지 않은 요청입니다.' }, 403);
  }
  await next();
});

/* 요청 크기: 보통 64KB까지. 자료 제출은 DB 구조 붙여넣기(20만 자)가 있어 1MB, 보고서와 ZIP 은 S3 로 바로 올라가 여기를 안 거침,
   로컬 업로드(개발 전용, S3 대신)는 그 라우트에서 ZIP 한도까지 */
app.use('/api/*', async (c, next) => {
  if (c.req.path === '/api/files/local-upload') return next();
  const maxSize = /^\/api\/orders\/[^/]+\/submit$/.test(c.req.path) ? 1024 * 1024 : 64 * 1024;
  return bodyLimit({ maxSize, onError: cc => cc.json({ error: '요청이 너무 큽니다.' }, 413) })(c, next);
});

/* 광고 픽셀을 서버로 한 번 더 (metaCapi.ts). 자주 오는 요청이라 아래 요청 횟수·로그인 확인(DB 읽기)보다 먼저 끝냄, 횟수 제한은 따로.
   주소에 track·pixel 같은 말을 쓰면 광고 차단 앱이 이것까지 막아서 signal 로 */
app.post('/api/signal', signal);

/* IP 하나가 5분에 config.apiPerIp 번까지 (로그인 확인보다 먼저 → 넘은 요청은 DB 를 읽지 않음) */
app.use('/api/*', async (c, next) => {
  if (config.apiPerIp && !allow('api:' + clientIp(c), config.apiPerIp, 300_000))
    return c.json({ error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' }, 429);
  await next();
});

app.use('/api/*', loadUser);
app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store'); // 개인 정보가 담긴 응답을 브라우저·중간 서버가 저장하지 않게
});

app.route('/api/auth', account);
app.route('/api/auth', social);
app.route('/api/orders', orders);
app.route('/api/admin', admin);

/* 개발·테스트 전용: S3 대신 우리 서버가 업로드 양식을 받아 로컬 폴더에 저장 (S3 를 쓰면 이 주소는 없음).
   서버가 서명한 양식만 받고, 파일 위치·최대 크기도 양식 그대로 → 화면 코드는 S3 와 똑같이 씀 */
if (!files.s3Origin) {
  const tooBig = { error: `${ZIP_MAX_TEXT}까지 올릴 수 있습니다.` };
  app.post('/api/files/local-upload', bodyLimit({ maxSize: (ZIP_MAX_MB + 1) * 1048576, onError: c => c.json(tooBig, 413) }), async c => {
    const f = await c.req.parseBody();
    const form = files.checkLocalForm({ key: String(f.key ?? ''), max: String(f.max ?? ''), exp: String(f.exp ?? ''), sig: String(f.sig ?? '') });
    if (!form) return c.json({ error: '업로드 양식이 맞지 않습니다. 다시 시도해 주세요.' }, 403);
    const file = f.file;
    if (!(file instanceof File) || !file.size) return c.json({ error: '파일을 골라 주세요.' }, 400);
    if (file.size > form.max) return c.json(tooBig, 413);
    await files.put(form.key, new Uint8Array(await file.arrayBuffer()));
    return c.body(null, 204);
  });
}
/* 살아 있는지 확인 (외부 감시 서비스가 5분마다 부름). DB 까지 닿는지 보고, 안 되면 503 → 감시 서비스가 운영자에게 알림 */
// 정상 결과는 30초 기억: 여러 번 불러도 DB 는 30초에 한 번만 읽음 (실패는 기억하지 않고 매번 다시 확인)
let healthyUntil = 0;
app.get('/api/health', async c => {
  if (Date.now() < healthyUntil) return c.json({ ok: true });
  try {
    // 없는 회원 id 하나를 읽어 봄. __health__ 처럼 밑줄 두 개로 감싼 id 는 Firestore 예약어라 항상 오류 → 늘 503 이었음(12.08 고침)
    await Promise.race([db.get('users', 'health-check'), new Promise((_, no) => setTimeout(() => no(new Error('DB 응답 없음')), 5000))]);
    healthyUntil = Date.now() + 30_000;
    return c.json({ ok: true });
  } catch (e) {
    void alertError('상태 확인(DB)', e); // 기다리지 않음 (감시 서비스에 바로 503)
    return c.json({ ok: false }, 503);
  }
});
if (isTest) app.get('/api/_test/boom', () => { throw new Error('테스트 오류'); });

app.notFound(c => (c.req.path.startsWith('/api/') ? c.json({ error: '없는 주소입니다.' }, 404) : c.text('Not Found', 404)));

/* 오류: 고객에게는 내부 내용 없이 한 문장, 운영자에게는 메일 */
app.onError(async (err, c) => {
  void alertError(`${c.req.method} ${c.req.path}`, err); // 기다리지 않음 (고객은 바로 오류 문구를 봄)
  return c.json({ error: '잠시 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.' }, 500);
});

/* 빌드한 화면을 같이 내보낼 때 (한 주소에서 화면 + API → 쿠키·CORS 걱정 없음) */
if (config.siteDist) {
  app.use('/*', serveStatic({ root: config.siteDist }));
  app.get('*', serveStatic({ path: `${config.siteDist}/index.html` }));
}
