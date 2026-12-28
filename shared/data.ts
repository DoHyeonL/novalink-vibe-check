// 화면에 쓰는 고정 데이터 (초안 문구 그대로)
import type { Status } from './types';

/** 진단 신청 2번 "무엇으로 만드셨나요?" (서버 server/src/routes/orders.ts 도 이 목록으로 거름) */
export const TOOLS=['Lovable','Bolt','Replit','Cursor','Claude·Claude Code','ChatGPT·Codex','v0','기타'];
/** 진단 신청 1번 서비스 상태 */
export const STAGES=['아직 공개 전','지인끼리 사용','누구나 가입 가능','유료 판매 중'];
/** 진단 신청 3번 가장 걱정되는 점 */
export const WORRIES=['해킹·개인정보 유출','AI·서버 요금 폭탄','사용자가 늘면 멈춤','잦은 오류·버그','이대로 공개·판매해도 되는지'];
export const ST: Record<Status, [string, string]> ={wait:['입금 대기','s-wait'],paid:['결제완료','s-paid'],prep:['보고서 준비중','s-prep'],done:['보고서 전달완료','s-done']};
/** 평일에 쉬는 공휴일·대체공휴일. 보고서 전달 기한(영업일)을 셀 때 뺌 — 화면(lib/util.ts)·서버(days.ts) 공통.
    토·일요일과 겹치는 공휴일은 어차피 빠지니 적지 않음. 출처: 우주항공청 2027년 월력요항.
    ⚠ 해마다 11월쯤 다음 해 날짜를 추가하고(12월에 받은 자료는 기한이 다음 해로 넘어감), 임시공휴일이 정해지면 바로 추가 */
