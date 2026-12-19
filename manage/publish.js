import {createHash} from 'node:crypto';
import {readFile, writeFile, rename} from 'node:fs/promises';

const repo = 'https://api.github.com/repos/JAISToshima-aso-lab/prototype_hatakeyama';
const api = async (path, method = 'GET', body) => {
  const response = await fetch(repo + path, {
    method,
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + process.env.LAB_GITHUB_TOKEN,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) {
    if ([409, 422].includes(response.status)) throw Error('GitHub 側に変更があります。最新版を確認してください。');
    throw Error('GitHub への接続に失敗しました。権限とリポジトリを確認してください（' + response.status + '）。');
  }
  return response.json();
};

const remember = async sha => {
  await writeFile('.sync-base.tmp', sha + '\n');
  await rename('.sync-base.tmp', '.sync-base');
};

function blobHash(bytes) {
  return createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
}

export async function publish(files, beforePhotoSync) {
  if (!process.env.LAB_GITHUB_TOKEN) throw Error('GitHub 未接続です。');
  const base = await readFile('.sync-base','utf8').catch(() => '');
  if (!/^[a-f0-9]{40}$/.test(base.trim())) throw Error('初回公開時の基準コミットを .sync-base に保存してください。');
  const {object: head} = await api('/git/ref/heads/main');
  const current = await api('/git/trees/' + head.sha + '?recursive=1');
  if (current.truncated) throw Error('GitHub のファイル一覧をすべて取得できませんでした。');
  const existing = new Map(current.tree.filter(item => item.type !== 'tree').map(item => [item.path, item]));
  if (beforePhotoSync) {
    // Never include pending edits in an automatic photo update.
    for (const [path, bytes] of beforePhotoSync) {
      if (existing.get(path)?.sha !== blobHash(bytes)) throw Error('未公開の編集があるため自動公開を保留しました。プレビューを確認してください。');
    }
    for (const path of existing.keys()) {
      if (/^(?:en\/)?member-[\w-]+\.html$|^assets\/photo-[a-f0-9]{24}\.jpg$/.test(path) && !beforePhotoSync.has(path)) {
        throw Error('公開ファイルと手元のデータが一致しないため自動公開を保留しました。');
      }
    }
  }
  const changes = [];
  for (const [path, bytes] of files) {
    const hash = blobHash(bytes);
    if (existing.get(path)?.sha !== hash) changes.push({path, bytes});
    existing.delete(path);
  }
  // Only member pages and generated photos have variable paths.
  const obsolete = [...existing.keys()].filter(path =>
    /^(?:en\/)?member-[\w-]+\.html$/.test(path) || /^assets\/photo-[a-f0-9]{24}\.jpg$/.test(path)
  );
  const tree = obsolete.map(path => ({path, mode:'100644', type:'blob', sha:null}));
  if (!changes.length && !tree.length) {
    await remember(head.sha);
    return 'サイトは GitHub と同じ内容です。';
  }
  if (head.sha !== base.trim()) throw Error('前回の公開後に main が変更されました。GitHub の最新版を確認してください。');
  for (const {path, bytes} of changes) {
    const item = {path, mode:'100644', type:'blob'};
    if (/\.(html|css|js|xml|txt)$/.test(path) && bytes.length < 500000) {
      item.content = bytes.toString('utf8');
    } else {
      const blob = await api('/git/blobs', 'POST', {content:bytes.toString('base64'), encoding:'base64'});
      item.sha = blob.sha;
    }
    tree.push(item);
  }
  const root = await api('/git/trees', 'POST', {base_tree:current.sha, tree});
  const commit = await api('/git/commits', 'POST', {
    message:'研究室サイトの公開ページを更新', tree:root.sha, parents:[head.sha]
  });
  // A concurrent, divergent push is rejected rather than overwritten.
  await api('/git/refs/heads/main', 'PATCH', {sha:commit.sha, force:false});
  await remember(commit.sha);
  return 'GitHub に保存しました。公開サイトへの反映には数分かかる場合があります。';
}
