# 勉強サーキット（Study × Mini 4WD）

勉強した時間だけミニ四駆型のマシンがサーキットを走る、勉強記録 × レーシングゲームです。

## ▶ 遊ぶ・確認する

**https://aasasosaas-sys.github.io/study-car-race-tycoon/**

スマホからも開けます。進行状況はブラウザ内（IndexedDB）に保存されるので、ログインは不要です。

| ページ | 内容 |
|---|---|
| [ホーム](https://aasasosaas-sys.github.io/study-car-race-tycoon/) | コイン・研究ポイント・今日の勉強時間・最近の走行 |
| [勉強](https://aasasosaas-sys.github.io/study-car-race-tycoon/study/) | タイマー（ポモドーロ/自由）。勉強中はマシンが 3D コースを走り、休憩中はピットで充電 |
| [ショップ](https://aasasosaas-sys.github.io/study-car-race-tycoon/shop/) | マシン12台・パーツ18種・設備の購入と装着、箱の開封 |
| [ガレージ](https://aasasosaas-sys.github.io/study-car-race-tycoon/garage/) | 全マシンの 3D ビューア（回転・拡大、パーツの選択、塗装の変更、高品質/レース用/軽量モデルの切り替え） |

`claude/charming-ride-gpmu0z` ブランチに push すると、GitHub Actions がテスト → 静的ビルド → GitHub Pages への公開を自動で行います（`.github/workflows/pages.yml`）。

## マシンラインナップ

AI のコンセプト画像（左）をもとに、Blender のスクリプトで 3D モデル（右）を作っています。

![コンセプト](assets/reviews/lineup/concepts-sheet.jpg)
![3D モデル](assets/reviews/lineup/lineup-front-quarter.jpg)

## 開発

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # Vitest（ゲームのルール・物理・報酬のテスト）
npm run typecheck
# GitHub Pages と同じ静的ビルド
STATIC_EXPORT=1 NEXT_PUBLIC_BASE_PATH=/study-car-race-tycoon npx next build   # → out/
```

- ゲームのルール（タイマー・報酬・走行物理・シミュレーション・パーツ）: `game/`（React に依存しない純粋な TypeScript）
- 画面: `app/`、`components/`
- 3D アセット制作（Blender 5.3）: `scripts/blender/`、仕様: `assets/source/blender/specs/`
- 作業メモ・方針: `CLAUDE.md`
