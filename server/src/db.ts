// 저장소: 컬렉션(users·orders …) 안에 id 로 문서를 넣고 빼는 단순한 모양 하나만 써요.
//   - file: 개발·테스트용. dataDir/db/<컬렉션>.json (쓰다가 꺼져도 반쯤 쓴 파일이 안 남게 임시 파일 → 이름 바꾸기)
//   - firestore: 실서비스. Firebase 무료(Spark), 서울 리전. 화면은 Firestore 에 직접 못 붙고 이 서버만 접근해요
//     (Firestore 보안 규칙은 전부 막기: allow read, write: if false;)
// Firestore 무료 한도는 하루 읽기 5만 번이고, 통째로 읽으면 문서 수만큼 읽기로 세요.
// 그래서 자주 부르는 곳(내 신청 목록·탈퇴·로그인 끊기·한 시간마다 도는 입금 기한 확인)은 where 로 필요한 문서만 읽고,
// 통째로 읽기(all)는 관리자 목록·하루 한 번 자료 파기처럼 드문 곳에만 써요.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import type { CodeDoc, OrderDoc, SessionDoc, UserDoc } from './types.ts';

interface Docs {
  users: UserDoc;
  sessions: SessionDoc;
  orders: OrderDoc;
  codes: CodeDoc;
}
export type Col = keyof Docs;

export interface Store {
  get<C extends Col>(col: C, id: string): Promise<Docs[C] | null>;
  put<C extends Col>(col: C, id: string, doc: Docs[C]): Promise<void>;
  del(col: Col, id: string): Promise<void>;
  all<C extends Col>(col: C): Promise<Docs[C][]>;
  /** 칸 값이 같은 문서만 (예: 이 회원의 주문) */
  where<C extends Col, K extends keyof Docs[C] & string>(col: C, field: K, value: Docs[C][K]): Promise<Docs[C][]>;
  /** 없을 때만 만들기. 이미 있으면 false (같은 이메일로 동시에 가입해도 하나만 됨) */
  create<C extends Col>(col: C, id: string, doc: Docs[C]): Promise<boolean>;
}

/* ───── 개발용 파일 저장소 ───── */
function fileStore(dir: string): Store {
  const cache = new Map<Col, Map<string, unknown>>();
  const queue = new Map<Col, Promise<void>>();
  const file = (col: Col) => path.join(dir, `${col}.json`);

  async function load(col: Col) {
    let m = cache.get(col);
    if (m) return m;
    try {
      m = new Map(Object.entries(JSON.parse(await fs.readFile(file(col), 'utf8'))));
    } catch {
      m = new Map();
    }
    cache.set(col, m);
    return m;
  }
  // 같은 파일에 동시에 쓰지 않게 컬렉션마다 줄 세움
  function flush(col: Col) {
    const run = (queue.get(col) || Promise.resolve()).then(async () => {
      await fs.mkdir(dir, { recursive: true });
      const tmp = `${file(col)}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(Object.fromEntries(cache.get(col)!)));
      await fs.rename(tmp, file(col));
    });
    queue.set(col, run.catch(() => {}));
    return run;
  }
  const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

  return {
    async get(col, id) {
      return copy(((await load(col)).get(id) as never) ?? null);
    },
    async put(col, id, doc) {
      (await load(col)).set(id, copy(doc));
      await flush(col);
    },
    async del(col, id) {
      if ((await load(col)).delete(id)) await flush(col);
    },
    async all(col) {
      return copy([...(await load(col)).values()] as never);
    },
    async where(col, field, value) {
      return copy([...(await load(col)).values()].filter(d => (d as Record<string, unknown>)[field] === value) as never);
    },
    async create(col, id, doc) {
      const m = await load(col);
      if (m.has(id)) return false; // 읽고 넣는 사이에 await 가 없어 동시에 와도 하나만 들어감
      m.set(id, copy(doc));
      await flush(col);
      return true;
    },
  };
}

/* ───── 실서비스: Firestore ─────
   서비스 계정 키는 GOOGLE_APPLICATION_CREDENTIALS(키 파일 경로)로 넘겨요. 키 파일은 레포에 넣지 않아요. */
async function firestore(): Promise<Store> {
  const { initializeApp, getApps } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  if (!getApps().length) initializeApp();
  const db = getFirestore();
  db.settings({ ignoreUndefinedProperties: true });
  return {
    async get(col, id) {
      const s = await db.collection(col).doc(id).get();
      return s.exists ? (s.data() as never) : null;
    },
    async put(col, id, doc) {
      await db.collection(col).doc(id).set(doc as object);
    },
    async del(col, id) {
      await db.collection(col).doc(id).delete();
    },
    async all(col) {
      return (await db.collection(col).get()).docs.map((d: { data(): unknown }) => d.data()) as never;
    },
    async where(col, field, value) {
      return (await db.collection(col).where(field, '==', value).get()).docs.map((d: { data(): unknown }) => d.data()) as never;
    },
    async create(col, id, doc) {
      try {
        await db.collection(col).doc(id).create(doc as object);
        return true;
      } catch (e) {
        if ((e as { code?: number }).code === 6) return false; // ALREADY_EXISTS
        throw e;
      }
    },
  };
}

/* ───── 문서 id 검사 (두 저장소 공통) ─────
   Firestore 는 빈 값·'/' 가 든 값·__이름__ 모양(예약어)·'.'·'..' 를 id 로 받지 않고 오류를 내요(2026.12.08 실제 확인).
   주소창의 주문번호처럼 밖에서 온 값이 그대로 id 가 되니, 그런 값은 "없음"으로 답해 500 오류·운영자 오류 메일이 나지 않게 해요.
   개발용 파일 저장소도 똑같이 막아, Firestore 에서만 터지는 일을 테스트에서 잡아요 */
export const validId = (id: string) =>
  typeof id === 'string' && id.length > 0 && Buffer.byteLength(id) <= 1500 && !id.includes('/') && id !== '.' && id !== '..' && !/^__.*__$/.test(id);

/** 주문을 저장한 뒤 부르는 곳 (index.ts 가 구글 시트 기록을 넣음. 테스트 · 되살리기 스크립트에는 없음) */
export const hooks: { orderSaved?: (o: OrderDoc) => void } = {};

function checked(s: Store): Store {
  return {
    get: (col, id) => (validId(id) ? s.get(col, id) : Promise.resolve(null)),
    put: async (col, id, doc) => {
      if (!validId(id)) throw new Error(`저장할 수 없는 문서 id: ${col}/${JSON.stringify(id)}`);
      await s.put(col, id, doc);
      if (col === 'orders') hooks.orderSaved?.(doc as OrderDoc);
    },
    del: async (col, id) => (validId(id) ? s.del(col, id) : undefined),
    all: col => s.all(col),
    where: (col, field, value) => s.where(col, field, value),
    create: async (col, id, doc) => {
      if (!validId(id)) throw new Error(`저장할 수 없는 문서 id: ${col}/${JSON.stringify(id)}`);
      return s.create(col, id, doc);
    },
  };
}

export const db: Store = checked(config.db === 'firestore' ? await firestore() : fileStore(path.join(config.dataDir, 'db')));