export const HOLIDAYS = new Set([
  '2026.12.25', // 성탄절
  '2027.01.01', // 새해 첫날
  '2027.02.08', '2027.02.09', // 설 연휴, 설날 대체
  '2027.03.01', // 삼일절
  '2027.05.03', // 노동절 대체
  '2027.05.05', // 어린이날
  '2027.05.13', // 부처님 오신 날
  '2027.07.19', // 제헌절 대체
  '2027.08.16', // 광복절 대체
  '2027.09.14', '2027.09.15', '2027.09.16', // 추석 연휴
  '2027.10.04', // 개천절 대체
  '2027.10.11', // 한글날 대체
  '2027.12.27', // 성탄절 대체
]);
export const AREAS: [string, string, string, string[]][] = [
['보안','API 키, 관리자 페이지','API 키와 관리자 기능이 밖에 드러나 있지 않나요?',['API 키가 화면 코드에 그대로 있으면, 남이 내 키로 쓴 요금까지 청구돼요','관리자 페이지 주소만 알면, 누구나 들어와 데이터를 바꾸고 지울 수 있어요','입력값 검증이 없으면, 악성 코드 한 줄로 서비스가 뚫릴 수 있어요']],
['로그인·회원','회원가입, 개인정보','회원 정보를 법에 맞게 받고, 지우고 있나요?',['비밀번호를 암호화 없이 저장하면, 개인정보보호법상 안전조치 의무 위반이 될 수 있어요','필수 동의 절차 없이 개인정보를 모으면, 그 자체로 위법한 수집이 될 수 있어요','탈퇴한 회원의 정보를 그대로 두면, 파기 의무 위반이 될 수 있어요']],
['결제','결제, 환불','결제가 실패하거나 환불할 때도 맞게 처리되나요?',['결제는 실패했는데 주문이 생성되면, 돈은 못 받고 상품만 나가요','화면에서 금액을 바꿔 결제할 수 있으면, 100원에 팔리는 사고가 나요','환불 후에도 이용 권한이 남아 있으면, 돈을 돌려주고도 서비스는 계속 쓰여요']],
['데이터베이스','고객 데이터, 백업','남의 데이터가 보이거나 사라질 위험은 없나요?',['주소만 바꿔도 다른 회원 정보가 보이면, 그대로 개인정보 유출 사고예요','백업이 없으면, 실수 한 번에 모든 고객 데이터가 사라져요','데이터가 쌓일수록 느려지는 구조라면, 고객이 늘수록 서비스가 멈춰요']],
['서버·배포','트래픽, 서버 비용','고객이 한꺼번에 몰려도 버틸 수 있나요?',['사용자가 몰리는 순간 서비스가 멈추면, 첫 고객부터 떠나가요','비용 한도 설정이 없으면, 어느 날 서버 요금이 몇 배로 청구돼요','배포 환경 설정이 틀리면, 출시 당일 화면이 열리지 않을 수 있어요']],
['코드 구조','유지보수, 확장','하나를 고치면 다른 곳이 깨지지 않나요?',['같은 코드가 여러 곳에 복사돼 있으면, 하나 고칠 때마다 다른 곳이 깨져요','서비스와 맞지 않는 데이터 구조라면, 결국 처음부터 다시 만들어야 해요','AI만 이해하는 코드는, 다른 개발자에게 맡기기도 어려워요']],
['오류 처리','에러, 장애 알림','오류가 나면 운영자가 바로 알 수 있나요?',['오류 알림이 없으면 운영자는 모르고, 고객만 불편을 겪다 떠나요','에러 화면에 내부 정보가 보이면, 공격자에게 지도를 건네는 셈이에요','고쳤다던 에러가 반복된다면, 원인은 그대로 남아 있다는 뜻이에요']]];
export const FAQ: [string, string][] =[['개발을 몰라도 보고서를 이해할 수 있나요?','네. 비개발자가 읽는 것을 전제로 쓰고, 궁금한 점은 질문할 수 있습니다.'],['어떤 도구로 만든 프로젝트가 가능한가요?','Lovable, Bolt, Replit, v0, Cursor, Claude Code, ChatGPT 등으로 만든 웹·앱을 진단합니다. 결제 후 마이페이지에서 고른 도구에 맞는 자료 제출 방법을 안내합니다.'],['코드를 꼭 보내야 하나요?','서비스 주소만으로도 밖에서 보이는 문제는 진단할 수 있습니다. 코드와 DB 구조를 함께 보내 주시면 훨씬 많은 문제를 찾을 수 있습니다.'],['비밀번호나 API 키도 보내야 하나요?','아니요. 비밀번호, API 키, .env 파일은 받지 않습니다. 로그인이 있는 서비스라면 점검용으로 새로 만든 계정만 받고, 진단이 끝나면 지워 달라고 안내합니다. 실수로 보내셨다면 바로 지우고 알려 드리며, 해당 키는 새로 발급하시면 됩니다.'],['AI 코드 점검 도구와 무엇이 다른가요?','도구는 정해진 규칙만 검사합니다. 실무 개발자는 서비스의 목적과 실제 운영 상황까지 보고, 무엇을 먼저 고쳐야 하는지 판단합니다. 법·결제 정책처럼 사람이 직접 판단해야 하는 부분도 함께 봅니다.'],['아직 배포 전이거나, 이미 배포했어도 되나요?','둘 다 가능합니다.'],['진단 후 개발을 꼭 맡겨야 하나요?','아니요. 진단만 받고 끝내도 됩니다.'],['처음부터 다시 만들라고 하지 않나요?','현재 결과물을 기준으로 봅니다. 재개발이 필요하다면 그 근거를 보고서에 적습니다.'],['내 코드와 아이디어는 안전한가요?','진단과 진단 후 문의·추가 작업 대응에만 쓰고, 보고서 전달 후 180일이 지나면 파기합니다. NDA도 가능합니다.'],['진행 상황은 어디서 보나요?','로그인 후 마이페이지에서 결제완료 → 보고서 준비중 → 보고서 전달완료 순서로 확인할 수 있습니다.'],['얼마나 걸리나요? 환불은 되나요?','자료를 제출한 날부터 7영업일 안에 보고서를 전달합니다. 자료를 제출하기 전에는 전액 환불되며, 제출하면 진단이 시작되어 환불할 수 없습니다.']];
// 진단 프로젝트 내역 보드 칸: 상태, 이름, 선 아이콘(svg 안쪽, 마케팅팀 초안 그대로): 카드 / 돋보기 / 문서 체크
export const BCOL: [Status, string, string][] =[['paid','결제완료','<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h4"/>'],['prep','보고서 준비중','<path d="M7 3H5a2 2 0 0 0-2 2v2M17 3h2a2 2 0 0 1 2 2v2M7 21H5a2 2 0 0 1-2-2v-2M17 21h2a2 2 0 0 0 2-2v-2"/><circle cx="11" cy="11" r="3.5"/><path d="M13.6 13.6L16 16"/>'],['done','보고서 전달완료','<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 14l2 2 4-4"/>']];

