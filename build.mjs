import { mkdir, writeFile, copyFile, readFile, readdir, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const home = fileURLToPath(new URL('.', import.meta.url));
const json = async path => JSON.parse(await readFile(join(home, path), 'utf8'));
const labLinks = [
  [
    "https://www.jaist-oshima-labo.com/日本語-ホーム/メンバー/過去に在籍されていた方/",
    "https://www.jaist-oshima-labo.com/日本語-ホーム/メンバー/",
    "https://www.jaist-oshima-labo.com/日本語-ホーム/アクセス/",
    "https://www.jaist-oshima-labo.com/日本語-ホーム/研究室の風景/学会発表/",
    "https://www.jaist-oshima-labo.com/日本語-ホーム/研究室の風景/交流/",
    "https://www.jaist-oshima-labo.com/日本語/研究室の風景/研究室旅行/",
    "https://www.jaist-oshima-labo.com/日本語-ホーム/研究室の風景/授与式-歓送迎会/"
  ],
  [
    "https://www.jaist-oshima-labo.com/english/member/past-member/",
    "https://www.jaist-oshima-labo.com/english/member/",
    "https://www.jaist-oshima-labo.com/english/access/",
    "https://www.jaist-oshima-labo.com/english/scenery/conference/",
    "https://www.jaist-oshima-labo.com/english/scenery/exchange/",
    "https://www.jaist-oshima-labo.com/日本語/研究室の風景/研究室旅行/",
    "https://www.jaist-oshima-labo.com/english/scenery/ceremoney-and-party/"
  ]
];
const albums = [
  ['conferences','学会発表','Conferences'],
  ['exchange','交流','Exchange'],
  ['trips','研究室旅行','Lab trips'],
  ['ceremonies','授与式・歓送迎会','Ceremonies and parties']
];
const esc = x => String(x ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
function external(s) {
  const url = new URL(s);
  if (url.protocol !== 'https:') throw Error('HTTPS のリンクを指定してください。');
  return esc(url.href);
}
const arrow = '<svg aria-hidden="true" width="24" height="16" viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 8h21m-7-6 7 6-7 6"/></svg>';
const dotLogo = '<svg aria-hidden="true" viewBox="0 0 44 44" width="44" height="44" fill="currentColor"><circle cx="6" cy="6" r="4"/><circle cx="22" cy="6" r="5"/><circle cx="38" cy="6" r="4"/><circle cx="6" cy="22" r="5"/><circle cx="22" cy="22" r="7" fill="var(--accent)"/><circle cx="38" cy="22" r="5"/><circle cx="6" cy="38" r="4"/><circle cx="22" cy="38" r="5"/><circle cx="38" cy="38" r="4"/></svg>';
const more = (href, label) => `<a class="more" href="${href}">${esc(label)}${arrow}</a>`;
const number = i => String(i+1).padStart(2, '0');
const date = x => `<time datetime="${esc(x)}">${esc(x.replaceAll('-','.'))}</time>`;
const memberURL = m => 'member-' + m.id + '.html';

export async function build(data, outputDir) {
  const { news, topics, talks } = await json('content.json');
  const { members } = data;
  const ids = new Set();
  for (const m of members) {
    if (!/^[a-z0-9_-]+$/i.test(m.id) || ids.has(m.id.toLowerCase())) throw Error('メンバーIDが不正または重複しています。');
    ids.add(m.id.toLowerCase());
  }
  const papers = [...data.papers].reverse().sort((a,b)=> Number(b.year) - Number(a.year));
  const emit = (file, html) => writeFile(join(outputDir,file),html);
  await mkdir(join(outputDir,'en'),{recursive:true});
  await mkdir(join(outputDir,'assets'),{recursive:true});
  await emit('.nojekyll','');
  for (const file of ['theme.css','layout.css','lattice.jpg']) {
    await copyFile(join(home,'assets',file), join(outputDir,'assets',file));
  }
  const photos = [];
  for (const photo of data.photos ?? []) {
    const match = /^data:image\/jpeg;base64,([a-z0-9+/]+={0,2})$/i.exec(photo.src);
    if (!match || ![0,1,2,3].includes(photo.album)) throw Error('写真データまたは分類を確認してください。');
    const bytes = Buffer.from(match[1], 'base64');
    if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) throw Error('JPEG ファイルを指定してください。');
    const path = 'assets/photo-' + createHash('sha256').update(bytes).digest('hex').slice(0,24) + '.jpg';
    await emit(path,bytes);
    photos.push({path, album:photo.album, name:photo.boxId ? '' : photo.name});
  }
  for (const en of [false,true]) {
    const t = (ja,eng) => en ? eng : ja;
    const field = (obj,key) => esc((en && obj[key+'En']) || obj[key]);
    const name = m => esc(en && m.en || m.name);
    const lang = t('ja','en');
    const prefix = t('','../');
    const [oldAlumni,oldMembers,oldAccess,...oldAlbums] = labLinks[+en];
    const lab = t('大島・麻生研究室','Oshima–Aso Laboratory');
    const uni = t('北陸先端科学技術大学院大学','Japan Advanced Institute of Science and Technology');
    const intro = t('透過電子顕微鏡の中で材料を引き伸ばしたり、電流を流したりしながら、原子の並びを観察します。材料の強さや電気の流れやすさが、どのような構造から生まれるのかを調べています。','We stretch materials or pass a current through them inside a transmission electron microscope. Watching individual atoms rearrange helps us understand what gives a material its strength and how it conducts electricity.');
    const nav = [
      ['research','研究内容','Research'],['papers','研究業績','Publications'],
      ['talks','学会発表','Talks'],['members','メンバー','Members'],
      ['gallery','研究室の風景','Lab life'],['access','アクセス','Access']
    ];
    const navItems = active => nav.map(([file,ja,eng])=>`<a href="${file}.html"${active===file?' aria-current="page"':''}>${t(ja,eng)}</a>`).join('');
    const brand = `<a href="index.html" class="brand">${dotLogo}<span><small>${t(uni,'JAIST')}</small><b>${lab}</b></span></a>`;
    const pages = new Map();
    function page(key, ja, eng, html, active=key) {
      const title = esc(t(ja,eng));
      const top = key==='index';
      const path = key+'.html';
      const target = t('en/','../')+path;
      const parent = active!==key && nav.find(n=>n[0]===active);
      const menu = navItems(active);
      const body = top ? html : `<div class="banner"><div class="wrap">
        <div class="crumb"><a href="index.html">${t('ホーム','Home')}</a>${parent ? ' / <a href="'+active+'.html">'+t(parent[1],parent[2])+'</a>':''}</div>
        <h1>${title}</h1>${en?'':'<p class="kicker">'+esc(eng)+'</p>'}</div></div>
        <div class="wrap inner">${html}</div>`;
      pages.set(path, `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${top?intro:title+' | '+lab+' | JAIST'}">
<title>${top?'':title+' | '}${lab} | JAIST</title>
<link rel="alternate" hreflang="${t('en','ja')}" href="${target}">
<link rel="stylesheet" href="${prefix}assets/theme.css">
<link rel="stylesheet" href="${prefix}assets/layout.css">
</head>
<body>
<a class="skip" href="#main">${t('本文へ','Skip to content')}</a>
<header><div class="bar">${brand}
<nav class="desktop">${menu}</nav>
<div class="lang"><a lang="ja" href="${t(path,target)}"${en?'':' aria-current="page"'}>JA</a><span></span><a lang="en" href="${t(target,path)}"${en?' aria-current="page"':''}>EN</a></div>
<details class="mobile"><summary aria-label="${t('メニュー','Menu')}"><i></i></summary><nav>${menu}</nav></details>
</div></header>
<main id="main">${body}</main>
<footer><div class="wrap"><div class="foot">${brand}<nav>${navItems('')}</nav></div>
<div class="fine"><span>© Oshima–Aso Laboratory, JAIST</span><a href="https://www.jaist.ac.jp/${t('','english/')}">${uni} ↗</a></div></div></footer>
</body>
</html>
`);
    }

    const newsRows = n => `<div class="rows news">${news.slice(0,n).map(item=>`<a href="${external(item.url)}">${date(item.date)}<span>${field(item,'title')}</span>${arrow}</a>`).join('')}</div>`;
    const topicRows = `<div class="rows topics">${topics.map((r,i)=>`<a href="research-${r.slug}.html"><small>${number(i)}</small><span>${field(r,'title')}</span>${arrow}</a>`).join('')}</div>`;
    const heading = (eng,ja) => `<h2>${eng}<em>.</em></h2>${en?'':'<p class="sub">'+ja+'</p>'}`;
    page('index',lab,lab,`<section class="hero"><div class="wrap">
      <p class="kicker">${t('Oshima–Aso Laboratory','JAIST · Oshima–Aso Laboratory')}</p>
      <h1>${t('原子・ナノスケールの<br>材料科学を探究する。','Materials science<br>at the atomic scale.')}</h1>
      <p class="tag">${t('北陸先端科学技術大学院大学（JAIST）<br>ナノ物性顕微探索研究室','Japan Advanced Institute of Science and Technology')}</p>
      <a class="cta" href="research.html">${t('研究内容を見る','Explore our research')}${arrow}</a>
    </div></section>
    <section class="wrap split"><div>${heading('News','お知らせ')}${more('news.html',t('お知らせ一覧','All news'))}</div>${newsRows(3)}</section>
    <section class="tint"><div class="wrap split"><div>${heading('Research','研究室紹介')}${more('about.html',t('研究室について','About the lab'))}</div><div><p class="intro">${intro}</p>${topicRows}</div></div></section>
    <section class="wrap split"><div>${heading('Explore','研究室を知る')}</div><div class="rows topics">${nav.slice(1).map(([file,ja,eng])=>`<a href="${file}.html"><span>${t(ja,eng)}</span>${arrow}</a>`).join('')}</div></section>`);
    page('news','お知らせ','News',newsRows(news.length));
    page('about','研究室紹介','About the laboratory',`<h2>${lab}</h2><p class="intro">${intro}</p><div class="links">${more('research.html',t('研究テーマ','Research topics'))}${more('members.html',t('メンバー','Members'))}${more('access.html',t('見学・お問い合わせ','Visit the lab'))}</div>`,'research');
    page('research','研究内容','Research',`<p class="intro">${intro}</p>${more('about.html',t('研究室紹介','About the lab'))}<h2>${t('研究テーマ','Research topics')}</h2>${topicRows}`);
    for (const r of topics) {
      page('research-'+r.slug,r.title,r.titleEn,`<p class="intro">${field(r,'text')}</p><div class="links">${more(external(r.url),t('現行サイトで詳しく読む ↗','Lab research details (Japanese) ↗'))}${more('papers.html',t('主な業績','Selected publications'))}</div>
      <h2>${t('研究テーマ一覧','Research topics')}</h2>${topicRows}`,'research');
    }

    function paperList(list) {
      if (!list.length) return `<p>${t('掲載中の論文はありません。','No publications are listed yet.')}</p>`;
      return list.map(p=>{
        const href = p.doi ? 'https://doi.org/'+p.doi : p.url;
        return `<article class="record"><small>${esc(p.year)}</small><div>
          <h3 lang="en">${href ? '<a href="'+external(href)+'">'+esc(p.title)+' ↗</a>':esc(p.title)}</h3>
          <p class="muted">${esc(p.authors)}</p><strong>${esc(p.journal)}</strong>
          ${p.summary?'<p>'+field(p,'summary')+'</p>':''}
          <div class="people">${members.filter(m=>p.ids.includes(m.id)).map(m=>`<a href="${memberURL(m)}">${name(m)}</a>`).join('')}
          ${p.doi ? '<a href="'+external(href)+'">DOI '+esc(p.doi)+' ↗</a>' : ''}</div></div></article>`;
      }).join('');
    }
    page('papers','研究業績','Publications',`<h2>${t('主な論文','Selected papers')}</h2>${paperList(papers.filter(p=>+p.year>=2020))}
      <div class="links">${more('archive.html',t('2019年以前の論文','Papers before 2020'))}${more('talks.html',t('学会発表','Conference talks'))}</div>`);
    page('archive','2019年以前の論文','Publications before 2020',paperList(papers.filter(p=>+p.year<2020))+more('papers.html',t('研究業績一覧','Recent publications')),'papers');
    const talkList = list => list.map(s=>`<article class="record">${date(s.date)}<div><h3><a href="${external(s.url)}">${field(s,'title')} ↗</a></h3><p>${field(s,'speaker')} · ${field(s,'event')}</p></div></article>`).join('');
    page('talks','学会発表','Conference talks',talkList(talks)+more('gallery-conferences.html',t('学会の様子','Conference photos')));
    function roster(list) {
      return list.map(m=>`<a class="person" href="${memberURL(m)}"><small>${field(m,'role')}</small>
        <div><h3>${name(m)}</h3><p>${field(m,'topic')}</p></div>${arrow}</a>`).join('');
    }
    const current = members.filter(m=>m.status==='current');
    page('members','メンバー','Members',roster(current)+`<div class="links">${more(external(oldMembers),t('教員・研究員・学生の全名簿 ↗','Full roster on the lab website ↗'))}${more('alumni.html',t('過去に在籍された方','Past members'))}</div>`);
    page('alumni','過去に在籍された方','Past members',roster(members.filter(m=>m.status==='former'))+more(external(oldAlumni),t('現行サイトで卒業生・修了生を見る ↗','Alumni on the lab website ↗')),'members');
    for (const m of members) {
      const entries = talks.filter(s=>s.speaker===m.name);
      page('member-'+m.id,m.name,m.en||m.name,`<h2>${field(m,'role')}${m.status==='former'?t('（過去に在籍）',' (former member)'):''}</h2>
        <p class="intro">${field(m,'topic')}</p><h2>${t('論文','Publications')}</h2>${paperList(papers.filter(p=>p.ids.includes(m.id)))}
        ${entries.length?'<h2>'+t('学会発表','Talks')+'</h2>'+talkList(entries):''}
        ${more('members.html',t('メンバー一覧','Members'))}`,'members');
    }
    const albumList = `<div class="rows topics">${albums.map(([slug,ja,eng],i)=>{
      const first = photos.find(p=>p.album===i);
      return `<a href="gallery-${slug}.html">${first?'<img loading="lazy" width="116" height="78" alt="" src="'+prefix+first.path+'">':'<small>'+number(i)+'</small>'}<span>${t(ja,eng)}</span>${arrow}</a>`;
    }).join('')}</div>`;
    page('gallery','研究室の風景','Lab life',albumList);
    albums.forEach(([slug,ja,eng],i)=>{
      const list = photos.filter(p=>p.album===i);
      const strip = list.length ? `<div class="photos">${list.map((p,j)=>`<figure><a href="${prefix+p.path}"><img loading="lazy" alt="${esc(p.name||t(ja,eng)+' '+number(j))}" src="${prefix+p.path}"></a><figcaption>${esc(p.name)}</figcaption></figure>`).join('')}</div>` : '';
      page('gallery-'+slug,ja,eng,strip+more(external(oldAlbums[i]),t(ja+'の写真を現行サイトで見る ↗','View '+eng.toLowerCase()+' on the lab website ↗'))+'<h2>'+t('アルバム一覧','Albums')+'</h2>'+albumList,'gallery');
    });
    page('access','アクセス・連絡先','Access and contact',`<h2>${uni}</h2>
      <p class="intro">${t('〒923-1292 石川県能美市旭台1丁目1番地<br>マテリアルサイエンス系 M1棟','Materials Science Building M1<br>1-1 Asahidai, Nomi, Ishikawa 923-1292, Japan')}</p>
      <div class="links">${more('https://www.jaist.ac.jp/top/access/index.html',t('交通案内・シャトルバス ↗','Getting to JAIST ↗'))}${more(external(oldAccess),t('研究室への道順 ↗','Directions to the lab ↗'))}</div>
      <h2>${t('見学・研究に関するお問い合わせ','Lab visits and research enquiries')}</h2>
      ${[['oshima','61','1500','大島 義文','Yoshifumi Oshima'],['aso','65','1502','麻生 浩平','Kohei Aso']].map(([id,room,ext,ja,eng])=>`<article class="record"><small>M1-${room}</small><div><h3>${t(ja,eng)}</h3><div class="people"><a href="mailto:${id}@jaist.ac.jp">${id}@jaist.ac.jp</a><a href="tel:+8176151${ext}">${t('0761-51-','+81-761-51-')}${ext}</a></div></div></article>`).join('')}`);
    const dir = en ? 'en/' : '';
    for (const [path, html] of pages) await emit(dir+path,html);
    // A repeated local build should not retain old generated profiles.
    for (const f of await readdir(join(outputDir,dir))) {
      if (/^member-[\w-]+\.html$/.test(f) && !pages.has(f)) await unlink(join(outputDir,dir,f));
    }
  }
  for (const f of await readdir(join(outputDir,'assets'))) {
    if (/^photo-[0-9a-f]{24}\.jpg$/.test(f) && !photos.some(p=>p.path==='assets/'+f)) {
      await unlink(join(outputDir,'assets',f));
    }
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const data = await json('manage/data.json').catch(err => {
    if (err.code !== 'ENOENT') throw err;
    return json('manage/initial.json');
  });
  await build(data,join(home,'public'));
}
