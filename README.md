# 大島・麻生研究室 ｜ サイトの編集

[日本語サイト](https://jaistoshima-aso-lab.github.io/prototype_hatakeyama/)　·　[English](https://jaistoshima-aso-lab.github.io/prototype_hatakeyama/en/)　·　[公開ファイル](https://github.com/JAISToshima-aso-lab/prototype_hatakeyama)

## 名簿、論文、写真を更新する

**[GitHub Codespaces で更新環境を作成](https://codespaces.new/JAISToshima-aso-lab/prototype_hatakeyama/tree/source)**

研究室で許可されたアカウントから `source` を選びます。起動後、ポート 4320 を非公開のままブラウザーで開くと、管理画面が表示されます。使用後は環境を停止してください。Codespaces には利用枠や課金条件があります。

Windows では [ソース一式の ZIP](https://github.com/JAISToshima-aso-lab/prototype_hatakeyama/archive/refs/heads/source.zip) を展開し、Node.js 26 を用意して `manage/start.cmd` を開く方法もあります。

**[名簿CSV、論文PDF、Box、GitHubの設定方法](manage/README.md)**

管理画面は編集担当者向けです。公開サイトの閲覧には GitHub アカウントもアプリも必要ありません。

## 設計と表示の変更

| 変更箇所 | ファイル |
| --- | --- |
| 色、書体、横幅、余白、見出しの幅 | [assets/theme.css](assets/theme.css) |
| 各部の配置、スマートフォン表示 | [assets/layout.css](assets/layout.css) |
| 研究内容、学会発表、お知らせ（日英） | [content.json](content.json) |
| ページ構成、日英ナビゲーション、連絡先 | [build.mjs](build.mjs) |
| 管理画面の初回用データ | [manage/initial.json](manage/initial.json) |

`node build.mjs` で日英の静的HTMLを `public/` に出力します。デザインや原稿を変更したら管理サーバーを再起動し、プレビューを確認してから公開してください。トップの画像は原子配列をイメージしたCGです。

初期の原稿・リンクは[現行の研究室サイト](https://www.jaist-oshima-labo.com/)と[JAIST研究室ガイド](https://www.jaist.ac.jp/about/data/magazine/laboratoryguide-2026.pdf)、各論文の出版元を参照しています。学生・研究員の名簿、卒業生、過去のアルバムは現行サイトへのリンクを用意しています。

## データの管理

`source` も一般公開されています。初回の名簿と論文には公開用のデータだけを使っています。作業用の `manage/data.json`、`.env`、`.sync-base` は Git の対象外です。公開処理は `main` の配信用ファイルだけを更新します。新しい環境の初期データは初回公開時点のものです。継続して編集するときは同じ作業環境を使うか、最新の管理データと基準コミットを担当者から安全に引き継いでください。
