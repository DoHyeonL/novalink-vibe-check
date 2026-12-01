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

/** 고객이 마이페이지에서 제출한 진단 자료 */
export interface ProjectInfo {
  url: string;
  repo: string;
  svc?: string;
  worry: string;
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
  deploy?: string;
  tools?: string[];
  info?: ProjectInfo;
  /** 신청 당시 연락처 (회원 정보에서 복사) */
  applicant?: { name: string; email: string; phone: string };
  /** 올린 보고서 (데모는 파일 이름·크기만. 실서비스는 저장소 주소) */
  report?: { name: string; size: number; at: string };
  /** 진단 자료 파기일 (보고서 전달 후 14일 안) */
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
