import path from 'node:path';
import fs from 'node:fs';
const url=new URL(process.env.DATABASE_URL);
if (url.protocol!=='postgresql:'||url.hostname!=='127.0.0.1'||url.username!=='ppcheck'||
    url.password!==process.env.PGPASSWORD||url.port!==process.env.PGPORT||!/^\/pptest\d+$/.test(url.pathname)) throw Error('Unverified fixture');
process.chdir(process.env.PP_SCRATCH);
if(path.resolve(process.cwd())!==path.resolve(process.env.PP_TEST_ROOT,'testrun')||fs.existsSync(path.join(process.cwd(),'pnpm-workspace.yaml'))) throw Error('Wrong scratch directory');
globalThis.fetch=async()=>{throw Error('Offline fixture')};
