# サロンリーガ 管理画面 設定メモ

管理画面: https://salonlihga.com/admin/

## しくみ
1. スタッフが管理画面で、お知らせ・営業時間・料金・写真を編集します。
2. 「プレビューを見る」で確認し、「公開する」を押します。
3. 受付サーバー(Cloudflare Workers、無料)が合言葉を確かめ、GitHub に変更を保存します。
4. GitHub がサイトを作り直し、1〜2分で公開されます。

変更のデータは `cms/content.json` に入ります(いつでも元に戻せます)。
`cms/base.json` は、もともとのサイトの値の記録です。**変更しないでください。**

## 最初の設定(1回だけ)
### A. GitHub の合鍵(トークン)を作る
1. GitHub にログイン → 右上のアイコン → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token
2. Repository access: Only select repositories → `Yoshiechan/salonlihga` だけを選ぶ
3. Permissions → Repository permissions → **Contents: Read and write**(ほかは変えない)
4. 有効期限は最長(1年)にして作成し、表示されたトークンを控える(後で Cloudflare に貼ります)

### B. Cloudflare Workers に受付サーバーを置く
1. https://dash.cloudflare.com でアカウントを作る(無料)
2. Workers & Pages → Create → Create Worker → 名前を `lihga-admin` にして Deploy
3. Edit code を開き、`cms/worker.js` の中身をすべて貼り付けて Deploy
4. Settings → Variables and Secrets で、次を追加
   - `GH_REPO` = `Yoshiechan/salonlihga`(Text)
   - `GH_BRANCH` = `main`(Text)
   - `SITE_DIR` = `LIHGA_github_site`(Text)
   - `ADMIN_PASSPHRASE` = スタッフ用の合言葉(Secret)
   - `GITHUB_TOKEN` = A で作ったトークン(Secret)
5. Worker の URL(`https://lihga-admin.〜.workers.dev`)を控える

### C. 管理画面に URL を入れる
`admin/index.html` の `WORKER_URL` を、B で控えた URL に書き換えて公開します。

## 使い方(スタッフ向け)
`docs/` ではなく、管理画面の上の説明のとおりです。変更 → プレビュー → 公開。

## 注意
- 合言葉は、スタッフ以外に教えないでください。変わった場合は、Cloudflare の `ADMIN_PASSPHRASE` を書き換えます。
- トークンの期限が切れたら、A をやり直して `GITHUB_TOKEN` を入れ替えます。
- 合言葉を8回間違えると、10分ほどログインできません。
