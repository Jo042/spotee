import { testDatabaseUrl } from './test-database';

const url = testDatabaseUrl();

// 同時実行のテストは、待たせたリクエストの数だけ接続を使う。
// 既定の接続数はマシンの CPU 数で変わるため、固定しておく
const pooledUrl = new URL(url);
pooledUrl.searchParams.set('connection_limit', '10');

process.env.DATABASE_URL = pooledUrl.toString();
process.env.DIRECT_URL = url;
