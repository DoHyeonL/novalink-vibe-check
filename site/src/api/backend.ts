// 화면이 데이터를 읽고 바꾸는 창구 하나. 두 가지 구현 중 빌드 때 하나만 들어가요.
//   - http.ts: 진짜 서버(server/) API 호출 → 실서비스.  VITE_API=1 npm run build (개발: VITE_API=1 npm run dev, 서버 8787 함께)
//   - demo.ts: 브라우저 localStorage 안에서만 도는 체험판 → 서버 없이 화면만 올릴 때(PG 심사 등). 기본값
// 화면(pages/)은 어느 쪽인지 모르고 이 모양으로만 불러요. 실패 문구는 서버와 같은 문장을 써요.
import type { Project, ProjectInfo, TaxInfo } from '../shared/types';

/** 서버가 "로그인해 주세요(401)"라고 답했을 때 window 에 보내는 이벤트 이름 (main.ts 가 받아 로그인 화면으로) */
export const EXPIRED = 'nv-expired';

/** 로그인한 회원 (비밀번호는 화면에 오지 않음) */
export interface Me {
  email: string;
  name: string;
  phone: string;
  admin?: boolean;
  /** 카카오·네이버로만 가입해 비밀번호가 없음 */
  noPw?: boolean;
}

/** 간편 로그인 */
export type Provider = 'kakao' | 'naver';
/** 간편 로그인으로 처음 온 사람. exists: 같은 이메일 회원이 있음, by: 그 회원이 비밀번호 없이 이 방법으로 가입함 */
export interface Pending { provider: Provider; email: string; /** 카카오·네이버가 준 이름·휴대폰 (없으면 '') */ name: string; phone: string; exists: boolean; by?: Provider }
/** 같은 번호로 이미 가입한 계정 (이메일은 일부 가림, by: 로그인 방법) */
export type Dup = { email: string; by: ('email' | Provider)[] };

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
  /** 증빙·입금자명은 계좌이체(무통장입금)일 때만 */
  tax: string;
  taxInfo?: TaxInfo;
  depositor?: string;
  agree: true;
}

/** 자료 제출 칸 (ZIP 은 file 로 따로) */
export type InfoForm = Omit<ProjectInfo, 'zip'>;

export interface Backend {
  /** 데모면 true (체험 계정 안내·예시 PDF 등) */
  demo: boolean;
  /** 로그인한 회원 (안 했으면 user: null). 못 받아 오면 ok:false → 로그아웃으로 보지 않음 */
  me(): Promise<Res<{ user: Me | null; social?: Provider[]; /** 버튼은 보이지만 아직 개발 중인 것 */ socialSoon?: Provider[] }>>;
  /** 간편 로그인: 처음 온 사람 정보 → 가입(join) 또는 기존 계정에 연결(link) */
  socialPending(): Promise<Res<Pending>>;
  /** 같은 번호 계정이 있으면 실패(dup). force 면 그래도 새로 가입 */
  socialJoin(name: string, phone: string, force?: boolean): Promise<Res<{ eventId?: string }> | (Fail & { dup?: Dup[] })>;
  socialLink(password: string): Promise<Res>;
  login(email: string, password: string): Promise<Res>;
  signup(d: { name: string; email: string; phone: string; password: string }): Promise<Res<{ eventId?: string }>>;
  logout(): Promise<void>;
  updateMe(name: string, phone: string): Promise<Res>;
  /** check: 바꾸지 않고 지금 비밀번호가 맞는지만 (새 비밀번호가 규칙에 안 맞을 때 오류를 같이 보여 주려고). 바꾸면 모든 로그인이 끊김 */
  changePassword(current: string, password: string, check?: boolean): Promise<Res>;
  /** 진행 중인 진단이 있으면 실패 (open 에 목록) */
  withdraw(password: string): Promise<Res | (Fail & { open?: { id: string; name: string }[] })>;
  /** 비밀번호 찾기: 가입 여부와 관계없이 같은 답. 데모는 화면에 보여 줄 번호(demoCode) */
  /** 이메일(아이디) 찾기: 이름+휴대폰이 맞는 회원의 이메일을 일부 가려서 (없으면 빈 목록) */
  findEmail(name: string, phone: string): Promise<Res<{ emails: string[] }>>;
  /** 1:1 이메일 문의: 운영 메일로 보냄(답장은 회원 이메일로) */
  inquiry(subject: string, message: string): Promise<Res>;
  resetSend(email: string): Promise<Res<{ demoCode?: string }>>;
  resetVerify(email: string, code: string): Promise<Res<{ resetToken: string }>>;
  resetConfirm(email: string, resetToken: string, password: string): Promise<Res>;

