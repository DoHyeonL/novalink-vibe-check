// 파일 저장소: 보고서 PDF, 고객이 올린 압축 파일.
// 지금은 로컬 폴더(dataDir/files). 실서비스는 같은 모양으로 AWS S3(서울, 비공개 버킷)에 붙여요 — 키를 받으면 이 파일만 바꾸면 돼요.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';

const root = path.join(config.dataDir, 'files');
// 키는 서버가 만든 값만 써요("reports/NL-….pdf"). 혹시라도 ../ 로 폴더 밖을 가리키면 막음
const at = (key: string) => {
  const p = path.resolve(root, key);
  if (!p.startsWith(root + path.sep)) throw new Error('잘못된 파일 키');
  return p;
};

export const files = {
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
  /** 폴더째 지우기 (진단 자료 파기: uploads/<주문번호>/) */
  async delPrefix(prefix: string) {
    await fs.rm(at(prefix), { recursive: true, force: true });
  },
};
