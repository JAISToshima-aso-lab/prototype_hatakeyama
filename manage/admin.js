const el = id => document.getElementById(id);
function showSection() {
  const page = [...document.querySelectorAll('section')].find(s => '#' + s.id === location.hash) || el('members');
  for (const section of document.querySelectorAll('section')) section.hidden = section !== page;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + page.id) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
}
showSection();
window.addEventListener('hashchange', showSection);
const response = await fetch('/api/state');
if (!response.ok) throw Error('データを取得できません。');
let state = await response.json();
let candidates = null;
let reading = false;

function action(id, out, callback) {
  el(id).onclick = async () => {
    el(id).disabled = true;
    try { await callback(); }
    catch (error) { el(out).textContent = error.message; }
    finally { el(id).disabled = id === 'saveMembers' && !candidates; }
  };
}
async function request(path, change) {
  const res = await fetch('/api/' + path, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision:state.revision, ...change})
  });
  if (!res.ok) throw Error(await res.text());
  return res;
}
async function save(change) {
  state = await (await request('save',change)).json();
}
function authors(text = '') {
  const normalize = s => s.toLowerCase().replace(/[\s,.-]/g,'');
  const source = normalize(text);
  el('authors').replaceChildren();
  for (const m of state.data.members) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = m.id;
    input.checked = [m.name,m.en].some(n => n && source.includes(normalize(n)));
    label.append(input,' ' + m.name + ' ' + (m.en || '') + '　' + m.role);
    el('authors').append(label);
  }
}
authors();
el('push').disabled = !state.github;
if (!state.github) el('message').textContent = '公開にはこの環境で GitHub の接続設定が必要です。';
action('push','message',async () => {
  if (!confirm('名簿、研究業績、写真を含むプレビューの内容を一般公開しますか？')) return;
  el('message').textContent = 'GitHub に保存しています…';
  el('message').textContent = await (await request('github',{})).text();
});

const required = ['id','name','en','role','topic','status'];
const fields = [...required,'roleEn','topicEn'];
action('export','changes',() => {
  const csv = Papa.unparse(state.data.members,{escapeFormulae:true, columns:fields});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv'}));
  a.download = 'members.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1000);
});
el('csv').onchange = async e => {
  el('saveMembers').disabled = true;
  candidates = null;
  el('changes').textContent = '';
  const file = e.target.files[0];
  if (!file) return;
  const parsed = Papa.parse(await file.text(), {
    header:true, skipEmptyLines:'greedy', delimiter:',', transform:v => v.trim()
  });
  if (el('csv').files[0] !== file) return;
  const rows = parsed.data;
  const ids = new Set(rows.map(m => m.id?.toLowerCase()));
  const keys = parsed.meta.fields || [];
  if (!rows.length || parsed.errors.length || ids.size !== rows.length || keys.some(k => !fields.includes(k))
      || required.some(k => !keys.includes(k))
      || rows.some(m => !m.name || !m.role || !m.id || !/^[A-Za-z0-9_-]+$/.test(m.id)
        || ['alumni','index'].includes(m.id.toLowerCase()) || !['current','former'].includes(m.status)
        || Object.values(m).some(v => v.includes('�')))) {
    el('changes').textContent = '見本と同じ列名、重複しない半角英数字の ID、氏名、身分、在籍区分、文字コードを確認してください。';
    return;
  }
  const byId = new Map(state.data.members.map(m => [m.id,m]));
  const changes = [];
  for (const m of rows) {
    const old = byId.get(m.id);
    const diff = keys.filter(k => (old?.[k] ?? '') !== m[k]).map(k => k + ' ' + (old?.[k] || '—') + ' → ' + m[k]);
    if (diff.length) changes.push((old ? '更新 ' : '追加 ') + m.id + ' ' + m.name + '　' + diff.join(' / '));
  }
  el('changes').textContent = changes.join('\n') || '変更はありません。';
  if (changes.length) {
    candidates = rows;
    el('saveMembers').disabled = false;
  }
};
action('saveMembers','changes',async () => {
  if (!candidates) return;
  await save({members:candidates});
  candidates = null;
  authors(el('authorNames').value);
  el('csv').value = '';
  el('changes').textContent = '名簿を保存しました。プレビューで確認できます。';
});

