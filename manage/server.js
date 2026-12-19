import http from 'node:http';
import {existsSync} from 'node:fs';
import {readFile, writeFile, rename, mkdtemp, readdir, rm, copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {createHash} from 'node:crypto';
import {build} from '../build.mjs';
import {syncBox, boxConfigured} from './box.js';
import {publish} from './publish.js';

const here = fileURLToPath(new URL('.', import.meta.url));
process.chdir(here);
if (existsSync('.env')) process.loadEnvFile();
const port = Number(process.env.PORT || 4320);
const host = '127.0.0.1:' + port;
const origin = 'http://' + host;
const cloud = process.env.CODESPACES === 'true' && process.env.CODESPACE_NAME && process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
const cloudHost = cloud && process.env.CODESPACE_NAME + '-' + port + '.' + cloud;
const hosts = new Set(cloud ? [host, 'localhost:' + port, cloudHost] : [host]);
const origins = new Set(cloud ? [origin, 'https://' + cloudHost] : [origin]);
const box = boxConfigured();
const github = Boolean(process.env.LAB_GITHUB_TOKEN);
const autoPhotos = box && github && process.env.BOX_AUTO_PUBLISH === 'true';
const adminFiles = new Set([
  'admin.html','admin.js','admin.css','sample.csv',
  'node_modules/papaparse/papaparse.min.js',
  'node_modules/pdfjs-dist/build/pdf.mjs','node_modules/pdfjs-dist/build/pdf.worker.mjs'
]);
const types = {
  '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css',
  '.csv':'text/csv', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png',
  '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.avif':'image/avif',
  '.woff2':'font/woff2', '.woff':'font/woff', '.ico':'image/x-icon', '.xml':'application/xml',
  '.pdf':'application/pdf', '.txt':'text/plain', '.webmanifest':'application/manifest+json'
};
const sha = raw => createHash('sha256').update(raw).digest('hex');

async function render(data) {
  const temp = await mkdtemp(join(here, '.preview-'));
  const output = join(temp,'site');
  const files = new Map();
  async function collect(prefix = '') {
    for (const entry of await readdir(join(output, prefix), {withFileTypes:true})) {
      const path = prefix + entry.name;
      if (path === '.nojekyll') {
        files.set(path, Buffer.alloc(0));
        continue;
      }
      if (entry.name.startsWith('.') || adminFiles.has(path) || path === 'data.json') {
        throw Error('配信対象外のファイルが含まれています。');
      }
      if (entry.isDirectory()) {
        await collect(path + '/');
      } else if (entry.isFile() && Object.hasOwn(types, extname(path).toLowerCase())) {
        files.set(path, await readFile(join(output, path)));
      } else throw Error('出力ファイルの形式を確認してください。' + path);
    }
  }
  try {
    await build(data,output);
    await collect();
    if (!files.has('index.html')) throw Error('トップページが生成されませんでした。');
    return files;
  } finally {
    await rm(temp,{recursive:true,force:true});
  }
}

if (!existsSync('data.json')) {
  await copyFile('initial.json', 'data.json');
  if (!existsSync('.sync-base')) await copyFile('initial.commit', '.sync-base');
}
const initial = await readFile('data.json');
let data = JSON.parse(initial);
let revision = sha(initial);
let pages = await render(data);
let busy = false;
let syncStatus = '';
const state = () => JSON.stringify({data, revision, github, box, autoPhotos, syncStatus});

function changeMembers(current, rows) {
  if (!Array.isArray(rows) || !rows.length) throw Error('名簿の列と行を確認してください。');
  const members = new Map(current.map(m => [m.id,m]));
  const seen = new Set();
  for (const row of rows) {
    if (!row.name?.trim() || !row.role?.trim() || !row.id || !/^[A-Za-z0-9_-]+$/.test(row.id)
        || ['index','alumni'].includes(row.id.toLowerCase()) || seen.has(row.id.toLowerCase())
        || !['current','former'].includes(row.status)) throw Error('ID、氏名、身分、在籍区分を確認してください。');
    seen.add(row.id.toLowerCase());
    const person = {...members.get(row.id)};
    for (const key of ['id','name','en','role','topic','roleEn','topicEn','status']) {
      if (typeof row[key] === 'string') person[key] = row[key].trim();
    }
    members.set(row.id,person);
  }
  if (new Set([...members.keys()].map(id => id.toLowerCase())).size !== members.size) {
    throw Error('大文字・小文字だけが異なる ID があります。');
  }
  return [...members.values()];
}

async function update(input) {
  const next = {...data};
  if (input.sync) {
    next.photos = await syncBox(data.photos);
  } else if (input.members) {
    next.members = changeMembers(data.members, input.members);
  } else if (input.paper) {
    const {ids, title, year, doi = '', authors = '', journal = ''} = input.paper;
    if (!title?.trim() || !/^\d{4}$/.test(year) || !ids?.length || !ids.every(id => data.members.some(m => m.id === id))
        || (doi && !/^10\.\d{4,9}\/\S+$/.test(doi))) throw Error('書誌情報と著者を確認してください。');
    if (data.papers.some(p => (doi && p.doi?.toLowerCase() === doi.toLowerCase())
        || p.title.toLowerCase() === title.toLowerCase())) throw Error('同じ論文が登録されています。');
    next.papers = [...data.papers,{title,year,ids,doi,authors,journal}];
  } else if (input.photo) {
    const {name, src, album} = input.photo;
    if (!name || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(src) || ![0,1,2,3].includes(album)) {
      throw Error('画像と分類を確認してください。');
    }
    next.photos = [...data.photos,{src, name, album}];
  } else throw Error('入力を確認してください。');
  const raw = JSON.stringify(next,null,2) + '\n';
  if (sha(raw) !== revision) {
    const generated = await render(next);
    await writeFile('data.json.tmp',raw);
    await rename('data.json.tmp','data.json');
    pages = generated;
    data = next;
    revision = sha(raw);
  }
  if (input.sync) syncStatus = '前回の同期　' + new Date().toLocaleString('ja-JP');
}

async function apply(input, publishOnline = false, scheduled = false) {
  if (busy) throw Error('更新中です。完了後に再試行してください。');
  busy = true;
  try {
    if (input.revision !== revision || revision !== sha(await readFile('data.json'))) {
      throw Error('別の更新がありました。画面を再読み込みしてください。手動でデータを編集した場合はサーバーを再起動してください。');
    }
    if (publishOnline) return await publish(pages);
    const prior = pages;
    await update(input);
    if (scheduled && autoPhotos && prior !== pages) {
      syncStatus += '　' + await publish(pages, prior);
    }
    return state();
  } finally {
    busy = false;
  }
}

const server = http.createServer(async (req,res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (!hosts.has(req.headers.host)) return res.writeHead(403).end();
  try {
    const path = decodeURIComponent(new URL(req.url,origin).pathname.slice(1));
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (cloud && path === '') return res.writeHead(302, {Location:'/admin.html'}).end();
      if (path === 'api/state') return res.writeHead(200,{'Content-Type':'application/json'}).end(state());
      const name = path === '' || path.endsWith('/') ? path + 'index.html' : path;
      if (pages.has(path + '/index.html')) return res.writeHead(302, {Location:'/' + path + '/'}).end();
      const bytes = adminFiles.has(name) ? await readFile(name) : pages.get(name);
      if (!bytes) return res.writeHead(404).end();
      return res.writeHead(200,{'Content-Type':types[extname(name).toLowerCase()] || 'application/octet-stream'}).end(bytes);
    }
    if (req.method !== 'POST' || !['api/save','api/github'].includes(path) || !origins.has(req.headers.origin)
        || req.headers['content-type'] !== 'application/json') return res.writeHead(403).end();
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 8000000) throw Error('送信サイズが大きすぎます。');
    }
    const result = await apply(JSON.parse(body), path === 'api/github');
    res.writeHead(200,{'Content-Type':path === 'api/github' ? 'text/plain; charset=utf-8' : 'application/json'}).end(result);
  } catch (error) { res.writeHead(400,{'Content-Type':'text/plain; charset=utf-8'}).end(error.message); }
});

server.listen(port,'127.0.0.1', () => {
  console.log((cloud ? 'https://' + cloudHost : origin) + '/admin.html');
  if (process.argv.includes('--open') && process.platform === 'win32') {
    import('node:child_process').then(({execFile}) => execFile('explorer.exe', [origin + '/admin.html']));
  }
  if (box) setInterval(async () => {
    try { await apply({sync:true, revision},false,true); }
    catch (error) {
      syncStatus = '前回の同期失敗　' + error.message;
      console.error(syncStatus);
    }
  },3600000);
});
