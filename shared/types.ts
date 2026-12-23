// 화면이 쓰는 데이터 모양 (서버 응답 = Project 등, 체험판 저장 = DemoState).

/** 진행 상태: (무통장입금이면 입금 대기 →) 결제완료 → 보고서 준비중 → 보고서 전달완료 */
export type Status = 'wait' | 'paid' | 'prep' | 'done';

/** 무통장입금 신청 (회사 계좌로 직접 입금. 가상계좌·에스크로 없음) */
export interface BankPay {
  /** 입금자명 (통장에 찍힐 이름) */
  depositor: string;
  /** 입금 기한 (신청 시각 + 5일, 분 단위. 지나면 신청 자동 취소) */
  due: string;
}

/** 현금 증빙 발급 정보 (무통장입금일 때만). 현금영수증: 휴대폰 번호 / 세금계산서: 사업자 정보 */
export interface TaxInfo {
  phone?: string;
  bizName?: string;
  bizNo?: string;
  ceo?: string;
  email?: string;
}

export interface User {
  email: string;
  pw: string; // 데모라 평문. 실서비스는 서버에서 해시 저장
  name: string;
  phone: string;
  /** 관리자 표시. 실서비스는 서버(로그인 토큰)에서만 정하고 화면 값은 믿지 않아요 */
  admin?: boolean;
}

/** 고객이 마이페이지에서 제출한 진단 자료 (보고서 전달 후 180일에 통째로 파기) */
export interface ProjectInfo {
  /* 코드: ZIP · GitHub 주소 · 서비스 주소 중 하나 이상 (여러 개 함께 보내도 됨) */
  zip?: { name: string; size: number };
  /** GitHub 저장소 (https://github.com/아이디/저장소 로 정리된 값) */
  repo?: string;
  /** 진단할 서비스 주소 (https:// 로 정리된 값) */
  url?: string;
  db: 'supabase' | 'firebase' | 'no';
  /** Supabase 쿼리 결과 또는 Firebase 규칙 */
  dbText?: string;
  /** 점검용으로 새로 만든 계정 (비밀번호 포함. 실서비스는 암호화 저장) */
  accounts?: string;
}

export interface Project {
  id: string;
  /** 결제 완료 픽셀 번호 (서버도 같은 번호로 보내 메타가 한 건으로 합침) */
  leadId?: string;
  name: string;
  status: Status;
  /** 신청일 (서버가 신청 시각에서 정함) */
  applied?: string;
  /** 결제일. 무통장입금은 입금을 확인한 날 (입금 대기·취소된 신청에는 없음) */
  paid: string;
  prep?: string;
  done?: string;
  method: string;
  tax?: string;
  /** 무통장입금 신청 정보 */
  bank?: BankPay;
  /** 현금영수증·세금계산서 발급 정보와 발급일 (관리자가 홈택스에서 발급한 뒤 표시) */
  taxInfo?: TaxInfo;
  taxIssued?: string;
  /** 입금 전 취소 (고객 취소 또는 입금 기한 지남) */
  cancel?: { at: string; why: string };
  tools?: string[];
  /** 진단 신청 때 받은 서비스 정보 (서비스 주소·설명·따로 알려 줄 점은 진단 자료와 함께 파기) */
  svcUrl?: string;
  desc?: string;
  /** 서비스 상태 (아직 공개 전 등) */
  stage?: string;
  worries?: string[];
  note?: string;
  info?: ProjectInfo;
  /** 지금 기다리는 보완 요청 (요청일·요청한 내용). 있는 동안 전달 기한이 멈춤 */
  hold?: { at: string; what: string };
  /** 지난 보완 요청들로 멈췄던 영업일 합 (전달 기한에 더함) */
  paused?: number;
  /** 신청 당시 연락처 (회원 정보에서 복사) */
  applicant?: { name: string; email: string; phone: string };
  /** 올린 보고서 (데모는 파일 이름·크기만. 실서비스는 저장소 주소) */
  report?: { name: string; size: number; at: string };
  /** 진단 자료 파기일 (보고서 전달 후 180일) */
  purged?: string;
  /** 고객이 마이페이지에서 낸 환불 요청 (자료 제출 전). 계좌이체는 돌려받을 계좌도 받음. 관리자가 환불하면 refund 가 생김 */
  refundReq?: { at: string; reason: string; account?: string };
  /** 환불 처리 (무통장입금은 관리자가 직접 이체한 환불 계좌도 남김) */
  refund?: { at: string; reason: string; account?: string; time?: string };
  /** 처리 기록: 누가 언제 무엇을 (분쟁·파기 증빙용) */
  log?: { at: string; by: string; what: string }[];
}

/** 체험판(demo.ts) localStorage 저장 모양 */
export interface DemoState {
  users: User[];
  session: string | null;
  projects: Record<string, Project[]>;
}
