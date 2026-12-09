// 하루 한 번 백업: 회원·신청을 압축해 S3 backups/<날짜>.json.gz 에 올려요. Firestore 무료(Spark)에는 자동 백업이 없어요.
// 로그인 세션·인증번호는 잠깐 쓰는 값이라 빼요(되살리면 모두 다시 로그인하면 됨).
// 보관은 7일만: S3 수명 주기 규칙(backups/ 7일)으로 지워요. 오래 두면 "탈퇴하면 지움"·"180일 뒤 파기" 약속이
// 백업 안에서 지켜지지 않아서예요(개인정보처리방침에 7일을 적음). 같은 날 다시 돌면 그날 파일을 덮어써요.
// 되살리기: npm run restore -- <백업 파일 또는 S3 키>  (restore.ts)
import { gzipSync, gunzipSync } from 'node:zlib';
import { db } from './db.ts';
import { files } from './files.ts';
import { today } from './days.ts';
import type { OrderDoc, UserDoc } from './types.ts';

export const BACKUP_DAYS = 7;
export const backupKey = (day: string) => `backups/${day.replace(/\./g, '-')}.json.gz`;

interface Backup { at: string; users: UserDoc[]; orders: OrderDoc[] }

/** 백업 파일 만들어 올리기. 몇 건 넣었는지 돌려줘요 */
export async function runBackup(now = Date.now(), key = backupKey(today(now))) {
  const b: Backup = { at: new Date(now).toISOString(), users: await db.all('users'), orders: await db.all('orders') };
  await files.put(key, gzipSync(JSON.stringify(b)), 'application/gzip');
  return { key, users: b.users.length, orders: b.orders.length };
}

/** 백업 파일 읽기 (모양이 다르면 오류) */
export function readBackup(data: Uint8Array): Backup {
  const b = JSON.parse(gunzipSync(data).toString('utf8')) as Backup;
  if (!b || !Array.isArray(b.users) || !Array.isArray(b.orders)) throw new Error('백업 파일 모양이 아니에요');
  return b;
}

/** 백업을 DB 에 다시 넣기. 같은 id 는 백업 값으로 덮어써요. apply=false 면 넣지 않고 건수만 */
export async function restore(b: Backup, apply: boolean) {
  if (apply) {
    for (const u of b.users) await db.put('users', u.email, u);
    for (const o of b.orders) await db.put('orders', o.id, o);
  }
  return { at: b.at, users: b.users.length, orders: b.orders.length };
}