/* ───── 자료 보내기 (마이페이지, 결제완료 상태) ───── */

/** 도구 → 코드 내보내기 안내 종류 */
export const guideKey = (t: string): string => ({ Lovable: 'lovable', Bolt: 'bolt', Replit: 'replit', v0: 'v0' } as Record<string, string>)[t] || 'local';

/** 도구별 코드 내보내기 안내: [제목, 순서, 덧붙임]. 순서 안의 <b>는 화면에 굵게 */
export const GUIDES: Record<string, [string, string[], string]> = {
lovable:['Lovable',['<b>유료 요금제</b>: 코드 편집 화면을 열고, 왼쪽 파일 목록 맨 아래의 <b>Download codebase</b>를 누릅니다. (Project settings → Git에도 있습니다)','<b>무료 요금제</b>: GitHub 아이콘으로 GitHub 계정을 연결하고, 만들어진 저장소에서 초록색 <b>Code → Download ZIP</b>을 누릅니다.','받은 .zip 파일을 아래에 올립니다.'],'Lovable 프로젝트는 대부분 Supabase를 씁니다. 아래 DB 구조도 함께 보내 주세요.'],
bolt:['Bolt',['컴퓨터에서 Bolt 프로젝트를 엽니다. (휴대폰에서는 다운로드가 되지 않습니다)','왼쪽 위 <b>프로젝트 이름</b>을 누릅니다.','<b>Download</b>를 누릅니다. 화면에 따라 Export → Download 순서일 수 있습니다.','받은 .zip 파일을 압축을 풀지 말고 그대로 올립니다.'],'Bolt Database나 Supabase를 연결했다면 아래 DB 구조도 함께 보내 주세요.'],
replit:['Replit',['Replit 프로젝트를 엽니다.','<b>Files</b> 위쪽의 <b>점 세 개 메뉴</b>를 누르고 <b>Download as zip</b>을 고릅니다.','받은 .zip 파일을 올립니다.'],'압축 파일 안에 .cache 폴더가 있다면 지우고 보내 주세요. 비밀값이 임시로 저장되는 폴더입니다. Secrets 메뉴에 넣은 키는 zip에 들어가지 않습니다.'],
v0:['v0',['v0 프로젝트를 엽니다.','오른쪽 위 <b>점 세 개 메뉴</b>(또는 다운로드 아이콘)에서 <b>Download ZIP</b>을 누릅니다.','받은 .zip 파일을 올립니다.'],'받은 zip이 비어 있다면 사이드바 Git → Connect로 GitHub 저장소를 만든 뒤, GitHub에서 Code → Download ZIP을 눌러 주세요.'],
local:['내 컴퓨터에서 만든 프로젝트',['프로젝트 폴더를 복사해 따로 사본을 만듭니다. 원본은 건드리지 않습니다.','사본에서 <b>.env</b>, <b>.env.local</b>처럼 .env로 시작하는 파일과 <b>node_modules</b> 폴더를 지웁니다.','사본 폴더를 압축합니다. Windows는 오른쪽 클릭 → 압축(ZIP), Mac은 오른쪽 클릭 → 압축.','만든 .zip 파일을 올립니다.'],'.으로 시작하는 파일은 숨김 파일이라 안 보일 수 있습니다. Mac은 Finder에서 Cmd+Shift+. 을, Windows는 파일 탐색기 보기 메뉴에서 숨긴 항목을 켜 주세요.']};

