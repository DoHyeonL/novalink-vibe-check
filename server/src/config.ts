// 설정은 전부 환경 변수에서 읽어요. 비밀 값(키)은 코드·레포에 두지 않아요 (.env.example 참고).
import path from 'node:path';
import { createHash } from 'node:crypto';

const env = process.env;
const list = (v: string | undefined) => (v || '').split(',').map(s => s.trim()).filter(Boolean);

export const isTest = env.NODE_ENV === 'test';
/** 개발(npm run dev·seed 가 정함)·테스트가 아니면 전부 실서비스로 봐요.
    NODE_ENV 를 빠뜨리고 켜도 mock 결제·기본 관리자 같은 개발용 설정이 열리지 않게 */
export const isProd = !isTest && env.NODE_ENV !== 'development';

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
  /** 신청 기록 구글 시트 (「개발외주 문의 접수」 스프레드시트 id). 비우면 안 씀. 서비스 계정(GOOGLE_APPLICATION_CREDENTIALS)을 시트 편집자로 공유해야 함 */
  sheetId: env.SHEET_ID || '',
  /** 로그인 쿠키를 HTTPS에서만 보냄 (실서비스는 반드시 true) */
  cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProd,
  /** 프록시(Apache 등) 뒤에 있을 때 X-Forwarded-For 를 믿을지.
      서버는 127.0.0.1 에만 열려(index.ts) 실서비스에선 늘 Apache 뒤라 기본 true. false 면 모든 손님이 127.0.0.1 로 보여
      IP 별 시도 제한(로그인 30번 등)을 사이트 전체가 나눠 써서, 남이 몇 번 틀리면 모두가 로그인을 못 해요 */
  trustProxy: env.TRUST_PROXY ? env.TRUST_PROXY === 'true' : isProd,
  /** IP 하나가 5분에 보낼 수 있는 API 요청 수 (0 = 제한 없음, 테스트 기본).
      Firestore 무료 한도(하루 읽기 5만)를 한 사람이 요청을 쏟아부어 다 써 버리지 못하게. 보통 사용은 닿지 않는 수준 */
  apiPerIp: Number(env.API_PER_IP ?? (isTest ? 0 : 300)),
  /** 관리자 이메일. 관리자 여부는 서버가 이 목록으로만 정해요 */
  adminEmails: list(env.ADMIN_EMAILS || (isProd ? '' : 'admin@novalink.kr')).map(s => s.toLowerCase()),
  /** 환불 계좌·점검용 계정을 암호화하는 키 (secret.ts). 32바이트를 base64 로. 개발·테스트는 고정 값(진짜 고객 정보가 없음) */
  dataKey: env.DATA_KEY ? Buffer.from(env.DATA_KEY, 'base64') : createHash('sha256').update('dev-only').digest(),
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
  /** 간편 로그인 (routes/social.ts). 키가 비어 있으면 그 버튼은 화면에 안 나옴 */
  social: {
    kakao: { id: env.KAKAO_LOGIN_KEY || '', secret: env.KAKAO_LOGIN_SECRET || '', /** 카카오에 요청할 항목. 개발자센터에서 권한을 받지 않은 항목을 넣으면 로그인이 오류(KOE205) */ scope: env.KAKAO_LOGIN_SCOPE || 'account_email', /** 대표 어드민 키: 카카오가 보낸 연결 해제 알림이 진짜인지 확인하는 데만 씀 */ adminKey: env.KAKAO_LOGIN_ADMIN_KEY || '' },
    naver: { id: env.NAVER_LOGIN_KEY || '', secret: env.NAVER_LOGIN_SECRET || '', /** 네이버 검수 전: 버튼은 보이되 누르면 개발 중 안내만 (주소로 직접 들어가면 등록된 아이디로 시험 가능) */ soon: env.NAVER_LOGIN_SOON === 'on' },
  },
  /** 카카오 알림톡 (NHN Cloud). 비어 있으면 보내지 않고 기록만(개발·테스트). 실서비스에서 비어 있으면 메일만 나가요 */
  kakao: {
    appkey: env.NHN_ALIMTALK_APPKEY || '',
    secret: env.NHN_ALIMTALK_SECRET || '',
    senderKey: env.NHN_ALIMTALK_SENDER_KEY || '',
    /** 결제 완료 알림톡(VC_PAID)을 보낼지. 템플릿이 승인되기 전에 켜면 결제마다 발송 실패가 기록돼요 */
    paid: env.NHN_ALIMTALK_PAID === 'on',
    api: env.NHN_ALIMTALK_API || 'https://kakaotalk-bizmessage.api.nhncloudservice.com',
  },
  /** 메타 전환 API (metaCapi.ts). 비우면 안 보냄. 개발에서는 .env 에 있어도 안 보냄(시험 데이터가 광고 집계에 섞이지 않게) */
  meta: {
    token: isProd ? env.META_CAPI_ACCESS_TOKEN || '' : '',
    /** 이벤트 관리자 「테스트 이벤트」 코드. 넣으면 테스트 탭에 찍힘. 확인 뒤 비우기 */
    testCode: env.META_CAPI_TEST_CODE || '',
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
if (isProd && !env.NICEPAY_MODE) throw new Error('실서비스에서는 NICEPAY_MODE(sandbox 또는 live)를 적어 주세요');
if (!['mock', 'sandbox', 'live'].includes(config.nicepay.mode)) throw new Error('NICEPAY_MODE 는 mock·sandbox·live 중 하나예요');
if (config.nicepay.mode !== 'mock' && !(config.nicepay.clientId && config.nicepay.secretKey)) throw new Error('NICEPAY_CLIENT_ID·NICEPAY_SECRET_KEY 가 필요해요');
if (isProd && !config.adminEmails.length) throw new Error('실서비스에서는 ADMIN_EMAILS(관리자 이메일)를 적어 주세요');
if (isProd && !(config.s3.bucket && config.s3.keyId && config.s3.secret)) throw new Error('실서비스에서는 S3 설정(S3_BUCKET·S3_ACCESS_KEY_ID·S3_SECRET_ACCESS_KEY)이 필요해요');
if (isProd && config.siteDist) throw new Error('실서비스 화면은 Apache 가 내보내요(CSP 도 거기서). SITE_DIST 는 개발에서만 써요');
// 빠뜨려도 켜지면 조용히 잘못 돌아요: DB 가 서버 파일로, 결제 후 이동·메일 링크·로고가 localhost 로, 메일은 하나도 안 나감
if (isProd && config.db !== 'firestore') throw new Error('실서비스에서는 DB=firestore 여야 해요');
if (isProd && !(env.PUBLIC_URL || '').startsWith('https://')) throw new Error('실서비스에서는 PUBLIC_URL(https:// 로 시작하는 사이트 주소)이 필요해요');
if (isProd && !env.SITE_ORIGIN) throw new Error('실서비스에서는 SITE_ORIGIN(요청을 받을 사이트 주소)이 필요해요');
if (isProd && !config.mail.resendKey) throw new Error('실서비스에서는 RESEND_API_KEY(메일 발송 키)가 필요해요');
if (isProd && !env.DATA_KEY) throw new Error('실서비스에서는 DATA_KEY(환불 계좌·점검용 계정 암호화 키)가 필요해요. 만들기: openssl rand -base64 32');
if (config.dataKey.length !== 32) throw new Error('DATA_KEY 는 32바이트를 base64 로 적어야 해요. 만들기: openssl rand -base64 32');
if (isProd && !config.cookieSecure) throw new Error('실서비스에서는 COOKIE_SECURE=true 여야 해요');

export const nicepayApi = () =>
  config.nicepay.mode === 'live' ? 'https://api.nicepay.co.kr' : 'https://sandbox-api.nicepay.co.kr';
