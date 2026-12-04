// 화면이 데이터를 읽고 바꾸는 창구 하나. 두 가지 구현 중 빌드 때 하나만 들어가요.
//   - http.ts: 진짜 서버(server/) API 호출 → 실서비스.  VITE_API=1 npm run build (개발: VITE_API=1 npm run dev, 서버 8787 함께)
//   - demo.ts: 브라우저 localStorage 안에서만 도는 체험판 → 서버 없이 화면만 올릴 때(PG 심사 등). 기본값
// 화면(pages/)은 어느 쪽인지 모르고 이 모양으로만 불러요. 실패 문구는 서버와 같은 문장을 써요.
import type { Project, ProjectInfo } from './types';

/** 로그인한 회원 (비밀번호는 화면에 오지 않음) */
export interface Me {
  email: string;
  name: string;
  phone: string;
  admin?: boolean;
}

/** 관리자 목록·상세에 오는 신청 (고객 이메일·회원 여부·파기 예정일이 더 붙음) */
export interface AdminOrder extends Project {
  email: string;
  member: boolean;
  purgeDue?: string;
}

/** 실패: 어느 칸 문제인지(field)와 한 문장 */
export type Fail = { ok: false; error: string; field?: string };
export type Res<T = object> = ({ ok: true } & T) | Fail;

/** 진단 신청 칸 (금액·신청자 연락처는 서버가 정함) */
export interface OrderForm {
  name: string;
  svcUrl: string;
  desc: string;
  stage: string;
  tools: string[];
  worries: string[];
  note: string;
  method: string;
  tax: string;
  agree: true;
}

/** 자료 제출 칸 (ZIP 은 file 로 따로) */
export type InfoForm = Omit<ProjectInfo, 'zip'>;

export interface Backend {
  /** 데모면 true (체험 계정 안내·예시 PDF 등) */
  demo: boolean;
  me(): Promise<Me | null>;
  login(email: string, password: string): Promise<Res>;
  signup(d: { name: string; email: string; phone: string; password: string; marketing: boolean }): Promise<Res>;
  logout(): Promise<void>;
  updateMe(name: string, phone: string): Promise<Res>;
  changePassword(current: string, password: string): Promise<Res>;
  /** 진행 중인 진단이 있으면 실패 (open 에 목록) */
  withdraw(password: string): Promise<Res | (Fail & { open?: { id: string; name: string }[] })>;
  /** 비밀번호 찾기: 가입 여부와 관계없이 같은 답. 데모는 화면에 보여 줄 번호(demoCode) */
  resetSend(email: string): Promise<Res<{ demoCode?: string }>>;
  resetVerify(email: string, code: string): Promise<Res<{ resetToken: string }>>;
  resetConfirm(email: string, resetToken: string, password: string): Promise<Res>;

  myOrders(): Promise<Project[]>;
  /** 신청 → 결제. 성공하면 결제 완료된 주문번호 (실서비스 결제창은 페이지를 떠났다가 #pay-done 으로 돌아옴) */
  order(d: OrderForm): Promise<Res<{ id: string }>>;
  /** 자료 제출 = 진단 시작. onProgress: ZIP 올라간 비율(0~1) */
  submit(id: string, info: InfoForm, zip: File | undefined, onProgress?: (r: number) => void): Promise<Res>;
  /** 보고서 열기(download=false)·내려받기 */
  openReport(p: Project, download: boolean): void;

  admin: {
    list(): Promise<AdminOrder[]>;
    report(id: string, file: File): Promise<Res>;
    zip(id: string): Promise<Res>;
    hold(id: string, what: string): Promise<Res>;
    resume(id: string): Promise<Res>;
    note(id: string, text: string): Promise<Res>;
    purge(id: string): Promise<Res>;
    refund(id: string, reason: string): Promise<Res>;
  };
}
