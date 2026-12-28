// 파일 저장소: 진단 보고서, 고객이 올린 코드 ZIP.
// S3 설정이 있으면 AWS S3(서울, 비공개 버킷), 없으면 로컬 폴더(dataDir/files) — 개발·테스트 전용(실서비스는 config.ts 가 S3 를 강제).
// 고객 ZIP과 보고서는 우리 서버를 거치지 않고 브라우저가 S3로 바로 올려요(uploadForm). 로컬에서는 같은 모양의 양식을
// 우리 서버의 /api/files/local-upload 가 받아 줘서, 화면 코드는 S3·로컬 구분 없이 똑같이 동작해요.
import { promises as fs } from 'node:fs';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { config } from './config.ts';
import { s3Client } from './s3.ts';

const s3 = config.s3.bucket ? s3Client(config.s3) : null;

/* ───── 로컬 폴더 (개발·테스트) ───── */
const root = path.join(config.dataDir, 'files');
// 키는 서버가 만든 값만 써요("reports/NL-….pdf"). 혹시라도 ../ 로 폴더 밖을 가리키면 막음
const at = (key: string) => {
  const p = path.resolve(root, key);
  if (!p.startsWith(root + path.sep)) throw new Error('잘못된 파일 키');
  return p;
};
/** 로컬 업로드 양식 서명용 (서버를 켤 때마다 새로 만듦, 개발 전용) */
const localSecret = randomBytes(32);
const localSig = (key: string, max: number, exp: number) => createHmac('sha256', localSecret).update(`${key}\n${max}\n${exp}`).digest('hex');

const local = {
  async put(key: string, data: Uint8Array) {
    const p = at(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, data);
  },
  async get(key: string): Promise<Buffer | null> {
    try {
      return await fs.readFile(at(key));
    } catch {
      return null;
    }
  },
  async head(key: string, n: number): Promise<Buffer | null> {
    try {
      const h = await fs.open(at(key));
      try {
        const b = Buffer.alloc(n);
        const { bytesRead } = await h.read(b, 0, n, 0);
        return b.subarray(0, bytesRead);
      } finally {
        await h.close();
      }
    } catch {
      return null;
    }
  },
  async size(key: string): Promise<number | null> {
    try {
      return (await fs.stat(at(key))).size;
    } catch {
      return null;
    }
  },
  async delPrefix(prefix: string) {
    await fs.rm(at(prefix), { recursive: true, force: true });
  },
  async copy(from: string, to: string) {
    await fs.mkdir(path.dirname(at(to)), { recursive: true });
    await fs.copyFile(at(from), at(to));
  },
  async del(key: string) {
    await fs.rm(at(key), { force: true });
  },
};

export const files = {
  /** S3 를 쓰는지 (화면 CSP 에 S3 주소를 열어 줄 때) */
  s3Origin: s3?.origin,
  put: (key: string, data: Uint8Array, type?: string) => (s3 ? s3.put(key, data, type) : local.put(key, data)),
  get: (key: string) => (s3 ? s3.get(key) : local.get(key)),
  /** 파일 앞부분 n 바이트 (없으면 null) */
  head: (key: string, n: number) => (s3 ? s3.head(key, n) : local.head(key, n)),
  /** 파일 크기 (없으면 null) — 고객이 올렸다는 파일이 정말 있는지 확인할 때 */
  size: (key: string) => (s3 ? s3.size(key) : local.size(key)),
  /** 저장소 안에서 복사 (자료 제출 때 ZIP 을 확정 위치로) */
  copy: (from: string, to: string) => (s3 ? s3.copy(from, to) : local.copy(from, to)),
  del: (key: string) => (s3 ? s3.del(key) : local.del(key)),
  /** 폴더째 지우기 (진단 자료 파기: uploads/<주문번호>/) */
  delPrefix: (prefix: string) => (s3 ? s3.delPrefix(prefix) : local.delPrefix(prefix)),

  /** 브라우저가 파일 하나를 바로 올릴 양식. 위치(key)와 최대 크기가 서명에 들어가 다른 위치·큰 파일은 거절됨 */
  uploadForm(key: string, maxBytes: number): { url: string; fields: Record<string, string> } {
    if (s3) return s3.uploadForm(key, maxBytes);
    const exp = Date.now() + 3600_000;
    return { url: '/api/files/local-upload', fields: { key, max: String(maxBytes), exp: String(exp), sig: localSig(key, maxBytes, exp) } };
  },
  /** 로컬 업로드 양식이 우리 서버가 만든 것인지 (S3 를 쓰면 이 경로 자체가 없음) */
  checkLocalForm(f: { key: string; max: string; exp: string; sig: string }): { key: string; max: number } | null {
    const max = Number(f.max), exp = Number(f.exp);
    if (s3 || !f.key || !(max > 0) || !(exp > Date.now()) || !/^[0-9a-f]{64}$/.test(f.sig)) return null;
    const ok = timingSafeEqual(Buffer.from(f.sig, 'hex'), Buffer.from(localSig(f.key, max, exp), 'hex'));
    return ok ? { key: f.key, max } : null;
  },
  /** 받을 주소: S3 는 5분짜리 임시 링크, 로컬은 null (서버가 직접 내려보냄). openPdf 면 내려받지 않고 브라우저에서 PDF 로 열기 */
  downloadUrl: (key: string, fileName: string, openPdf = false) => (s3 ? s3.downloadUrl(key, fileName, 300, openPdf) : null),
};