function doi() {
  return el('doi').value.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i,'').toLowerCase();
}
function processing(isBusy) {
  reading = isBusy;
  for (const id of ['pdf','lookup','paper']) el(id).disabled = isBusy;
}
el('pdf').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  processing(true);
  for (const id of ['title','year','doi','authorNames','journal','paperState']) el(id).value = '';
  authors();
  el('pdfState').textContent = 'PDF を読み取っています…';
  let task;
  try {
    const lib = await import('./node_modules/pdfjs-dist/build/pdf.mjs');
    lib.GlobalWorkerOptions.workerSrc = './node_modules/pdfjs-dist/build/pdf.worker.mjs';
    task = lib.getDocument({data:await file.arrayBuffer()});
    const doc = await task.promise;
    const first = await doc.getPage(1);
    const text = (await first.getTextContent()).items.map(x => x.str).join(' ');
    const info = (await doc.getMetadata()).info;
    el('title').value = info.Title || '';
    el('doi').value = text.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i)?.[0].replace(/[.,;]+$/,'') || '';
    el('year').value = text.match(/\b(?:19|20)\d\d\b/)?.[0] || '';
    authors(text);
    el('pdfState').textContent = '候補を入力しました。DOI、出版年、著者をご確認ください。';
  } catch {
    el('pdfState').textContent = 'PDF を読み取れませんでした。DOI または書誌情報を入力してください。';
  } finally {
    processing(false);
    await task?.destroy();
  }
};
action('lookup','pdfState',async () => {
  const key = doi();
  if (!/^10\.\d{4,9}\/\S+$/.test(key)) throw Error('DOI を確認してください。');
  processing(true);
  try {
    el('pdfState').textContent = '書誌情報を取得しています…';
    const res = await fetch('https://api.crossref.org/works/' + encodeURIComponent(key),{signal:AbortSignal.timeout(15000)});
    if (!res.ok) throw Error('取得できませんでした。書誌情報を直接入力できます。');
    const {message:p} = await res.json();
    if (key !== doi()) throw Error('DOI が変更されたため再度取得してください。');
    el('title').value = p.title?.[0] || '';
    el('year').value = p.published?.['date-parts']?.[0]?.[0] || '';
    el('journal').value = p['container-title']?.[0] || '';
    const names = (p.author || []).map(m => m.name || [m.given,m.family].filter(Boolean).join(' ')).join(', ');
    el('authorNames').value = names;
    authors(names);
    el('pdfState').textContent = 'Crossref から取得しました。書誌情報と追加先をご確認ください。';
  } finally { processing(false); }
});
action('paper','paperState',async () => {
  if (reading) return;
  const ids = [...document.querySelectorAll('#authors input:checked')].map(x => x.value);
  const title = el('title').value.trim();
  const year = el('year').value;
  const key = doi();
  if (!title || !year || !el('year').checkValidity() || !ids.length || (key && !/^10\.\d{4,9}\/\S+$/.test(key))) {
    throw Error('論文名、出版年、著者、入力した DOI をご確認ください。');
  }
  await save({paper:{ids,title,year,doi:key,authors:el('authorNames').value.trim(),journal:el('journal').value.trim()}});
  el('paperState').textContent = '研究業績と選択したメンバーのページに追加しました。';
});

el('boxState').textContent = state.box ? 'サーバー起動中は 1 時間ごとに同期します。' + (state.autoPhotos ? '写真の自動公開が有効です。' : '公開は手動です。') + state.syncStatus : 'Box 未接続。手元の写真を追加できます。';
el('sync').disabled = !state.box;
action('sync','boxState',async () => {
  el('boxState').textContent = '同期しています…';
  await save({sync:true});
  el('boxState').textContent = state.syncStatus + '　写真は合計 ' + state.data.photos.length + ' 枚です。';
});
action('addPhoto','photoState',async () => {
  const file = el('photo').files[0];
  if (!file) throw Error('写真を選んでください。');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1,1280 / Math.max(bitmap.width,bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  bitmap.close();
  const album = el('album').selectedIndex;
  const name = el('caption').value.trim() || el('album').selectedOptions[0].textContent;
  await save({photo:{src:canvas.toDataURL('image/jpeg',.82),name,album}});
  el('photoState').textContent = '写真を追加しました。';
  el('photo').value = '';
  el('caption').value = '';
});
