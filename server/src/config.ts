// 설정은 전부 환경 변수에서 읽어요. 비밀 값(키)은 코드·레포에 두지 않아요 (.env.example 참고).
import path from 'node:path';

const env = process.env;
const list = (v: string | undefined) => (v || '').split(',').map(s => s.trim()).filter(Boolean);

export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';

export const config = {
  port: Number(env.PORT || 8787),
  /** 개발용 파일 DB·첨부 파일 위치 (실서비스 DB는 Firestore) */
  dataDir: path.resolve(env.DATA_DIR || '.data'),
  /** file: 로컬 파일(개발·테스트) / firestore: 실서비스 */
  db: (env.DB || 'file') as 'file' | 'firestore',
  /** 화면 주소. 이 주소에서 온 요청만 받아요(다른 사이트가 몰래 보내는 요청 차단) */
  siteOrigins: list(env.SITE_ORIGIN || 'http://localhost:5173'),
  /** 결제 후 돌아갈 화면 주소 */
  publicUrl: env.PUBLIC_URL || 'http://localhost:5173',
  /** 로그인 쿠키를 HTTPS에서만 보냄 (실서비스는 반드시 true) */
  cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProd,
  /** 프록시(Apache 등) 뒤에 있을 때 X-Forwarded-For 를 믿을지 */
  trustProxy: env.TRUST_PROXY === 'true',
  /** 관리자 이메일. 관리자 여부는 서버가 이 목록으로만 정해요 */
  adminEmails: list(env.ADMIN_EMAILS || (isProd ? '' : 'admin@novalink.kr')).map(s => s.toLowerCase()),
  /** 금액은 서버가 정해요. 화면에서 온 금액은 믿지 않아요 */
  price: { supply: 110000, vat: 11000, total: 121000 },
  goodsName: '바이브코딩 출시 전 진단',
  mail: {
    resendKey: env.RESEND_API_KEY || '',
    from: env.MAIL_FROM || '노바링크 <no-reply@novalink.co.kr>',
    /** 고객이 답장하면 받는 곳 (보내는 주소 no-reply 대신 회사 메일로) */
    replyTo: env.MAIL_REPLY_TO || 'connect@novalink.co.kr',
    /** 문의·새 결제·자료 제출 알림을 받을 주소 */
    staff: env.STAFF_EMAIL || 'connect@novalink.co.kr',
    /** 서버 오류 알림을 받을 주소 */
    alert: env.ALERT_EMAIL || env.STAFF_EMAIL || 'connect@novalink.co.kr',
  },
  nicepay: {
    /** mock: 결제 없이 통과(개발 전용) / sandbox / live */
    mode: (env.NICEPAY_MODE || (isProd ? 'live' : 'mock')) as 'mock' | 'sandbox' | 'live',
    clientId: env.NICEPAY_CLIENT_ID || '',
    secretKey: env.NICEPAY_SECRET_KEY || '',
  },
  /** 파일 저장소: AWS S3 (서울, 비공개 버킷). 비어 있으면 로컬 폴더(dataDir/files) — 개발·테스트 전용 */
  s3: {
    bucket: env.S3_BUCKET || '',
    region: env.S3_REGION || 'ap-northeast-2',
    keyId: env.S3_ACCESS_KEY_ID || '',
    secret: env.S3_SECRET_ACCESS_KEY || '',
  },
  /** 빌드한 화면(site/dist)을 이 서버가 같이 내보낼 때 그 폴더 */
  siteDist: env.SITE_DIST || '',
};

if (isProd && config.nicepay.mode === 'mock') throw new Error('실서비스에서 NICEPAY_MODE=mock 은 쓸 수 없어요');
if (isProd && !(config.s3.bucket && config.s3.keyId && config.s3.secret)) throw new Error('실서비스에서는 S3 설정(S3_BUCKET·S3_ACCESS_KEY_ID·S3_SECRET_ACCESS_KEY)이 필요해요');
if (isProd && !config.cookieSecure) throw new Error('실서비스에서는 COOKIE_SECURE=true 여야 해요');

export const nicepayApi = () =>
  config.nicepay.mode === 'live' ? 'https://api.nicepay.co.kr' : 'https://sandbox-api.nicepay.co.kr';