/** Supabase SQL Editor에 붙여 넣을 쿼리: 구조와 보안 설정만 읽음 (데이터는 나오지 않고 바뀌지 않음) */
export const SUPABASE_SQL = `select json_build_object(
  'tables', (select json_agg(json_build_object('table', c.relname, 'rls', c.relrowsecurity))
             from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind = 'r'),
  'columns', (select json_agg(json_build_object('table', table_name, 'column', column_name, 'type', data_type))
              from information_schema.columns where table_schema = 'public'),
  'policies', (select json_agg(row_to_json(p)) from
               (select schemaname, tablename, policyname, cmd, roles, qual, with_check
                from pg_policies where schemaname in ('public', 'storage')) p),
  'buckets', (select json_agg(json_build_object('id', id, 'public', public)) from storage.buckets),
  'functions', (select json_agg(json_build_object('name', p.proname, 'security_definer', p.prosecdef))
                from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public')
) as result;`;

/** 붙여 넣은 DB 구조가 그 DB의 결과처럼 보이는지 (엉뚱한 글 막기). 화면·서버 공통
    Supabase: 위 쿼리 결과(JSON)에는 "tables" 가 들어 있음 / Firebase: Firestore·Storage 규칙(rules_version, match …) 또는 Realtime Database 규칙("rules") */
export const DB_SHAPE = {
  supabase: /"tables"\s*:/,
  firebase: /rules_version|service\s+(cloud\.firestore|firebase\.storage)|match\s+\/|"rules"\s*:/,
};

/** 코드 ZIP 한도 (브라우저에서 먼저 검사). ⚠ 임시 값 — 서버·S3 정책 정할 때 확정 */
export const ZIP_MAX_MB = 1024;
/** 메타 픽셀 ID (공개 값, 공홈·해커톤과 같은 픽셀). 화면 site/src/lib/pixel.ts · 서버 server/src/metaCapi.ts */
export const META_PIXEL_ID = '1089441320724054';
/** Microsoft Clarity 프로젝트 ID. 공홈(novalink-web lib/site.ts)과 같은 프로젝트라 Clarity 에서 주소(vibe.novalink.co.kr)로 걸러 봄. 공개되는 값, 비우면 꺼짐 */
export const CLARITY_ID: string = 'yt9io8szm0';
/** 구글 애널리틱스(GA4)·구글 광고 태그 ID. 공홈과 같음. 공개되는 값 */
export const GA_ID = 'G-JFFG230CJT';
export const GOOGLE_ADS_ID = 'AW-18441906811';
/** 화면·오류 문구에 쓰는 한도 표기 (1024 → 1GB) */
export const ZIP_MAX_TEXT = ZIP_MAX_MB >= 1024 && ZIP_MAX_MB % 1024 === 0 ? `${ZIP_MAX_MB / 1024}GB` : `${ZIP_MAX_MB}MB`;

/** 보고서 PDF 한도. 관리자 브라우저가 저장소로 바로 올려서 서버 메모리와 관계없음 */
export const REPORT_MAX_MB = 500;
/** 보고서로 올릴 수 있는 파일 이름인지 (PDF만. 화면·서버 공통) */
export const isPdfName = (name: string): boolean => /\.pdf$/i.test(name);

/** 환불 사유 (관리자 화면·서버 공통, 순서 바꾸지 않기) */
export const REFUND_REASONS = [
  '고객 요청 (자료 제출 전)',
  '보고서 전달 기한(7영업일) 초과',
  '회사 사정으로 진단 불가',
  '보완 요청 후 7일 동안 보완 없음',
  '약속한 내용과 다르게 진단함',
  '이용 제한으로 진단 거절·중단 (약관 제12조)',
];
/** 지금 상태에서 고를 수 있는 환불 사유 (환불 규정·약관 제7조 기준. 서버도 같은 함수로 다시 검사)
    자료 대기: 제출 전 고객 요청·회사 사정·이용 제한 / 진단 중: 기한 초과·회사 사정·이용 제한·(보완 요청 7일 지나면) 보완 없음
    전달완료: 기한을 넘겨 전달했거나 약속한 내용과 다르게 진단한 경우(전자상거래법 제17조 3항) */
