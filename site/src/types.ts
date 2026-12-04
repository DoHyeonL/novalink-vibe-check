// 데모 데이터 모양. 실서비스로 갈 때 서버 응답 타입의 기준이 돼요.

/** 진행 상태: 결제완료 → 보고서 준비중 → 보고서 전달완료 */
export type Status = 'paid' | 'prep' | 'done';

export interface User {
  email: string;
  pw: string; // 데모라 평문. 실서비스는 서버에서 해시 저장
  name: string;
  phone: string;
  /** 관리자 표시. 실서비스는 서버(로그인 토큰)에서만 정하고 화면 값은 믿지 않아요 */
  admin?: boolean;
}

/** 고객이 마이페이지에서 제출한 진단 자료 (보고서 전달 후 30일에 통째로 파기) */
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
  name: string;
  status: Status;
  paid: string;
  prep?: string;
  done?: string;
  method: string;
  tax?: string;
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
  /** 진단 자료 파기일 (보고서 전달 후 30일 안) */
  purged?: string;
  /** 환불 처리 */
  refund?: { at: string; reason: string };
  /** 처리 기록: 누가 언제 무엇을 (분쟁·파기 증빙용) */
  log?: { at: string; by: string; what: string }[];
}

/** 상담 예약 */
export interface DemoState {
  users: User[];
  session: string | null;
  projects: Record<string, Project[]>;
}
