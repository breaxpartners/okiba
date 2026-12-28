# okiba

手元のお金、どこに置くと何年後いくら？ 預金・国債・投資信託を物価込みで比べる目安シミュレーター

公開先: https://breaxpartners.github.io/okiba/

- `index.html` 画面と計算（計算は `<script id="core">` の中だけ）
- `data.json` 金利・期待リターンなどの前提と出典。数字を直すときはここだけ変え、`updatedAt`・`ratesAsOf`・出典の `retrievedAt` も更新する
- `ogp.png` シェア用の画像

テスト: `node --test tests/calc.test.mjs`

投資助言にならないよう、商品や会社の個別名・勧める言葉・順位は入れない（テストでも確認している）。
