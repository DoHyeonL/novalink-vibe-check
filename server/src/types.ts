// DB에 저장하는 모양. 화면에 내보낼 때는 orders.ts 의 toCustomer·toAdmin 으로 필요한 칸만 골라요.
import type { ProjectInfo, BankPay, TaxInfo } from '../../shared/types.ts';
import type { Visit } from '../../shared/visit.ts';

export interface UserDoc {
  email: string;
  name: string;
  phone: string;
  /** scrypt 해시 (원래 비밀번호는 어디에도 남지 않음). 카카오·네이버로 가입해 비밀번호가 없으면 '' */
  pw: string;
  /** 간편 로그인 회원번호 / 탈퇴할 때 연결을 끊는 토큰(암호문) */
  kakaoId?: string;
  naverId?: string;
  kakaoRefresh?: string;
  naverRefresh?: string;
  createdAt: string;
}

export interface SessionDoc {
  /** 문서 id 와 같음 (쿠키 토큰의 해시) */
  id: string;
  email: string;
  /** 만료 시각 (ms). 로그인한 때 + 12시간 */
  exp: number;
  /** 마지막으로 쓴 시각 (ms). 2시간 동안 안 쓰면 끝. 없으면(예전 14일 로그인) 끝난 것으로 봄 */
  seen?: number;
}

/** 비밀번호 찾기 인증번호 / 재설정 허가 */
export interface CodeDoc {
  email: string;
  /** 인증번호 해시 */
  hash: string;
  exp: number;
  tries: number;
  /** 인증번호 확인 뒤 받은 재설정 허가(해시). 한 번 쓰면 지움 */
  reset?: { hash: string; exp: number };
}

export interface LogItem {
  at: string;
  by: string;
  what: string;
}

export type OrderStatus = 'pending' | 'wait' | 'paid' | 'prep' | 'done';

/** 결제가 끝나면 메타에 보낼 광고 단서 (metaCapi.ts). 보내면 지우고, 결제가 없으면 30일 뒤 지움 */
export interface AdClue { fbp?: string; fbc?: string; ip: string; ua: string }

export interface OrderDoc {
  id: string;
  /** 주인 회원의 이메일. 탈퇴하면 '' (같은 이메일로 새로 가입한 사람에게 보이지 않게) */
  email: string;
  name: string;
  /** pending: 결제 창을 연 상태(고객에게 안 보임) / wait: 무통장입금 신청, 입금 대기 → paid → prep → done */
  status: OrderStatus;
  amount: number;
  method: string;
  tax: string;
  /** 무통장입금 신청 정보 (입금자명·입금 기한) */
  bank?: BankPay;
  /** 현금영수증·세금계산서 발급 정보 / 관리자가 홈택스에서 발급한 날 */
  taxInfo?: TaxInfo;
  taxIssued?: string;
  /** 입금 전 취소 (고객 취소·입금 기한 지남) */
  cancel?: { at: string; why: string };
  tools: string[];
  /** 진단 신청 때 받은 서비스 정보 (서비스 주소·설명·따로 알려 준 점은 진단 자료와 함께 파기) */
  svcUrl?: string;
  desc?: string;
  /** 서비스 상태 (STAGES 중 하나) */
  stage: string;
  worries: string[];
  note?: string;
  createdAt: string;
  paid?: string;
  /** 돈이 들어온 시각 (카드 승인 · 관리자 입금 확인). 구글 시트 결제일시 */
  paidAt?: string;
  /** 처음 들어온 경로 (UTM · 직전 사이트 · 도착 화면, via = 한 줄 요약). 구글 시트 유입 열 */
  visit?: Visit;
  /** 광고 단서 (결제가 끝나기 전까지). 고객·관리자 화면에 보내지 않음 */
  ad?: AdClue;
  prep?: string;
  done?: string;
  /** 나이스페이 거래 번호 (환불할 때 필요) */
  tid?: string;
  /** 신청 당시 연락처 (탈퇴해도 결제 기록과 함께 5년 보관) */
  applicant: { name: string; email: string; phone: string };
  /** 마이페이지에서 낸 진단 자료 (화면과 같은 모양, accounts 는 암호문) */
  info?: ProjectInfo;
  /** 코드 ZIP 올릴 곳 (자료 제출 전 마지막으로 받은 위치·파일 이름). 제출 때 실제 파일을 확인해 info.zip 에 옮김 */
  upload?: { key: string; name: string };
  /** 지금 기다리는 보완 요청 (요청일·요청한 내용). 있는 동안 전달 기한이 멈춤 */
  hold?: { at: string; what: string };
  /** 지난 보완 요청들로 멈췄던 영업일 합 (전달 기한에 더함) */
  paused?: number;
  report?: { name: string; size: number; at: string; key: string };
  purged?: string;
  /** 고객이 마이페이지에서 낸 환불 요청 (자료 제출 전). 계좌이체는 돌려받을 계좌도 받음(account 는 암호문, secret.ts). 관리자가 환불하면 refund 가 생김 */
  refundReq?: { at: string; reason: string; account?: string };
  /** 무통장입금 환불은 관리자가 직접 이체한 계좌도 남김 (account 는 암호문) */
  refund?: { at: string; reason: string; account?: string; time?: string };
  log: LogItem[];
}

