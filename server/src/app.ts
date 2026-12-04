// API 한 곳에 모으기: 보안 헤더 → 다른 사이트 요청 차단 → 크기 제한 → 로그인 확인 → 각 기능
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { serveStatic } from '@hono/node-server/serve-static';
import { config, isTest } from './config.ts';
import { alertError } from './mail.ts';
import { db } from './db.ts';
import { files } from './files.ts';
import { ZIP_MAX_MB, ZIP_MAX_TEXT } from '../../site/src/data.ts';
import { type Vars, loadUser } from './auth.ts';
import { account } from './routes/account.ts';
import { orders } from './routes/orders.ts';
import { admin } from './routes/admin.ts';

export const app = new Hono<{ Variables: Vars }>();

/* 보안 헤더 (HSTS·클릭재킹 막기·MIME 추측 금지 등은 Hono 기본값) + 콘텐츠 보안 정책(CSP):
   화면이 우리 주소의 파일만 불러오게 해서, 혹시 글 속에 스크립트가 끼어들어도 실행되지 않게 */
// 보고서 PDF를 브라우저에서 열 때: 화면용 CSP(object-src 'none')가 붙으면 브라우저 PDF 보기가 막힐 수 있어
// 이 응답만 "다른 사이트 안에 못 넣음"만 남김 (secureHeaders 뒤에 덮어쓰도록 먼저 등록)
app.use('/api/orders/:id/report', async (c, next) => {
  await next();
  if (c.res.headers.get('Content-Type') === 'application/pdf') c.res.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
});
app.use('*', secureHeaders({ contentSecurityPolicy: csp() }));

function csp() {
  // index.html 머리의 작은 인라인 스크립트(#주소 깜빡임 방지)만 해시로 허용
  let inline: string[] = [];
  if (config.siteDist) {
    const html = readFileSync(path.join(config.siteDist, 'index.html'), 'utf8');
    inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  }
  const NICEPAY = 'https://*.nicepay.co.kr'; // 결제창 (샌드박스 연결 때 실제로 불러오는 주소 다시 확인)
  return {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", ...inline, NICEPAY],
    styleSrc: ["'self'", "'unsafe-inline'"], // 마크업의 style="…" 속성 때문
    imgSrc: ["'self'", 'data:'],
    fontSrc: ["'self'"],
    connectSrc: ["'self'", ...(files.s3Origin ? [files.s3Origin] : [])], // 고객 ZIP은 브라우저가 S3로 바로 올림
    frameSrc: [NICEPAY],
    formAction: ["'self'", NICEPAY],
    frameAncestors: ["'none'"],
    baseUri: ["'self'"],
    objectSrc: ["'none'"],
  };
}

/* 다른 사이트가 우리 고객의 로그인 쿠키로 몰래 요청을 보내지 못하게(CSRF):
   값을 바꾸는 요청은 우리 화면 주소에서 온 것만 받음. 나이스페이 결제 결과는 서버가 승인 API 로 따로 확인하니 예외 */
app.use('/api/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && c.req.path !== '/api/orders/pay/return') {
    const origin = c.req.header('origin');
    if (!origin || !config.siteOrigins.includes(origin)) return c.json({ error: '허용되지 않은 요청입니다.' }, 403);
  }
  await next();
});

/* 요청 크기: 보통 64KB까지. 자료 제출은 DB 구조 붙여넣기(20만 자)가 있어 1MB, 보고서 올리기는 관리자 라우트에서 20MB,
   로컬 업로드(개발 전용, S3 대신)는 그 라우트에서 ZIP 한도까지 */
app.use('/api/*', async (c, next) => {
  if (/\/api\/admin\/orders\/[^/]+\/report$/.test(c.req.path) || c.req.path === '/api/files/local-upload') return next();
  const maxSize = /^\/api\/orders\/[^/]+\/submit$/.test(c.req.path) ? 1024 * 1024 : 64 * 1024;
  return bodyLimit({ maxSize, onError: cc => cc.json({ error: '요청이 너무 큽니다.' }, 413) })(c, next);
});

app.use('/api/*', loadUser);
app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store'); // 개인 정보가 담긴 응답을 브라우저·중간 서버가 저장하지 않게
});

app.route('/api/auth', account);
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
app.get('/api/health', async c => {
  try {
    await Promise.race([db.get('users', '__health__'), new Promise((_, no) => setTimeout(() => no(new Error('DB 응답 없음')), 5000))]);
    return c.json({ ok: true });
  } catch (e) {
    await alertError('상태 확인(DB)', e);
    return c.json({ ok: false }, 503);
  }
});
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
