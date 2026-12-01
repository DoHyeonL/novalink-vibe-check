// 저장소: 컬렉션(users·orders …) 안에 id 로 문서를 넣고 빼는 단순한 모양 하나만 써요.
//   - file: 개발·테스트용. dataDir/db/<컬렉션>.json (쓰다가 꺼져도 반쯤 쓴 파일이 안 남게 임시 파일 → 이름 바꾸기)
//   - firestore: 실서비스. Firebase 무료(Spark), 서울 리전. 화면은 Firestore 에 직접 못 붙고 이 서버만 접근해요
//     (Firestore 보안 규칙은 전부 막기: allow read, write: if false;)
// 월 수십 건 규모라 목록은 컬렉션을 통째로 읽어 걸러요. (무료 한도: 하루 읽기 5만)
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
  };
}

export const db: Store = config.db === 'firestore' ? await firestore() : fileStore(path.join(config.dataDir, 'db'));