  /** 못 받아 오면 ok:false (빈 목록으로 돌려주면 「신청한 진단이 없습니다」로 보임) */
  myOrders(): Promise<Res<{ orders: Project[] }>>;
  /** 신청 → 결제. 성공하면 주문번호: 카드는 결제 완료(실서비스 결제창은 페이지를 떠났다가 #pay-done 으로 돌아옴),
   *  계좌이체는 입금 대기 (입금 안내 메일은 서버가 보냄) */
  order(d: OrderForm): Promise<Res<{ id: string }>>;
  /** 결제창에서 돌아온 주소의 표시 확인 (paid: 결제된 주문, mine: 이 브라우저에 주인의 로그인이 남아 있음) */
  payCheck(order: string, paid: string): Promise<Res<{ paid: boolean; mine: boolean }>>;
  /** 입금 전 신청 취소 (무통장입금, 본인) */
  cancel(id: string): Promise<Res>;
  /** 환불 요청 (결제 완료·자료 제출 전, 본인). 계좌이체는 돌려받을 계좌(은행·번호·예금주)도. 관리자가 확인 후 환불 */
  refundRequest(id: string, d: { reason: string; bank?: string; number?: string; holder?: string }): Promise<Res>;
  /** 자료 제출 = 진단 시작. ZIP 은 고를 때 이미 올라가 있고(mypage.ts uploadZip), 여기서는 올렸는지만 알림 */
  submit(id: string, info: InfoForm, zip?: { name: string; size: number }): Promise<Res>;
  /** 보고서 열기(download=false)·내려받기 */
  openReport(p: Project, download: boolean): void;

  admin: {
    list(): Promise<Res<{ orders: AdminOrder[] }>>;
    /** 신청 하나. 환불 계좌 전체·점검용 계정은 여기에만 들어 있음 (목록에는 가린 계좌만) */
    get(id: string): Promise<Res<{ order: AdminOrder }>>;
    /** 보고서 올리고 전달 (전달완료면 파일만 바꿈). onProgress 는 0~1 */
    report(id: string, file: File, onProgress: (frac: number) => void): Promise<Res>;
    zip(id: string): Promise<Res>;
    hold(id: string, what: string): Promise<Res>;
    resume(id: string): Promise<Res>;
    /** 고객이 환불 요청을 거둠(전화 등으로 확인) → 다시 자료를 낼 수 있음 */
    unrefundReq(id: string): Promise<Res>;
    note(id: string, text: string): Promise<Res>;
    purge(id: string): Promise<Res>;
    /** 계좌이체는 관리자가 직접 이체한 계좌(account)를 적음. 카드는 서버가 나이스페이 취소 */
    refund(id: string, reason: string, account?: string): Promise<Res>;
    /** 무통장입금: 통장에서 입금을 확인 → 결제완료 (결제 완료 메일은 서버가) */
    deposit(id: string): Promise<Res>;
    /** 입금 전 취소를 대신 (고객이 전화로 요청) */
    cancel(id: string): Promise<Res>;
    /** 현금영수증·세금계산서를 홈택스에서 발급했다고 표시 */
    taxIssued(id: string): Promise<Res>;
  };
}
