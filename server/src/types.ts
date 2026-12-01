// DB에 저장하는 모양. 화면에 내보낼 때는 api.ts 의 toPublic* 로 필요한 칸만 골라요.

export interface UserDoc {
  email: string;
  name: string;
  phone: string;
  /** scrypt 해시 (원래 비밀번호는 어디에도 남지 않음) */
  pw: string;
  marketing: boolean;
  createdAt: string;
}

export interface SessionDoc {
  /** 문서 id 와 같음 (쿠키 토큰의 해시) */
  id: string;
  email: string;
  /** 만료 시각 (ms) */
  exp: number;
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

export type OrderStatus = 'pending' | 'paid' | 'prep' | 'done';

export interface OrderDoc {
  id: string;
  email: string;
  name: string;
  /** pending: 결제 창을 연 상태(고객에게 안 보임) → paid → prep → done */
  status: OrderStatus;
  amount: number;
  method: string;
  tax: string;
  deploy: string;
  tools: string[];
  createdAt: string;
  paid?: string;
  prep?: string;
  done?: string;
  /** 나이스페이 거래 번호 (환불할 때 필요) */
  tid?: string;
  /** 신청 당시 연락처 (탈퇴해도 결제 기록과 함께 5년 보관) */
  applicant: { name: string; email: string; phone: string };
  info?: { url: string; repo: string; svc: string; worry: string };
  report?: { name: string; size: number; at: string; key: string };
  purged?: string;
  refund?: { at: string; reason: string };
  log: LogItem[];
}

