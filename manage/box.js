const albums = ['学会発表','交流','研究室旅行','授与式・歓送迎会'];

export function boxConfigured() {
  return ['BOX_CLIENT_ID','BOX_CLIENT_SECRET','BOX_ENTERPRISE_ID','BOX_FOLDER_ID'].every(k => process.env[k]);
}

export async function syncBox(previous) {
  if (!boxConfigured()) throw Error('Box の接続設定が必要です。');
  const auth = await fetch('https://api.box.com/oauth2/token', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(30000),
    body:new URLSearchParams({
      grant_type:'client_credentials',
      client_id:process.env.BOX_CLIENT_ID,
      client_secret:process.env.BOX_CLIENT_SECRET,
      box_subject_type:'enterprise',
      box_subject_id:process.env.BOX_ENTERPRISE_ID
    })
  });
  if (!auth.ok) throw Error('Box の認証に失敗しました。');
  const token = (await auth.json()).access_token;
  async function get(path) {
    const res = await fetch('https://api.box.com/2.0/' + path, {
      headers:{Authorization:'Bearer ' + token},
      signal:AbortSignal.timeout(30000)
    });
    if (!res.ok) throw Error('Box を読み取れません。接続設定とフォルダーのアクセス権を確認してください。');
    return res;
  }
  async function entries(id) {
    const query = new URLSearchParams({limit:100, usemarker:true, fields:'id,name,type,etag'});
    const all = [];
    while (true) {
      const response = await get('folders/' + encodeURIComponent(id) + '/items?' + query);
      const page = await response.json();
      all.push(...page.entries);
      if (!page.next_marker) return all;
      query.set('marker', page.next_marker);
    }
  }
  const root = await entries(process.env.BOX_FOLDER_ID);
  const folders = root.filter(x => x.type === 'folder' && albums.includes(x.name));
  if (!folders.length) throw Error('Box に対象カテゴリのフォルダーがありません。');
  const cache = new Map(previous.filter(p => p.boxId).map(p => [p.boxId, p]));
  const result = previous.filter(p => !p.boxId);
  for (const folder of folders) {
    for (const file of await entries(folder.id)) {
      if (file.type !== 'file' || !/\.(jpe?g|png)$/i.test(file.name)) continue;
      const old = cache.get(file.id);
      let src = old?.src;
      if (!src || !file.etag || file.etag !== old.etag) {
        const res = await get('files/' + file.id + '/thumbnail.jpg?min_width=256&max_width=1024');
        if (res.status !== 200 || !res.headers.get('content-type')?.startsWith('image/jpeg')) {
          throw Error('Box の画像を準備中です。後で再試行してください。');
        }
        src = 'data:image/jpeg;base64,' + Buffer.from(await res.arrayBuffer()).toString('base64');
      }
      result.push({src, name:file.name, boxId:file.id, etag:file.etag, album:albums.indexOf(folder.name)});
    }
  }
  return result;
}
