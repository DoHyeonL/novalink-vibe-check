// 데모 데이터 모양. 실서비스로 갈 때 서버 응답 타입의 기준이 돼요.

/** 진행 상태: 결제완료 → 보고서 준비중 → 보고서 전달완료 */
export type Status = 'paid' | 'prep' | 'done';

export interface User {
  email: string;
  pw: string; // 데모라 평문. 실서비스는 서버에서 해시 저장
  name: string;
  phone: string;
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
}

/** 상담 예약 */
export interface Reservation {
  name: string;
  method: string;
  date: string;
  time: string;
  memo: string;
}

export interface DemoState {
  users: User[];
  session: string | null;
  projects: Record<string, Project[]>;
  resv?: Record<string, Reservation[]>;
}