/* ───── 무통장입금 (회사 계좌로 직접. 가상계좌·에스크로 없음) ───── */
/** 입금 기한: 신청한 시각부터 5일(분 단위까지). 지나면 신청 자동 취소 */
export const BANK_DAYS = 5;
/** 기한 "2026.12.09 14:32" → "2026년 12월 9일 14:32" (화면·메일 공통) */
export const bankDueText = (due: string): string => { const [y, m, d] = due.slice(0, 10).split('.'); return `${+y}년 ${+m}월 ${+d}일 ${due.slice(11)}`; };
/** 무통장입금 받을 회사 계좌. 바꿀 때는 이 세 값만 고치면 화면·메일에 함께 들어가요 (나이스페이 정산 계좌와 같은 통장) */
export const BANK = { bank: '신한은행', account: '110-545-200858', holder: '김형우(노바링크)' };
/** 화면·메일에 쓰는 한 줄: ○○은행 123-456 (예금주 노바링크) */
export const bankLine = (): string => `${BANK.bank} ${BANK.account} (예금주 ${BANK.holder})`;
/** 입금 전 취소 사유 (처리 기록·화면 공통) */
export const CANCEL_BY_USER = '고객이 입금 전에 신청 취소';
export const CANCEL_EXPIRED = '입금 기한이 지나 자동 취소';

export function refundReasonsFor(status: 'wait' | 'paid' | 'prep' | 'done' | 'pending', holdExpired: boolean): string[] {
  const R = REFUND_REASONS;
  if (status === 'paid') return [R[0], R[2], R[5]];
  if (status === 'prep') return holdExpired ? [R[3], R[1], R[2], R[5]] : [R[1], R[2], R[5]];
  if (status === 'done') return [R[4], R[1]];
  return [];
}

/* ───── 환불 계좌 (계좌이체 환불 요청. 화면 mypage.ts · 서버 routes/orders.ts 공통) ─────
   은행은 목록에서만 고름(오타 방지). 계좌번호는 숫자만 저장: 은행마다, 같은 은행 안에서도 상품마다 하이픈 자리가 달라
   휴대폰 번호처럼 자동으로 넣을 규칙이 없고, 은행 앱 이체도 숫자만 넣으면 됨 */
export const BANKS = [
  'KB국민은행', '신한은행', '우리은행', '하나은행', 'NH농협은행', 'IBK기업은행', '카카오뱅크', '토스뱅크', '케이뱅크',
  'SC제일은행', '한국씨티은행', 'iM뱅크(대구)', '부산은행', '경남은행', '광주은행', '전북은행', '제주은행',
  'KDB산업은행', 'Sh수협은행', '새마을금고', '신협', '우체국', '지역농·축협', '산림조합',
];
/** 계좌번호 숫자 자릿수 (은행마다 10~14자리, 여유를 둠) */
export const ACCOUNT_DIGITS = { min: 10, max: 16 };
/** 예금주 비교용: 띄어쓰기·영문 대소문자·회사 표기(주식회사, (주), ㈜)는 보지 않음 (통장에는 JOHN SMITH, (주)노바링크 처럼 찍혀요) */
const holderKey = (s: string): string => s.normalize('NFKC').replace(/주식회사|\(주\)/g, '').replace(/\s/g, '').toUpperCase();
export const sameName = (a: string, b: string): boolean => holderKey(a) === holderKey(b);
/** 환불받을 계좌의 예금주로 받는 이름: 신청자 본인 + 사업자 증빙(세금계산서 등)을 고른 신청이면 그 상호 */
export const refundHolders = (applicant: string, bizName?: string): string[] => (bizName ? [applicant, bizName] : [applicant]);
export const holderOk = (holder: string, names: string[]): boolean => names.some(n => sameName(holder, n));
export const holderErr = (names: string[]): string =>
  names.length > 1 ? `신청하신 분(${names[0]}) 또는 사업자(${names[1]}) 명의 계좌로만 환불할 수 있습니다.` : `신청하신 분(${names[0]}) 본인 명의 계좌로만 환불할 수 있습니다.`;
