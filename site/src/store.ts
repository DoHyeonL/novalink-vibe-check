// 화면이 보는 데이터 (로그인한 회원, 내 신청, 관리자 목록). 화면을 그리기 전에 router.ts 가 필요한 것만 받아 둬요.
// 데이터를 바꾸는 일은 전부 be(backend) 를 거쳐요: 실서비스는 서버 API(http.ts), 서버 없이 올릴 때는 체험판(demo.ts).
import type { Backend, Me, AdminOrder } from './backend';
import type { Project } from './types';
import { demo } from './demo';
import { http } from './http';

/** VITE_API=1 로 빌드하면 서버 연결, 아니면 체험판 (안 쓰는 쪽은 빌드에서 빠짐) */
export const be: Backend = import.meta.env.VITE_API === '1' ? http : demo;

export const S = {
  user: null as Me | null,
  projects: [] as Project[],
  admin: [] as AdminOrder[],
};

/** 로그인한 회원 (없으면 undefined) */
export const me = (): Me | undefined => S.user || undefined;

/** 로그인한 회원의 신청 목록 (최신순) */
export const myProjects = (): Project[] => S.projects;

/** 회원 정보 다시 받기 (로그인·로그아웃·정보 수정 뒤) */
export const loadMe = async (): Promise<void> => {
  S.user = await be.me();
};
