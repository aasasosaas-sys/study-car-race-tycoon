# CLAUDE.md — 勉強記録 × ミニ四駆レーシングゲーム

このファイルは、クラウド版・PC版どちらの Claude Code セッションも起動時に読む共通の作業メモです。
会話はセッション間で引き継がれないため、**方針・決定事項・進捗はここに書いて共有する**。
作業の区切りでこのファイルの「進捗」と「決定事項」を更新すること。

Next.js 固有の注意（必読）: @AGENTS.md

---

## 1. プロジェクト概要

勉強記録アプリと本格的なミニ四駆型レーシングゲームを融合した Web アプリ。
勉強した時間だけマシンがサーキットを走り、勉強で得た資金でマシンを購入・設計・加工・改造し、
友達と3日間耐久レースで競う。単体のレーシングゲームとしても楽しめる品質を目指す。

元になった「統合マスター開発指示書」（全35章）の全文は `docs/MASTER_SPEC.md` に置く予定（未配置。
ユーザーが貼り付けるまでは、本ファイルの要約を正とする）。

### 最重要方針
- 勉強を続けるのが楽しくなるゲームにする。勉強記録の操作は極力シンプル（科目・ページ数などの入力は必須にしない）。
- 中心は車両の設計・加工・改造・走行。非現実的な必殺技や魔法的能力に頼らず、現実の機械・物理に近い仕組みにする。
- 高品質なビジュアルで統一（近未来・工業的・精密・高級感。暗めのガレージ、青/白のアクセント照明、カーボン・金属・メタリック塗装）。
- PC・スマートフォン・タブレット対応。**スマホでの快適さを重視**。
- 当面は個人＋友達利用。将来の一般公開に耐える拡張性を確保。
- 追加課金を極力発生させない。

---

## 2. 費用・セキュリティのルール（厳守）

- **OpenAI API キーは使わない。** 画像生成は ChatGPT Plus 契約枠を Codex CLI 経由で使う。
- 有料 API・有料クレジット・外部有料サービスを**ユーザーの許可なく使わない／登録しない**。
  - Canva の画像生成、Meshy などもクレジットを消費するので無断で使わない。
- 利用上限に達したら停止する。利用制限を回避しない。無制限の再試行をしない。Fast モード等の消費が増える設定を無断で使わない。
- 認証情報・パスワード・DB 接続情報をコードやログに出さない。`.env` はコミットしない（`.env.example` のみ）。
- 分からない仕様は推測で断定せず、公式ドキュメントで確認し、確認できなければ「不明」と報告する。
- 未制作のアセットや未実装の機能を「完成」と報告しない。UI でも未実装機能を実装済みのように見せない。

---

## 3. 画像生成（Codex CLI + $imagegen）

**この作業はユーザーの PC（Windows）でのみ実行できる。** クラウドセッションには Codex CLI も ChatGPT ログインもない。

PC で最初に確認すること:
1. Node.js の有無、Codex CLI の有無とバージョン
2. ChatGPT アカウントでログインしているか（**API キー認証になっていないこと**）
3. `$imagegen` が使えるか、非対話モード（`codex exec`）で画像を生成しローカルに保存できるか
4. 利用上限・追加課金設定

コマンド例（**未検証**。実際のバージョン・仕様・PowerShell の引用符処理に合わせて調整し、存在しないオプションを推測で使わない）:
```
codex exec '$imagegen Generate a high-quality futuristic miniature 4WD racing car concept image. Save the resulting PNG to assets/source/concepts/machine_001.png.'
```
- PowerShell では `$imagegen` が変数展開されないよう、シングルクォートを使う。
- 生成した画像は `assets/source/concepts/` などに保存し、プロンプト・生成日時・ツール・ライセンスを `assets/manifests/` に記録する。
- まず1枚で品質を確認してから量産する。同じ素材を不必要に再生成しない。
- 共通のスタイル指定は `assets/STYLE_GUIDE.md`（未作成）にまとめ、全アセットがそれに従う。

CLI 連携ができない場合: 公式ドキュメント確認 → 原因調査 → ユーザーに最小限の操作を案内 → 最終手段として ChatGPT での手動生成用プロンプトを用意。**勝手に従量課金 API に切り替えない。**

---

## 4. 技術スタック（決定済み）

| 領域 | 採用 |
|---|---|
| フロント | Next.js 16（App Router）/ React 19 / TypeScript / Tailwind CSS 4 |
| 3D | three.js / React Three Fiber / Drei（加工エディターで three-mesh-bvh, three-bvh-csg, Web Worker を予定） |
| 状態管理 | Zustand |
| 永続データ | PostgreSQL + Drizzle ORM（マイグレーションはコード管理） |
| 一時保存 | IndexedDB（idb-keyval） |
| テスト | Vitest |
| 3Dアセット | Blender（Python API）→ GLB。画像→3D は無料手段を優先 |

**Next.js 16 は学習データと API が違う。コードを書く前に `node_modules/next/dist/docs/` の該当ページを読むこと。**

---

## 5. アーキテクチャの決定事項

- **ゲーム計算と描画を分離する。** `game/` は React/three.js に依存しない純粋な TypeScript。
- **時間はタイムスタンプから計算する。** タイマーは開始・休憩・再開・終了イベントの時刻（epoch ms）から経過時間を算出し、描画フレームに依存しない。タブがバックグラウンドでも正確。ポモドーロの自動切り替えはイベントとして保存せず、設定値から決定的に導出する。
- **シミュレーションは決定論的に。** 同じ入力（マシン構成・コース・勉強/休憩の区間）なら同じ結果になるよう固定ステップで計算する。サーバーは同じコードで結果を再計算・検証し、**クライアントの申告だけでレース結果や報酬を確定しない**。
- 報酬の端数は累計勉強時間（ms）から毎回再計算して持ち越す。確定済みセッション ID で二重付与を防ぐ。
- 認証はユーザーが別途用意する。ゲーム側はユーザー ID だけに依存し、認証方式を独断で決めない・変えない。
- 大きな 3D モデルやメッシュは DB に埋め込まず、ファイル＋メタデータで管理する。

### 走行物理の設計方針（実装予定）
- モーター: 直流モーターの線形モデル（無負荷回転数・停動トルク・巻線抵抗、トルク定数＝逆起電力定数）。電流 I = (電池開放電圧 − Ke·ω) / (巻線抵抗 + 電池内部抵抗)。
- 駆動力 = トルク × ギア比 × 伝達効率 / タイヤ半径。抵抗 = 転がり抵抗 + 空気抵抗(½ρCdAv²) + 軸受抵抗 + 勾配。
- コーナー: 壁ガイド走行。限界速度は重心高さとトレッドからの転倒（コースアウト）条件で決める → 低重心化でコーナー速度が上がる。ローラー摩擦で減速。
- バッテリー: 容量と残量に応じた開放電圧カーブ、内部抵抗（劣化・温度で増加）。単3×2本・1回の勉強（約1時間）で電池管理が効いてくるスケールを狙う。
- 発熱: 銅損 I²R で温度上昇、冷却で放熱。高温で抵抗増・トルク低下・劣化加速。
- ピット: 電池切れ時、自動充電スポット（購入設備）があれば勉強中でも充電して再走行。なければ休憩まで停止。休憩中は基本充電器で充電。充電で劣化は回復しない。

### 経済（暫定値、`game/config/economy.ts` で管理）
- 勉強1分 = 10コイン + 0.1研究ポイント
- 日次達成: 15分 素材箱 / 30分 パーツ箱 / 60分 レースメダル / 120分 特別パーツ箱
- 累計: 10h 称号 / 50h 特殊工具 / 100h 高級素材 / 300h 特別設計図 / 500h 特別ガレージ設備
- 初期資金 4500コイン
- **周回賞金**（2026-12-01、ECONOMY_VERSION=3）: 勉強報酬に加えて、勉強中に実際に走った周回 × 1周の賞金（1周の長さ m × 0.03 × コースの倍率）。`game/economy/coursePrize.ts` の `lapPrize`。完走率の割合で払う方式はやめた（古い記録の表示だけ残す）。目安は1時間で +300〜670 コイン（`npx tsx scripts/sim/lap-pay-probe.ts`）
- 収入が約1.5倍になったので、パーツ・マシン・充電台・自作カーの値段はカタログの値 × `PRICE_SCALE`（1.5、50 単位で丸める、`game/config/economy.ts` の `scalePrice`）。箱のコインも ×1.5、メダル→コインは 3000、マシンのメダル交換は 3000 コインごとに1枚（枚数は前と同じ）
- 研究（2026-12-01 追加）: **勉強中でも研究できる**。走行中のセッションは開始時の研究を `StudySessionLog.research` に持ち、表示用の走行・確定・ピットはそれを使う（`sessionProfile`）。研究した効果は次の勉強から。部門の STEP を追加（モーター6・駆動5・電池5・足回り6・空力5）、新部門「チーム運営」（周回賞金 +5/+10/+15%、ピット充電 +10/+15%（SimSetup.chargeBoost）、研究ポイント +10%）、「極める（くり返し研究）」4種（レベル＝profile.research に同じ id を重ねた数、`LEVEL_RESEARCH`）。新しい研究の画像20枚も Codex で生成済み（`assets/requests/research/`、目で確認して採用）
- 実際に走っていない予想は出さない（ユーザーの希望）: 「飛び出す／ギリギリ／安定」、「完走できず」の予想、コース画面の試走・1時間の見込みは消した。コース画面は1周の賞金と、自分が実際に走った記録（ベストラップ・周回）を出す

---

## 6. ディレクトリ構成

```
app/          画面（Next.js App Router）
components/   UIコンポーネント（ui, study, garage, race, ...）
game/         純粋TSのゲームエンジン（config, study, economy, machines, physics, simulation, circuits, battery, motor）
three/        3D描画（scenes, models, materials, lighting）
stores/       Zustand ストア
server/       サーバー側処理
database/     Drizzle スキーマ・マイグレーション
assets/       元素材（source/concepts など）、manifests、STYLE_GUIDE.md
public/       配信用アセット（models, images）
scripts/      アセット生成・画像最適化・Blender・バックアップ
tests/        テスト
docs/         ドキュメント
```

---

## 7. 開発ロードマップ

0. 既存環境の調査 ✅（リポジトリは空から開始）
1. AI画像生成環境の検証（Codex CLI）✅（2026-11-28 PC側で確認）
2. 高品質ビジュアル試作（マシン1台：コンセプト画像 → 3D → Blender → GLB → ガレージ表示）
3. MVP（ホーム、勉強タイマー、報酬、保存、マシン選択、3D表示、勉強連動走行、休憩時ピットイン）
4. 本格走行（モーター、ギア、重量、重心、バッテリー、発熱、消耗、充電、ピット整備、タイムアタック）
5. 育成・加工（ショップ、インベントリ、パーツ交換、素材、3D加工エディター、設計図、研究、ガレージ設備）
6. 耐久対戦（フレンド、3日間耐久レース、同時/非同期、ランキング）
7. アセット拡充（マシン12台以上など）
8. 拡張（コース制作、共有、大会、チーム、完全自由設計）

---

## 8. 進捗（最終更新: 2026-11-28）

### 完了（コミット済み）
- プロジェクト雛形: Next.js 16 / TypeScript / Tailwind / three.js / R3F / Drei / Zustand / Drizzle / Vitest
- `game/study/timer.ts`: 自由タイマー＋ポモドーロ（イベント時刻ベース、検証関数 `validateEvents` あり）
- `game/economy/rewards.ts`: 勉強報酬（端数持ち越し）、日次・累計達成判定
- `game/config/economy.ts`: 報酬レート設定

- 2026-11-30: タイマーと報酬のテストを追加（`tests/`、`npm test`、`npm run typecheck`）。`timer.ts` の型エラー（phase の絞り込み）を修正
- 2026-11-30: 走行エンジンを追加（すべて純粋な TS）
  - `game/machines/{types,catalog}.ts`（MACHINE_001、スタンダード/スピードモーター、単3ニッケル水素 ×2）
  - `game/physics/powertrain.ts`（直流モーターの線形モデル Kt=Ke、温度で抵抗が上がり Kt が下がる、OCV 曲線、内部抵抗と劣化）
  - `game/circuits/{course,catalog}.ts`（直線・コーナー・坂のセグメント、トレーニングサーキット 13.5m/周）
  - `game/simulation/run.ts` の `simulate()`（固定ステップ 0.02s、勉強中だけ走る、休憩で基本充電、電池切れのときは自動ピット充電器があれば充電・なければ停止、コーナー限界を超えるとコースアウト＋3秒、1Hz のテレメトリ）
  - 定数は `game/config/sim.ts`（SIM_VERSION=1）。目安: スタンダードは最高 3.5m/s・約0.6A、スピードモーターは 4.6m/s・約1.0A で約112分で電池切れ。1時間の計算が約75ms
  - モーター・電池・損失の値は**実測していない調整用の値**。経済バランスと一緒に、あとで調整する
- 2026-11-30 **MVP の流れが動くようになった**（PC の Chrome で確認）
  - `createSimulator()` / `feedLive()`: 画面ではフレームごとに少しずつ計算を進める（表示用）。正式な結果は終了時に `simulate()` で全体から計算し直す
  - `game/circuits/geometry.ts`（周回位置 → 3D の姿勢）。トレーニングサーキットは閉じた周回になるよう直した（14.3m/周）
  - `game/player/profile.ts`（プロフィール、アプリを閉じている間も基本充電器で充電）、`game/session/confirm.ts`（記録 → 正式な走行結果 → 報酬 → プロフィール。純粋な関数で、同じセッションを二度確定しても報酬は一度だけ）
  - `stores/gameStore.ts`（Zustand ＋ persist ＋ idb-keyval。保存するのはプロフィール、進行中のセッション、最後の結果）
  - 画面: `/`（`components/home/HomeScreen.tsx`）、`/study`（`components/study/StudyScreen.tsx`＋`components/race/{RaceView,useLiveRace}.tsx`）、`/garage`。IndexedDB と WebGL を使うので dynamic ssr:false のラッパーを挟む
  - ポモドーロで自動休憩から再開する操作（手動 pause なしの resume）は、`validateEvents(events, now, mode)` で pomodoro のときだけ許可する
  - 確認済み: 開始 → 走行（周回・ベスト・速度・電池）→ 休憩でピット充電 → 再読み込みしても続きから → 再開 → 終了 → 結果（コイン・研究pt・達成）→ ホームに反映。コンソールエラーなし
  - 未確認: スマホのレイアウト（PC で窓幅を縮める操作が効かなかった）、実機での確認
- 2026-11-30 **ショップ・パーツ・ピット演出**
  - `game/parts/catalog.ts`（18パーツ: モーター4・ギア4・タイヤ4・ローラー3・電池3、設備の自動ピット充電器）、`game/parts/build.ts`（`buildMachine` は装着パーツを反映し、タイヤ径で重心が動く。`benchMachine` は3分間の試走で最高速・ラップ・電池の持ち・コーナーの危険度を出す）
  - `game/economy/boxes.ts`（箱の中身はプロフィールの `rngCounter` から決まる。同じ種なら同じ中身なので、サーバーでも再現できる）、`game/shop/actions.ts`（buy/equip/buyFacility/openInventoryBox、純粋な関数）
  - プロフィール v2（`parts`、`rngCounter`）。persist の migrate で v1 の保存データを引き継げることを確認済み。走行中はパーツ交換を禁止（表示用の走行と確定した結果がずれないように）→ 2026-12-02 から交換できる（下の「走行中のパーツ交換」）
  - `machineFor(profile)` を確定処理と表示用の走行の両方で使う
  - バランス（`scripts/sim/parts-probe.ts`）: 初期 3.47m/s・電池142分・危険度0.73 ／ スピード＋3.5ギア＋ベアリング 4.85m/s・危険度0.98 ／ ハイパー＋ワイドローラー＋低いタイヤ 5.54m/s・危険度1.05（ときどき飛び出す、上級者向け）。CORNER_GRIP_FACTOR=1.8
  - 修正した不具合: コースアウト・ピット・休憩で途中から再開した1周未満を、1周として計時していた → スタートラインを通過したときだけ計時する
  - 画面: `/shop`（現在の性能、カテゴリ別のパーツ比較、購入・装着、箱の開封、設備）。ホームにショップへの導線
  - ピット: 休憩・充電・電池切れのときは、マシンをメインストレートの外側のピットへ運ぶ（持ち上げる弧の動き）。充電器のランプが点滅する（電池切れのときは赤）。コースアウトのときは跳ねて傾く。全体カメラは縦長の画面で距離を伸ばす
  - ブラウザで確認済み: 箱の開封、購入、装着、性能表示の更新、ピット移動、狭い画面のレイアウト、コンソールエラーなし（テスト用に変えた保存データは元に戻した）
- 2026-11-30 **マシン12台**
  - ゲーム側: `game/machines/lineup.ts`（12台の重さ・重心・空気抵抗・価格）。プロフィール v3 で `machinesOwned` を追加。ショップに「マシン」タブ、ガレージにマシン切り替え、レース画面・ホームは選んだマシンを表示。走行中は乗り換え禁止
  - 見た目の作り直し: タミヤ公式の商品一覧を見て傾向を分析（`docs/design/lineup-design-brief.md`。特定の製品は写さない）→ Codex で型ごとのコンセプト画像を11枚作成（`assets/source/concepts/machine-0XX/hero.png`）→ `scripts/blender/gen_archetypes.py` で1台ずつ断面・キャノピー・ブレード・エアロ・ウイング・ステッカーを設計
    - 型: 002 ウェッジ、003 重装甲フルカウル、004 昆虫メカ、005 涙滴、006 F1（`arch_mode: none`）、007 ステルス（subdiv 1＋強いクリース）、008 ラリー（box キャノピー）、009 大型ウイング、010 レトロ（box キャノピー）、011 蛇、012 シャークフィン
    - パイプラインの追加機能: `rim_color`/`roller_color`、`arch_mode`、`crease_scale`、subdiv 0（細分化なし）、`canopy.style: box`、`decals`（ボディに BVH で投影したパッチ。UV レイヤー名は必ず "UVMap" にする。そうしないと join で UV が消える）
    - ステッカー画像: `scripts/decals/gen_decals.py`（Pillow、番号・ストライプ・稲妻・炎・うろこ）→ `public/textures/decals/`
    - 旧方式の `gen_lineup.py`（高さを変えるだけ）は使わない（001 の色替え版を作る程度）
  - 一覧画像: `assets/reviews/lineup/{concepts-sheet,lineup-front-quarter}.jpg`
- テストは計50件、すべて合格（2026-11-30）
- 2026-11-30 **画質設定・FPS上限・ロード画面・アプリアイコン**
  - `/settings`（`stores/settingsStore.ts`、localStorage）。プリセット 自動/高/中/低＋個別上書き。`fpsLimit` は `components/three/FrameLimiter.tsx`（frameloop "never"＋自前 rAF で advance。最初のフレームで clock を補正しないと delta が巨大になり 0fps 表示になる）
  - ロード画面 `components/ui/LoadingScreen.tsx`（dynamic の loading、`app/loading.tsx`、セーブ読込、`ModelProgress` で GLB の進捗）。prerender で動くので Math.random は useEffect 内で使う
  - アイコン: 原本 `assets/source/icons/app-icon-master.png`（Codex）→ `public/icons/*`、`app/icon.png`、`app/apple-icon.png`、`app/favicon.ico`（RGBA 必須）
  - マニフェストは `public/manifest.webmanifest`（相対 URL）。`app/manifest.ts` は使わない（export には force-static が必要だが、dev の cacheComponents と衝突する）
  - **変更後は dev と `STATIC_EXPORT=1` ビルドの両方で確認すること**（片方だけだと Pages のビルドが落ちる）
  - Service Worker（2026-12-01）: `public/sw.js`（本番だけ登録）。`/_next/static` はキャッシュ優先、モデル・画像・音はキャッシュから即出して裏で更新、ページはネット優先（オフラインならキャッシュ）。中身を変えて古いキャッシュを捨てたいときは sw.js の `VERSION` を上げる
  - 先読み `components/app/FastLoad.tsx`: レース画面以外にいる間、手が空いたらレース画面のコード・選んだマシンのモデル・会場の小物とテクスチャを3本ずつ低優先で読む（省データ・2G では読まない）。サイトは /study-car-race-tycoon/ の下にあるので、パスは BASE_PATH を外して比べること
  - 未対応: 3Dモデル（GLB）の圧縮（meshopt など。圧縮ツールの導入が必要）
- 2026-11-30 **コース5本**（SIM_VERSION=2）
  - 調査: タミヤ公式・海外販売店のページ（レーン幅115mm、壁60mm、ジュニアサーキット3.06×1.44m、20°バンク、ウェーブ、ウォッシュボード5/10mm、立体レーンチェンジ、スロープ）。特定の公式コースは写していない
  - `game/circuits/course.ts` に区間を追加: corner の `bankDeg`、`wave`（style washboard）、`jump`、`lanechange`。`expandSegments` で基本の部品に展開して、計算と描画の両方で使う
  - 物理（調整用の値、`game/config/sim.ts`）: バンクで限界の加速度が ×(1+2·sin)、ウェーブは v²κ が g·2.4·安定性 を超えると飛ぶ、ジャンプは飛ぶ距離 v²sin2θ/g が着地区間を超えると飛ぶ、ウォッシュボードは減速だけ。重いマシンほど安定（√(質量/0.15kg)）
  - `game/circuits/catalog.ts`: トレーニング(0h)、ウェーブオーバル(1h)、クロスエイト(3h、8の字＋橋)、ドラゴンスピードウェイ(5h、ジャンプ)、グランプリ(10h)。周回が閉じることをテストで確認（対称形か、同じ長さの区間に置き換える形で設計する）
  - 解放は累計勉強時間（`game/circuits/unlock.ts`）。画面は `/courses`（地図・特徴・今のマシンの予想ラップと飛び出し）。走行中は変更できない
  - バランス確認: `npx tsx scripts/sim/course-probe.ts`
  - 3D: バンクの傾き、橋脚（下を別のコースが通る場所には立てない）、区間ごとの色、ジャンプ中の小さな跳ね
- 2026-11-30 **画像生成の指示書 5章・7章（UI・環境の素材）**
  - 依頼は `assets/requests/ui`（完成イメージ2枚 `mockup-home/race`、メニューアイコン8種 `icon-*`）と `assets/requests/env`（ガレージ背景、会場背景、路面テクスチャ、床のカーペット）。スタイルは `assets/STYLE_GUIDE.json` の backdrop / texture / ui-icon / ui-mockup。正方形でないものは request の `final.square: false`
  - 組み込み: レースの背景＝会場の画像（scene.background）、路面＝ABS のテクスチャ（パーツ1枚＝0.36m ごとに1枚、区間の色を掛け合わせる）、床＝カーペット、ガレージの背景（床の円盤は半径0.32mに縮めた。大きいと背景が隠れる）、ホームのメニュー＝アイコン画像
  - 7章の確認（ブラウザ、PC の Chrome 縦長窓）: ホーム・ガレージ・レース画面を撮って完成イメージと比較。背景・アイコン・路面は反映済み。完成イメージにあるレース画面の HUD のデザイン（数値チップ）までは寄せていない
- 2026-11-30 **指示書4章: 13台目 Aurora Edge（参照画像からの3D制作の流れ）**
  - コンセプト `assets/source/concepts/machine-013/hero.png` → 4面を1枚で生成した `views.png` → `assets/source/references/machine-013/{front,side,rear,top}.png` に切り分け
  - SF3D の試作 `assets/source/raw-3d/machine-013/0/mesh.glb`（形が溶けるのでプロポーションの参考だけ。`assets/reviews/machine-013/sf3d_*.png`）
  - 本番は `gen_archetypes.py` の machine-013（参照画像を見て断面を手で設計）→ `build_machine_hq.py` → LOD0/1/2 の GLB。比較画像 `assets/reviews/machine-013/compare.jpg`
  - ブーリアンのタイヤアーチが細いボディで失敗すると、型がボディに残って幅オーバーになる（validation=width）。前のフェンダーを太らせて解決
  - 参照画像との差: ストライプが細い、ウイングの支柱が白鳥の首形ではない、モーターカバーの露出が少ない（改善の余地）
  - ラインナップは13台（12000コイン、両軸、タイヤ28mmまで）
- 2026-12-01 **アカウントとクラウド保存（Supabase）**
  - ユーザーの決定: Supabase、**ID＋パスワード（メールは使わない）**、別の端末で同じセーブ＋後のオンライン機能の土台。新しいプロジェクトは作らず、既存の **benkyo-quest**（`umbhnuthgduedqwummes`、東京）に同居（政経ドリル seikei_ と同じ方式）。`race_` は benkyo-quest が使っているので、このゲームは **`circuit_`** で始める
  - DB（`database/supabase/002_circuit_id_password_accounts.sql`。ユーザーがダッシュボードの SQL Editor で実行済み。001 のメール方式の表は消した）: `circuit_accounts`（bcrypt）/ `circuit_sessions`（トークンは SHA-256 だけ、180日）/ `circuit_saves`（1アカウント1行、rev で楽観ロック）/ `circuit_players`（表示名・マシン・累計勉強時間）。表は RLS で閉じ、関数（signup/login/logout/pull/push/set_name）経由だけ。動作は取り消し付きの DO ブロックで確認済み（空→保存 rev1→古い rev の保存は conflict→間違いトークン・パスワード・重複 ID を拒否）
  - クライアント: `lib/supabase.ts`（URL と publishable key は公開前提の値）、`cloud/sync.ts`（ID とトークンは localStorage の `study-circuit-account`。IndexedDB が作業用のまま。変更の4秒後と画面を離れたときにアップロード、戻ったとき・オンラインになったときに比較。片方だけ変わっていればそちらに合わせ、両方変わっていれば**クラウドを優先**（ユーザーの希望。聞くのは、その端末を初めてアカウントにつないだときに端末側にも別の進みがある1回だけ＝`components/cloud/CloudSync.tsx`、クラウドを「おすすめ」で先に出す。一度同期した端末（`circuit-sync:<id>` がある）は以後ずっとクラウドに合わせる）。何もしていない端末はクラウドを取る）、`components/cloud/AccountPanel.tsx`（設定画面の一番上）
  - **アカウント必須**（2026-12-01、ユーザーの指示）: ログインしていないと `components/cloud/AccountGate.tsx` が全画面で登録／ログインを出し、登録・ログインすると消えて遊べる（ページを包まず上に重ねるので、静的書き出しの事前描画はそのまま）。ログイン済みの端末はオフラインでも遊べる。登録時は端末の今のセーブがアカウントに上がる
  - **このセッションでは Supabase への書き込み（apply_migration）の確認ボタンがユーザーの画面に出なかった**。DB を変えるときは SQL をファイルにして、ユーザーにダッシュボードで実行してもらう
  - フレンドとランキング（`database/supabase/003_circuit_friends_and_ranking.sql`、**ユーザーが SQL Editor で実行する**）: `circuit_friends`（ID で追加すると双方向）、`circuit_players.card`（勉強中/休憩中/なし・この回の勉強時間・今日の勉強時間。アップロードのたびに `circuit_card` で送る）、`circuit_friends_list` / `circuit_ranking`（累計勉強時間、フレンド内・全体の上位50＋自分の順位）。画面 `/friends`（`components/friends/FriendsScreen.tsx`、`cloud/social.ts`、30秒ごとに更新）。タブバーにフレンドを追加（6つ。列数は inline style。新しい Tailwind の grid-cols クラスが dev で効かなかった）
  - **タイムアタック** `/timeattack`（`game/timeattack/run.ts`: 満充電・スタートラインから4周、10ms 刻みで計時、20Hz の整数の走行記録 `TaTrace`。計算は決まっているので同じマシンなら同じタイム。`traceState` で再生用の SimState を作る）。画面 `components/timeattack/TimeAttackScreen.tsx`（自己ベストは localStorage `circuit-ta:<コース>`、ログイン中はオンラインに常に保存）。ゴーストは最大5台まで同時に走れる（`RaceView` の `ghosts`。半透明・カメラと音なし・影なし）。**全国TOP5**（違う5人、`circuit_ghost_top`）を「全国TOP5と走る」でまとめて呼べる。ゴーストの見た目は `look`（パーツ・塗装・愛称・元の車種 model・加工台の work）でその人の改造したマシンを再現。走行中は右上に順位、結果は「N台中M位」と各ゴーストとの差。SQL 005（`database/supabase/005_circuit_ghost_top5.sql`、look の上限を広げ、TOP5 取得を追加）
  - **タイムアタックは勉強と関係ない独立したモード**（ユーザーの指示）。タブバーに「⏱ タイム/アタック」（7つ目のタブ、ラベルは2行）。画面は「走る」「記録」。記録はプロフィールの `timeAttack`（`game/timeattack/records.ts`: コースごとのベスト4周＋各周、最速ラップ、挑戦・完走回数、最近20回の履歴。ルールの版が変わったら新しいベスト）。セーブデータに入るのでクラウドで同期される。全国順位はログイン中に `circuit_ghost_board` からホームのメニューのアイコンは仮に icon-study（icon-timeattack の生成は Codex が10分以上止まったので中止。依頼は `assets/requests/ui/icon-timeattack.json`）
  - 結果はゴールまで見ないと出ない（「結果へ」なし）。記録・オンライン登録も走り切ってから（`saveRun`、もう一度見るでは数えない）
  - TOP5 の各行の「⚙設定」でその人のセッティング（車種・愛称・全パーツ・塗装・加工の数・研究数）を表示（`components/timeattack/GhostSetup.tsx`）。look に research も入れる
  - **投稿コース**（SQL 006 `database/supabase/006_circuit_shared_courses.sql`）: 自作コースを名前付きで投稿（タイムアタックの「自作コースを投稿する」、`CoursePublishPanel.tsx`）。走れるのは自分とフレンドだけ。コース id は `shared-<uuid>`、ゴーストは同じ circuit_ghosts に入り、全国の関数（board/top/get/submit）はフレンド以外に見せない。記録には名前を残す（`TaRecord.name`）
  - **周回勝負（2日間）**（フレンド画面の「周回勝負」タブ、`components/friends/BattlesPanel.tsx`）: フレンドを選んで48時間。勉強を終えるたびに `circuit_battle_report`（その勝負のコースのセッションだけ、勝負の時間内の割合で数える。セッションごとに1回）。走行中の周回は状態カード（`liveLaps`、勉強中は1分ごとに送る、`cloud/live.ts`）で「＋N」表示。「このコースで走る」は未解放のコースでも選べる（`selectBattleCourse`）→ `/race?step=machine`
  - DB は `database/supabase/004_circuit_ghosts_and_battles.sql`（**ユーザーが SQL Editor で実行**）
  - 未実装: サーバー側での報酬・周回・タイムの再計算と検証（今は端末の申告をそのまま保存）
  - ゲームのストアはサーバーの事前描画でも読み込まれる（レイアウトのタブバー）ので、IndexedDB はあるときだけ使う
- 2026-12-01 **タブバー・箱の開封演出・ガレージでのパーツ交換**
  - 下のタブバー（ホーム/レース/マシン/研究所/設定）は全画面に出す: `components/ui/TabBar.tsx` を `app/layout.tsx` に置く。高さは CSS 変数 `--tabbar`、画面の高さは `h-screen-tab` / `min-h-screen-tab`（globals.css）。`h-[100dvh]` は使わない
  - ショップの一番上に「持ち物の箱」。開けると `components/shop/BoxOpening.tsx`（落ちてくる → 揺れて光が漏れる → 開いて白く光る → 光線の中に中身。色はレア度・コイン・研究ptで変わる。タップでスキップ、「もう1つ開ける」）。中身は開ける前に `openBox` で決まる（store は reward も返す）。画像は `public/images/boxes/`（`assets/requests/boxes/`、Codex で生成、4枚とも目で確認して採用）
  - ガレージ（マシンタブ）に「🔧 パーツ交換」: `components/garage/PartsSwapPanel.tsx`（持っているパーツだけ、試走の差を表示、買うのはショップ）。ガレージはレースで使うマシンを最初に表示する
- 2026-12-01 **レーンの見た目・影の軽量化**
  - レーン: 断面を8点にして、壁ぎわを暗く（成形コースの隅の陰）、路面に少しツヤ（roughness 0.48）。壁は内側・上面・外側の角を立て（同じ点を2回並べると硬い角になる、幅0の帯は三角形を作らない）、壁の足元を暗く。部品の継ぎ目（0.36m ごと、路面テクスチャの継ぎ目と同じ位置）を壁・縁・土台に shader で描く（`RaceView.tsx` の `seamShader`、ジオメトリの `seam` 属性）
  - 影: `components/three/CachedContactShadows.tsx`（drei の ContactShadows と同じ見た目）。動かない物の影は一度だけ描いて保存し（見える物が変わったときだけ描き直す）、毎フレームはマシンとピット（`useDynamicShadowCaster(ref)`）だけ重ねる。影の描画 216回→44回／フレーム。新旧の画面の差は充電ランプの点滅だけだった
  - コースは床に埋めない: 描画用のコースは `raised()`（`RaceView.tsx`）で土台の厚み `TRACK_BASE`=8mm だけ持ち上げ、バンクでは低い側の縁が床に乗るだけさらに上げる（`TrackGeometry.lift(s)`）。土台の下面が床に接する。シミュレーションの高さは変えていない。ピットとスタートゲートは `lift` を引いて床に置く。支柱の上端は中央の土台の下面（坂の傾き分下げる）。以前は高い側の縁に合わせていたので、バンクでは支柱が路面を突き抜けていた
  - 開発時だけ `window.__three()` で R3F の状態（gl.info など）を見られる（`DevProbe`）
- 2026-12-01 **マスダンパーを本物の重りとして計算**（ユーザーの希望「上下に揺れるから独特の重い金属音」「パーツの本来の意味」「ギア・マスダンパーが実際に動く」）
  - `game/parts/dampers.ts`: ダンパーの部品が何か（バンパー型＝前後に1組ずつ・サイド・ボールリンク（遊び大・跳ねない）・スリム／スライドダンパー／固定の重り）。`MachineSpec.massDampers`（位置・重り・遊び・反発）と `slideDamper`
  - `game/simulation/body.ts`: 重りは車体と別の物体。ボルトの上を遊びの範囲で動き、上下のストッパー（硬く、反発の小さい接触）とボルトの摩擦だけで車体とつながる。車体の上下方向の質量は重りを除いた分。ストッパーに当たるたびに数と速さを記録（SimState の damperHits / damperHitV、重りの高さ damperLift）。重りが落ち着くまでは速い1次元計算に切り替えない
  - 分かったこと: 剛体＋路面は押すだけの接触なので、まっすぐ落ちたときは重りは車体と一緒に動く（浮かない）。重りが遅れて当たるのは前後の揺れ（ピッチ）のとき。重りだけだと吸収が足りないので、部品の `damper`（吸収）も残した。バランスは前とほぼ同じ（`npx tsx scripts/sim/damper-probe.ts [コース]`、落下テスト `scripts/sim/damper-drop.ts`）
  - スライドダンパーは着地ではなく、壁での傾き（ロール）を抑える（rollZeta を上げる）
  - 音 `audio/damperClank.ts`（2026-12-02、ユーザーが送った実物を手で振る動画の音に合わせて作り直し）: 実物は響く音ではなく「カチャカチャ」。1回の当たりは約20msで消え、3〜12kHz が中心、重りがストッパーで 1〜1.5ms 間隔に3〜8回細かく跳ねる。合成はその跳ね返りの列。ユーザーの希望「音が高い、もっとプラスチックに当たっている感じ」で、バンパー・プレートのこもってすぐ消える音（0.85〜2.6kHz）を主に、金属の響き（2.7〜7kHz）は控えめ、接触の雑音も高音を落とした（音の中心 約4.5kHz）。2つの重りが数ms ずれる。比較用の wav は `npx tsx scripts/audio/clank-compare.ts out.wav [部品id]`。サンプル方式・合成方式の両方で鳴る
  - 3D: 重りは物理と同じ位置（前後のバンパー、サイドは中央）に、遊びの分の長さのボルトと上のワッシャー付きで置き、計算した高さで動く（`three/machines/motion.ts`）。タイムアタックの記録にも重り（dl/dh/dv、20Hz）を入れた
  - 回転の見え方: 速く回るギア・タイヤ・ローラーは、1フレームで歯やスポークの間隔の半分以上回ると止まって見えたり逆回りに見えたりする（コマ落ち）。1フレームの回転に上限を付けた。ガレージの「回す」はゆっくり（歯の動きが目で追える速さ）
  - SIM_VERSION は上げていない（上げると全員のタイムアタックの自己ベストが消えるため）。ダンパーを付けたマシンのタイムは少し変わる
- 2026-12-02 **性能表示はコース共通**（ユーザーの指示「ラップタイムは書かない、加速力を出す、最高速度と加速力はコースではなく直線で全コース共通」）: `game/parts/build.ts` の `straightTest`（60m の平らな直線で静止から発進: 最初の0.5秒の平均加速度 m/s² と12秒以内の最高速度）→ `BenchResult.straightTopSpeed` / `accel`。ショップ・マシン選択・ガレージのパーツ交換・研究所の比較はこれを表示（試走ラップは出さない）。電池の持ちは今のコースの3分試走のまま。確認 `npx tsx scripts/sim/straight-probe.ts`（初期 12.6km/h・3.8m/s²、ハイパー 22.0・5.6、トルク 14.8・5.0、ギア 5:1 は加速↑最高速↓）。コース画面の「自分が実際に走ったベストラップ」は記録なので残した
- 2026-12-02 **走行中のパーツ交換**（ユーザーの指示）: 勉強中もパーツを替えられる。セッションの記録に開始時のパーツ `StudySessionLog.equipped` と交換 `partChanges`（時刻と全パーツ）を残し、`game/catalog.ts` の `sessionMachines` / `sessionStartProfile` で「開始時のマシン＋時刻ごとの交換」を作る。シミュレーター `SimSetup.changes` / `Simulator.setChanges` は区間をその時刻で分けて主のマシンを差し替える（電池・位置は引き継ぐ）。表示用の走り（useLiveRace）と確定（confirmSession の `changes`）が同じ交換を使うので結果は一致（`tests/simulation/part-swap.test.ts`）。勉強画面に「🔧 パーツ交換」、ガレージとショップの交換の制限も外した。マシンの乗り換え・充電台・改造・加工は今までどおり走行中は不可
- 2026-12-02 **iPad でレースを始められない不具合**（ユーザーの画面録画: コースを選んだあと「マシンを準備中」→ Next の「This page couldn't load」。再読み込みしても同じ）。ここの Chromium では再現せず、WebKit も入れられなかったので**原因そのものは未特定**。対策: マシン選択（3D）が落ちたら `components/race-setup/SimpleMachinePick.tsx`（3Dなしの選択、エラー文を表示）に切り替える（`RaceSetup.tsx` の PickerBoundary）。勉強画面の 3D（RaceView）も AssetBoundary で囲み、落ちてもタイマーと走行計算は続く。`app/error.tsx` で画面が落ちたときにエラー文を出す（スクショで原因を送ってもらう）。sw.js の VERSION を v2 に上げて古いキャッシュを捨てる。確認は Chromium の `--disable-3d-apis`（WebGL なし）で dev と静的ビルドの両方
- 2026-12-02 **フレンドは申し込み制**（ユーザーの指示）: `database/supabase/008_circuit_friend_requests.sql`（**ユーザーが SQL Editor で実行**）。ID（フレンドコード）を入れても申し込みになるだけ。フレンドになるのは相手が承認したときか、お互いに申し込んだとき（相手からの申し込みがある状態で申し込むとその場で成立）。`circuit_friend_add` を申し込みに置き換え、`circuit_friend_requests_list` / `circuit_friend_answer`（承認・断る）/ `circuit_friend_cancel` / `circuit_friend_accepting`。フレンド画面に届いた申し込み（承認・断る）と承認待ち（取り消す）`components/friends/FriendRequests.tsx`、タイムアタックの全国TOP5 の各行に「＋申請」、設定画面に「フレンド申し込みを断る」（`components/settings/FriendRequestSetting.tsx`、オンにすると届いている申し込みも消える）。今までのフレンドはそのまま
- 2026-12-02 **勉強時間の修正**（ユーザーの指示「付けっぱで勉強時間を盛れるのを防ぐ」）: **短くすることだけ**できる（`game/session/correct.ts`、テスト `tests/session/correct.test.ts`）。① 終了ボタン →「この時間で終了」か「付けっぱなしだった（時間を直して終了）」: `trimLog` で勉強時間がその長さになった時刻で終了したことにして確定（走行・周回・報酬もその時間で計算）。② ホームの「最近の走行」の「直す」: `correctRecord` で過去の記録を短くし、多すぎた分のコイン（勉強報酬と周回賞金）・研究pt を比例で差し引き、累計と今日の勉強時間を減らし、その日の合計で届かなくなった日次の報酬（箱・メダル）を未使用なら返却（使用済みはそのまま、コインや研究pt はマイナスもありえる）。記録に `correctedFromMs`（「修正済」表示）。入力は `components/study/StudyTimeEditor.tsx`。未対応: 送信済みの周回勝負の周回（`circuit_battle_report` は1セッション1回）は過去の記録を直しても変わらない（終了時に直せば正しい値が送られる）
- 2026-12-02 **周回勝負の通知**（ユーザーの指示「競走中は相手が勉強を始めたら、Webアプリ化したときだけ通知」）: Web Push。受け取りはホーム画面に追加したアプリ（display-mode standalone）だけ。周回勝負タブの「🔔 相手が勉強を始めたら通知」で許可→購読（`cloud/push.ts`、`components/friends/BattlePushToggle.tsx`）。送るのは勉強を始めた側の端末: 状態カードを送ったあと、status が study の新しいセッションなら Edge Function `circuit-notify`（`supabase/functions/circuit-notify/index.ts`、npm:web-push、verify_jwt オフ・id とトークンで確認）を呼ぶ。相手を選ぶのは DB（`database/supabase/007_circuit_battle_push.sql`: `circuit_push_subs`、`circuit_push_targets` はサービスロール専用・1セッション1回 `last_push_session`、410 の購読は消す）。sw.js に push / notificationclick（`friends/?tab=battles` を開く）。VAPID 公開鍵はコード内、秘密鍵は Edge Function のシークレットだけ（リポジトリに入れない）。**Edge Function の配置は MCP が安全チェックで止められたので、SQL 007・関数・シークレットはユーザーがダッシュボードで設定する**。実機での通知はまだ未確認
- 2026-12-02 **コーナーの音** `audio/cornerSounds.ts`（ユーザーが送った車載動画の音を参考に。動画はスロー再生で、音はほぼ一様な雑音（低音がゆれる）でモーターのはっきりした高さは出ていない）: コーナーに入るとローラーが壁に当たる「ガッ」（プラスチックの低い音＋1回跳ねる）、壁ぞいの「シャー＋ゴロゴロ」（3つの帯の雑音、帯域のバランスは動画に合わせた、低音が 4〜30Hz でゆれる、強さは横G＝v²/半径）、パーツのつなぎ目（0.36m ごと）の「カタッ」。ゴムリングはこもって静か。サンプル方式・合成方式の両方。`Section.radius` を追加。確認用 `npx tsx scripts/audio/corner-compare.ts out.wav`。
  - **生成音に置き換え**（ユーザーの希望。どれを使うかは**ユーザーが耳で選ぶ**）: `scripts/audio/build-corner-damper.py` で候補を6本ずつ生成（`assets/source/audio/candidates/`）→ ユーザーが選んだ番号で `scripts/audio/pick-corner-damper.py`。壁のシャー＝候補2と3をつないだ5.3秒のループ（`public/audio/wall-scrape.m4a`、samples.json の `wallScrape`）、ダンパー＝候補2と5の生成音から1回ずつ切り出した10個（`damper-clack-N.m4a`、`oneShots.damperClack`、重い重りほど低く再生）。サンプル方式のときだけ使い、合成方式（machineAudio）とファイルが読めないときは合成音。ガッ・カタッは合成のまま。ブラウザで全ファイルの読み込みは確認、**走行中に鳴らしての確認は未**（開発サーバーがログイン画面で止まるため）
- 2026-12-01 **タイヤ・ローラー・プレートの本来の意味**（ユーザー「マスダンパーだけじゃない。本来のそのパーツの意義を考えて」）。`game/parts/traits.ts` が部品の種類から物理の値を出す（カタログは書き換えていない）
  - タイヤ: ゴムの種類で グリップ μ・固さ（バネ Hz）・減衰。スポンジ（μ1.15・18Hz・0.4）、低反発（0.55）、ハード（0.75・30Hz・0.1）、スーパーハード、ローフリクション（0.55）、アーチは μ×0.85。旧 `bounce` は使わない。グリップは発進・登りの空転と、**コーナーのこすれ**（2本の車軸が固定なので、コーナーではタイヤが横に滑る。抵抗＝scrubK×μ×荷重×(ホイールベース/2)×曲率、`body.ts` の scrubDrag）に効く
  - ローラー: 2段（接触の高さ 11mm・乗り上げにくい）、スタビポール・スキッド（乗り上げまでの傾き＋）、ゴムリング（壁をつかんで減速＝摩擦×1.9、ロールを抑える）、プラリング（少し抑える）
  - プレート: しなり（樹脂バンパー3mm／FRP 1.5mm／カーボン0.6mm／カーボン2mm 0.3mm、3G のときのローラーの内側への曲がり）でコーナーの限界が変わる。角度調整プレート＝スラスト角2.5°（コーナーで押し付け、乗り上げにくい、少し遅い）、チューブスタビ＝乗り上げ防止、アルミモーターサポート＝伝達効率+1.5%
  - バランス: 初期マシンは約2%遅くなった（コーナーのこすれ）。比較 `npx tsx scripts/sim/parts-meaning-probe.ts [コース]`。スポンジを柔らかくしすぎる（15Hz）と着地で沈んで失敗するので18Hz
  - ショップの部品に「⚙ 種類：グリップ…」の行、ガレージのパーツ交換カードに種類の短い名前
- 2026-12-01 **コースアウトの演出**（SIM_VERSION=7）: 復帰までの時間を3秒→1秒（`COURSE_OUT_PENALTY_S`）。3D ではコースアウトした場所から、その速度で壁の外側へ投げ出され、回転しながら床で跳ねる（`RaceView.tsx` の `crash`）。登れずのときは坂を滑り落ちて倒れる。1秒後にマーシャルが置いた位置から再スタート
  - 開発時だけ `window.__game`（ゲームのストア）をコンソールから触れる（`stores/gameStore.ts` の末尾、本番ビルドには入らない）。確認で保存データを変えたら必ず元に戻す
- 2026-12-01 **ホーム画面の作り直し・研究の画像**
  - ホーム（`components/home/HomeScreen.tsx`）: ユーザーの完成イメージに合わせた。ガレージ写真＋光る台座の上にマシン（`hero.webp`、左右で持っているマシンを切り替え）、名前プレート、「レースを始める」バナー、角を切ったメニュー・数値カード、下のタブバー（ホーム/レース/マシン/研究所/設定。フレンドは未実装なので出さない）
  - 色はマシンに合わせる: CSS 変数 `--ac` ＝ `machineColor(id)`（塗装を変えていればその色、なければ `game/machines/colors.ts`）
  - `hero.webp`: `scripts/blender/render_hero.py <lod0.glb> <out.webp>`（透過・斜め前）→ Pillow で余白を切る。色は `scripts/sim/machine-colors.py`（車体の上半分で一番多い鮮やかな色。011 は手で上書き）
  - 研究の画像18枚 `public/images/research/<研究id>.webp`（`assets/requests/research/`）。研究所はスマホで切れないよう2列（PC 4列）のカード
- 2026-12-01 **研究所とメダル交換所**（プロフィール v8 の `research`）
  - `game/research/tree.ts`: 5部門＋総合の18研究（3〜60pt、前の研究が必要）。効果は数%（巻線抵抗・摩擦・冷却・回転数、伝達効率・軸受け、内部抵抗・容量、転がり・ローラー摩擦・着地・重心、空気抵抗・軽量・ボディ強度）。`buildMachine(base, eq, research)` の最後に木の順で適用（買った順に依存しない、伝達効率は0.94まで）。走行中は研究できない
  - `game/shop/medals.ts`: メダル（1日60分の達成）→ パーツ箱1・コイン2000＝1、研究pt+4＝1、特別パーツ箱＝3、マシン＝価格2000コインごとに1枚
  - 画面 `/research`（研究所／メダル交換所、研究を選ぶと今のマシンでの試走の前後比較）。ホームのメニューに「研究所」、研究pt・メダルのカードからも入れる。アイコン `public/images/ui/icon-research.webp`
- 2026-12-01 **レース開始の流れ・軽量化**
  - 流れ: ホームの「レースを始める」→ `/race`（STEP1 コース選択＝`CoursesScreen pick`、STEP2 マシン選択＝`components/race-setup/MachineSelect.tsx`：ガレージの回転台・ランク・性能バー・持っているマシンの列・「このマシンでレース」）→ `/study`。走行中なら `/race` は `/study` へ戻す
  - 超高画質は Web 版（GitHub Pages）では出さない: `lib/features.ts` の `ULTRA_ENABLED`（next.config が export 時に NEXT_PUBLIC_ULTRA=0）。保存済みの「超高」は「高」に読み替え。Pages のワークフローで `machine-ultra.glb` を成果物から削除。PC の `next dev` では使える
  - ショップ: 文字を先に出し、画像は `components/ui/LazyImg.tsx`（画面に入って手が空いたら読む）。試走（benchMachine）は `components/ui/useBenches.ts` → Web Worker（`bench.worker.ts`、最後に開いたタブを優先、結果はキャッシュ）。開いているタブの分だけ計算する。充電台は専用タブ
  - レース画面: `components/three/Staged.tsx` で会場の飾り・ピット・2台目を数フレーム遅らせて出し、シェーダーは compileAsync・テクスチャは先に転送してから表示（読み込み時の固まり 約1.5秒→約0.3秒、dev で計測）
  - 勉強中にページを開き直したときの追いつき計算は `feedLive(..., budget)` で1フレーム8msまでに分割（表示用だけ。確定の計算は変えていない）
  - 未対応: コースビルダーの審査（4台×5分の試走）はまだメインスレッドで動く
- 2026-12-01 **ユーザーが寝ている間に進めた作業（「全部許可」）**
  - マシンを32台に（017〜032 を追加。フルカウル・バギー・ステルス・砂漠ラリー・サイバー・装甲トラック・フォーミュラ・90年代風・ジープ・速度記録機・侍・レトロバン・鷹・SF・WRC・フラッグシップ）。全台に超高画質版あり。031 はカメラ合わせが弱く（IoU 0.75）塗装が乱れている
  - パーツ: タミヤ公式グレードアップパーツ一覧（英語サイト e_303010、169点）を元に約110点を追加（`game/parts/catalogTamiya.ts`、`item` に品番）。工具・ネジ・オイル・ステッカー・収納・車種専用ボディは除外。新カテゴリ「電気系」（金メッキターミナル＝回路抵抗↓、冷却シールド＝モーター冷却↑）。音は数値から自動生成、見た目（タイヤ色・ローラー）も名前と数値から決める。画像は全116点を生成（`scripts/imagegen/queue.py` で時間内に区切って続きから再開）
  - コース作成: 「3Dイメージを見る」（`components/builder/CoursePreview3D.tsx`、実際の路面・壁・会場を即時描画。自動回転・ドラッグで回せる）
  - ギアが回る: `parts_hq.build_gearbox` でピニオン・スパーを別オブジェクト（Gear_Pinion / Gear_Spur）に。`three/machines/motion.ts` が車輪・ギア（スパー＝車軸、ピニオン＝×ギア比）・コーナーでのローラー・マスダンパーの上下（着地でばね・ダンパー）・スライドダンパーの横移動を動かす。ギアカバーはスモーク半透明
  - ボディを外せる: パーツ「ボディなし」（-9g、重心-2mm、空気抵抗×0.85）。見た目は Body / Aero_Parts / Rear_Wing を非表示
  - レース中の超高画質: 画質プリセット「超高」と、レースのモデル選択に「超高画質」（raceLod 3 = machine-ultra.glb）
  - .blend の保存は版バックアップなし（Windows で改名に失敗してビルドが止まることがあった）
- 2026-11-30 **全車・小物の画像→3D化、新マシン3台、超高画質版**
  - 全16台を AI ボディに（`py -3.10 scripts/hy3d/convert_machine.py <id> [--skip-shape]`）。ボディ画像は既存の hero.png を参照画像として渡して生成（imagegen の request に `"reference": [...]`。codex exec の `-i` はプロンプトの後ろに付けること。前に付けるとプロンプトまで画像扱いになる）
  - 修正: バンパーの板がブーリアン失敗で消えてローラーが浮いていた → `mlib.boolean` は頂点の激減や外形の縮み（0.6倍未満）を検知して別ソルバー→ダメなら削らない。タイヤのすき間を削る円柱の "UVMap" が焼き付け用の UV を乗っ取っていた → 焼く前に余分な UV を消す
  - ボディはシャーシまで下ろす（すその帯を 7.5mm まで伸ばす）、アーチの頂点 27.5mm、高さ 62mm・全長 165mm 以内に収める
  - 新マシン: 014 Terra Crawler（モンスタートラック）/ 015 Dune Striker（ラリートラギー）/ 016 Rust Runner（レトロピックアップ）。基本の spec は machine-013 から作る（convert_machine.py の NEW_MACHINES）
  - 小物: `scripts/hy3d/convert_props.py`（充電台6種・スタートゲート・周回カウンターの塔・工具ワゴン・モーター）→ `public/models/props/*.glb`。`three/props/PropModel.tsx`（無ければ簡易形状）、`three/machines/MotorSwap.tsx`（実行時に車体内のモーターを差し替え、全車共通）
  - 超高画質版: `build_machine_hq.py ... --ultra` → `machine-ultra.glb`（13台目: 46万ポリゴン、4K、15MB。形は octree 512 で生成）。ガレージに「超高画質（PC）」ボタン（metadata.json の lods.ultra があるときだけ）。通常の LOD を作り直すと metadata が上書きされるので、超高画質は最後に作る
  - メモリ: 16GB の PC で、画像生成・3D化・Blender・開発サーバーを同時に動かすとバックグラウンド作業が止められる。1台ずつ前面で実行する
- 2026-11-30 **生成画像に近い3Dボディ（Hunyuan3D-2mini、13台目で試作）**
  - ユーザーの希望: 「画像生成みたいなかっこいい車」。手作りのロフトでは面の折れ・塗り分けが出ない
  - `tools/Hunyuan3D-2`（git 管理外）+ 重み `tencent/Hunyuan3D-2mini` の `hunyuan3d-dit-v2-mini`（形だけ。推論約1分、VRAM 5GB）。依存は `tools/.venv-sf3d` に追加（huggingface-hub<1.0, diffusers<0.36 に固定）。色付け（paint）は 8GB では無理なので使わない
  - 流れ: ボディだけの画像（白背景）→ `scripts/hy3d/shape.py`（白背景を自前で透過）→ `scripts/hy3d/project_colors.py <glb> <out.ply> <画像...>`（各画像のカメラを輪郭一致で推定、頂点ごとに一番正面から写る画像か左右反転を選ぶ）→ spec の `ai_body`（`scripts/blender/ai_body.py`: 向き合わせ（+Y が上、ウイングのある端が後ろ）、アーチを車軸へ、全長 150mm 以内、タイヤのすき間を削る、LOD、元画像から直接テクスチャへ焼き付け、彩度とコントラストを少し戻す）
  - 13台目は `assets/source/blender/specs/machine-013-ai.json` で作り直し済み（旧ロフト版は git の履歴にある）。記録 `assets/manifests/machine-013_hy3d.json`
  - 注意: 2枚目（斜め後ろ）の画像は形が少し違い、後ろの塗りは粗い。テクスチャ方式なのでワークショップの塗装変更は効かない。Blender の相対パス出力は `C:\assets` に出ることがある（render_preview）
- 2026-11-30 **コースの見た目（会場の作り込み）**
  - 画像生成: `assets/requests/course/`（壁の質感 track-wall、マット track-mat、柵のバナー banner-a/b/c、ゲート横断幕 gate-banner（柱まで描かれたので上下を切り落とし、manifest の postprocess に記録）、ピットの床 pit-deck）
  - `components/race/Venue.tsx`: マット＋縁の LED、バナーの柵、照明のトラス塔（棒はまとめて instancedMesh）と光の筋、上のトラス、スタートゲート（幅 ±0.18m・高さ 0.34m。狭いと追従カメラをふさぐ）
  - `RaceView.tsx` の `sweep(profile)`: 断面をコースに沿って押し出す。壁（テクスチャは 0.36m に8枚）、壁の縁、コースの厚み（橋の下から見て紙のように薄くならない）。橋脚は足の板と受け皿付き
  - 画像が読めなくても画面が落ちないよう `components/three/AssetBoundary.tsx` で囲む
- 2026-11-30 **充電台のアップグレード**（SIM_VERSION=6、プロフィール v7）
  - `game/pit/chargers.ts`: 基本(1.0A・休憩のみ)/自動ピット(3.8A)/急速(6.5A・劣化が増える)/2本同時(1.6A・予備1本・積み替え10秒)/2本同時・急速(3.8A・予備1本)/2台交代ステーション(3.8A・2台目が20秒で交代、マシン2台必要)
  - シミュレーション: ピットに入った時点で「交代 → 積み替え → 充電」の順に選ぶ。空いている充電の枠で予備電池と待機中のマシンを充電。1C を超える充電は劣化（`stepBattery`）
  - プロフィール `pit`（持っている充電台、予備電池、交代するマシンとその電池）。旧 `facilities.autoPitCharger` は charger-auto に引き継ぐ。主のマシンに交代用のマシンを選ぶと役割を入れ替える
  - 会話中の設定は `game/catalog.ts` の `pitSetup()`（表示用の走行と確定の両方で使う）。走行中は充電台を変えられない
  - 画面: ショップの「ピットの充電台」（`components/shop/ChargerSection.tsx`、画像 `public/images/chargers/`）。レース画面のピットは充電台の種類で見た目が変わり（予備電池の残量バー、急速の放熱フィン、2台用の待機リング）、2台交代では待機中のマシンがピットに並ぶ。HUD に積み替え中・交代中・予備電池・待機中のマシンの残量
- 2026-11-30 **全コースの作り直しと加工台**
  - 6コースを自由な形で作り直し、残りの5本も新しい物理で調整した。`closeLoop` はつなぎ方の候補（曲がる向き4通り × 半径4通り）から、重ならない一番短いものを選ぶ。難易度は基準の4台で測り、0%（トレーニング）〜75%（アスレチックタワー）の階段にした。組み込みコースの賞金の倍率も審査と同じ式（`scripts/sim/course-check.ts`）
  - 加工台 `/machining`（ワークショップから入る）: ドリル（2〜10mm、タップ）・やすり・スプレー・ペン（なぞる）。`game/custom/machining.ts` の操作の記録（ルート座標系、m）から、削った体積×密度で重さ、削った場所の高さで重心、削った割合で強度を計算する（強度が低いと着地の許容速度が下がる）。プロフィール v6 の `machineWork`。数値だけの改造（肉抜きなど）は廃止して、かかったコインを返金した
  - 見た目 `three/machines/machiningVisuals.ts`: 穴はボディのマテリアルのシェーダーで円柱の内側を描かない（本当に透ける。開いた殻のメッシュなのでブーリアン演算は使わない）。塗装ややすりの跡は DecalGeometry を色ごとにまとめる。React の開発モードの「付け直し」で消えないよう、effect の中で作り、片付けるときは元のマテリアルに戻す
  - パーツ「ボディ」: 標準（ABS）/ クリヤー（ポリカ、−6g、中が透ける）/ スモーククリヤー
- 2026-11-30 **物理エンジンを剛体モデルに作り直し**（SIM_VERSION=5）
  - `game/simulation/profile.ts`: コースを1本に伸ばした高さの表（5mm 間隔：水平距離 X、高さ Z、路面の有無、曲率、バンク、粗さ）。パーツの継ぎ目は ±4cm の丸みでつなぐ
  - `game/simulation/body.ts`: マシンは (X, Z) 平面で前後に傾く剛体。前後のタイヤ・ブレーキスポンジ・前後のバンパー底を、ばね＋ダンパー＋摩擦の接触点として計算する（タイヤは4WDで荷重に応じて駆動を分け、μN で制限）。ジャンプの放物線、こぶでの跳ね、谷でブレーキが当たる、などは計算から出てくる。コーナーは、外側のローラーを支点に a⊥(h_cg−h_roller) > g⊥·span/2 で傾き始め、傾き（動きのあるロール）が 0.3rad を超えると壁を越える
  - コースアウトの理由: wall / air-corner（浮いたままコーナー）/ landing / flip / gap / stall。マーシャルは、その先の平らな場所に置き直す
  - 速さ: 平らで落ち着いている所は 20ms の1次元計算、それ以外は 1ms の細かい計算。勉強1時間分で約1〜1.5秒
  - 3D と音は、物理の浮き・傾き・ブレーキの接触・着地をそのまま使う
- 2026-11-30 **コースビルダーとワークショップ**（プロフィール v5: customCourses / customMachines / machineMods）
  - `/builder`: 区間を自由に追加し、角度・半径・バンク・勾配・高さなどを数値で調整する。自動でつなぐ（closeLoop）、重なりの表示。`game/custom/judge.ts` で基準の4台が5分ずつテスト走行し、難易度 ＝ 1 − 完走率の加重平均、倍率 ＝ 1 + 1.5×難易度（最大2.5）。誰も完走できなくても保存できる（完走未確認・最大×2.0）。閉じていないコースは賞金なし
  - `/workshop`: 名前と塗装（無料）、肉抜き・ローダウン・空力カウル（段ごとにコイン、下げるのは無料、良し悪しの両面あり）、自作カー（12台のボディから選び、シャーシとタイヤの余裕を決める、6000コイン）
  - `game/custom/registry.ts`: ストアがプロフィールの変更のたびに `setCustomContent` を呼び、`lineupEntry` / `getCourse` / `machineSpecFor` が自作の内容を引けるようにしている
- 2026-11-30 **コースの難しさに応じた賞金**（ECONOMY_VERSION=2）
  - 勉強報酬（1分10コイン）は必ずもらえる。それに加えて コース賞金 ＝ 勉強報酬 ×（倍率−1）× 完走率（(周回−コースアウト)/周回）。倍率は `game/economy/coursePrize.ts`（トレーニング 1.0 〜 アスレチックタワー 2.5）
  - 結果画面に内訳（勉強報酬・コース賞金・倍率・完走率）、コース画面に星・倍率・いまのマシンでの1時間あたりの見込みコイン（10分間の試走から計算）
- 2026-11-30 **自由な形のコースと車載カメラ**
  - `game/circuits/close.ts`: `closeLoop(区間の列)` で最後にコーナー・直線・コーナー（Dubins CSC）を足して自動でスタートにつなぐ（高さのずれは最後の直線を坂にして戻す）。`findOverlaps` で同じ高さの重なりを検出し、全コースをテストしている（立体交差には高さ7cm以上が必要）
  - 長方形にこだわらない複雑な形が作れる。ユーザーは写真のような複雑なコースを好む（ステーションチャンプ模擬を写真に近いジグザグに作り直した）
  - 俯瞰画像: `npx tsx scripts/sim/plan-dump.ts <id> > x.json` → `tools/.venv-triposr/Scripts/python.exe scripts/sim/plan-png.py x.json out.png`（高さで色分け、重なりは赤丸）
  - ブルーラインサーキット(8h): 2015年の大会コース風。橋で別の直線の上を越える立体レーンチェンジ、45°グライドバンク
  - カメラ: 追従 / 車載（鼻先に付け、マシンは隠し、バンクで傾く）/ 全体
- 2026-11-30 **ユーザー指定の2コース（動画の説明文と写真から再現。動画そのものは見られない）**
  - アスレチックタワー(40h): 急降下の直後にタイトコーナー、40°×2m の壁登り、4層らせん。ステーションチャンプ模擬(12h): S字、バンクスルー、着地4枚/3枚のジャンプ、2段下り、逆ぶりLC。施設名や大会名はゲーム内で使わない
  - 物理を追加（SIM_VERSION=4）: 平らな頂上からの急降下（着地は次のコーナーまでの直線と坂）、急な登り口での擦れ（ブレーキ×(13mm/タイヤ半径)²、0.7以上で止まる）、15°以上のバンクの入口での擦れ
  - 設計書は `docs/courses/*.md`。部品の一覧と俯瞰図は `npx tsx scripts/sim/course-sheet.ts <id>` で書き出す。1枚＝0.36m と仮定
- 2026-11-30 **音をサンプル方式に（レースゲームと同じ作り方）**
  - 素材は Stable Audio Open Small をローカル GPU で生成（Stability AI Community License、ユーザーが HF で同意済み）。環境は `tools/.venv-audio`（torch 2.7.1+cu128、numpy<2、pytorch_lightning、imageio-ffmpeg）
  - `scripts/audio/build-samples.py [--only 名前] [--force]`: 生成 → 鳴っている安定区間だけ切り出し → つなぎ目を重ねてループに（単発音は前後を切って減衰）→ AAC(.m4a) → `public/audio/` と `public/audio/samples.json`、元の wav は `assets/source/audio/`、記録は `assets/manifests/audio/`
  - モーターは系統ごとに3本。AI は回転数の指示を守らないので、測った音の高さの順に並べ、モーターの無負荷回転に対する割合（0.3/0.55/0.85）を基準値にする
  - `audio/sampleEngine.ts`: ループを再生速度で高さを変えて重ね、隣どうしを滑らかに切り替える。HRTF の立体音響（`audio/spatial.ts` に 3D 画面が位置を書く）、会場の響き、会場の環境音。samples.json がなければ合成音（machineAudio.ts）で鳴る
  - 確認: 生成した音のスペクトログラムを画像にして見た（`assets/reviews/audio-spec-test.png`）。ブラウザで出力レベルを確認。**実際の聞こえ方は人の耳では未確認**
- 2026-11-30 **画像生成パイプライン（Codex CLI 方式に決定）**
  - ChatGPT のブラウザを自動操作して出力を取り出すのは、OpenAI の利用規約（出力を自動・プログラムで取り出すことの禁止）に当たるのでやらない。ユーザーは Codex CLI 方式を選んだ
  - `scripts/imagegen/imagegen.py`（Pillow のある `tools/.venv-triposr` の python で実行）: `generate <request.json> [--revise "直したい点"] [--force]` / `approve <id> [--version N]`（`public/` に書き出す）/ `status`
  - 依頼は `assets/requests/<種類>/<id>.json`、共通のスタイルは `assets/STYLE_GUIDE.json`。元画像は `assets/source/generated/<id>/vN.png`（ログも同じ場所）、記録は `assets/manifests/generated/<id>.json`（プロンプト・日時・用途・版の履歴・採用した版と書き出し先）
  - 同じ依頼は作り直さない。失敗したら止まる（自動で再試行しない）。`batch.py <フォルダ>` で1枚ずつ生成して採用し、`game/parts/partImages.ts` を更新する
  - 1枚あたり約45秒。採用前に必ず画像を目で見て確認する（一覧画像で確認してから、悪いものは --revise）
- 2026-11-30 **パーツの拡張（9種類・約60個）と、付けられる・付けられないの判定**
  - マシンに `chassis`（single＝片軸 / double＝両軸）と `maxTireMm` を追加。モーターとギアはシャーシに合うものだけ、タイヤはボディに収まる径だけ、幅広ローラーと重いマスダンパーはプレートが必要（`game/parts/compat.ts`）
  - 乗り換えのときは、合わないパーツを持っているものに入れ替える（同じ系統の PRO があればそれ）。プロフィール v4
  - 物理: ブレーキ（坂やジャンプ台で減速、ジャンプを抑える）、ダンパーとスポンジタイヤ（着地が安定）、ベアリング（損失を減らす）、プレート（ローラーの幅を広げる、上限105mm）、両軸は駆動の損失が少ない（SIM_VERSION=3）
  - ブレーキ＋ダンパーを付けると速いマシンでも激しいコースを完走できる（`scripts/sim/course-probe.ts`）。アイガーとグランドフィナーレは最難関のまま
- 2026-11-30 **激しいコース3本**（調査: ジャパンカップ歴代コース、ファンのブログ、自作コースの記事）
  - 区間を追加: corner の `riseM`（ローリングライズ/フォール、360°だと登りのコイル）・`digital`・負の bankDeg（逆バンク）、straight の `rocking`、`bumps`（ブルン）、jump の `gap`（すき間：遅いと落ちる）。急坂で止まると「登れず」になり、マーシャルが坂の先へ置き直す
  - コース: ハリケーンスパイラル(15h)、アイガークライム(20h)、グランドフィナーレ(30h、8の字＋コイル＋立体交差)。`padTo` / `runOf` で周回が閉じるように組む（360°コイルは位置が変わらないので、どこに入れても閉じる）
  - 最初のマシンは完走できるが、速いマシンは飛び出す → ブレーキとマスダンパーのパーツ（次の作業）で攻略する前提
  - 区間ごとの限界速度の確認: `npx tsx scripts/sim/limits-probe.ts`
- 2026-11-30 **サウンド**（Web Audio でその場で合成。音声ファイルなし。Codex で音を作れるかは未確認なので使っていない）
  - `audio/profiles.ts`（純粋な関数、テストあり）: パーツごとの音色。周波数は実際の状態から出す（整流子＝モーターの回転/秒×3、ピニオンのかみ合い×8歯、2段目のスパー、タイヤの溝、ローラーの回転）
  - `audio/machineAudio.ts`: モーター（波形・歪み・ケースの共鳴・ブラシのノイズ）、ギア鳴り（2つのかみ合いのうなり）、タイヤ、ローラー（プラ＝カチカチ、ベアリング＝ヒュー、アルミ＝金属音。コーナーの壁沿いだけ）、ウォッシュボードのガタガタ、ウェーブ/着地の衝撃、ジャンプの風切り、コースアウトの衝突音、周回のチャイム、ピットのビープ、電池切れのブザー
  - `audio/context.ts`（AudioContext は1つ、最初のタップで再開、リミッター、出力レベル）、`useRaceAudio`（勉強画面）、`preview.ts`（ショップの「音を聞く」と設定の試聴）、`useSoundSettings`（settingsStore の soundOn/soundVolume）
  - 勉強画面の 🔊/🔇、設定画面のサウンド欄（オン/オフ・音量・試聴・出力レベル）
  - 確認: ブラウザで出力レベルが出ること（走行中は RMS 約0.18、休憩で0に下がる、ミュートで0）。**実際の聞こえ方は人の耳では未確認**

### 次にやること
- [ ] タイマー・報酬のテスト作成と型チェック
- [ ] 走行物理・周回シミュレーション（`game/physics`, `game/simulation`）
- [ ] マシン12台のデータ、サーキット定義
- [ ] 画面（ホーム、勉強、ガレージ 3D 表示）
- [ ] Drizzle スキーマとセッション確定 API
- [ ] `assets/STYLE_GUIDE.md`
- [x] **PC側**: Codex CLI での画像生成検証、マシン1台目のコンセプト画像（テスト1枚）
- [ ] **PC側**: Node.js のインストール（PC に未インストール。`npm` 系の作業・テストを PC で行うなら必要）

### PC 環境の確認結果（2026-11-28）
- Codex CLI 0.172.0（`C:\Users\takum\AppData\Local\Programs\OpenAI\Codex\bin\codex.exe`、Node 不要のネイティブ版）
- `codex login status` → ChatGPT ログイン。`OPENAI_API_KEY` は未設定（API 課金の経路なし）
- `$imagegen` は組み込み `image_gen` ツールを使う（API キー不要）。`scripts/image_gen.py` の CLI フォールバックは API キー必須なので使わない
- 動作確認済みの呼び出し方（PowerShell）: プロンプトをシングルクォートのヒアストリング `@'...'@` に入れて
  `codex exec --sandbox workspace-write --color never $prompt`。プロンプト内で「組み込み image_gen のみ使用、CLI フォールバック禁止」「生成後 assets/... にコピー」と指示する
- 生成物は `~/.codex/generated_images/<session>/` に保存され、Codex がワークスペースへコピーする
- 1枚目: `assets/source/concepts/machine_001.png`（1672×941 程度、品質良好）、記録は `assets/manifests/machine_001.json`

### ローカル3D生成環境（第36章、仕様原文は `docs/spec/36-local-3d-generation.md`）2026-11-29
- 導入済み: VS 2022 Build Tools (C++)、CUDA Toolkit 12.8、Blender 5.3（`C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`）
- `tools/.venv-sf3d`（Python 3.10, torch 2.9.1+cu128）: Stable Fast 3D 動作確認済み（2026-11-29）。HF トークンは `~/.cache/huggingface/token`、モデル利用許諾も同意済み
  - 実行: `tools/stable-fast-3d` で `..\.venv-sf3d\Scripts\python.exe run.py <img> --output-dir <dir> --texture-resolution 1024`
  - 計測: 推論 8.1秒、torch ピーク 6.2GB、出力 約2万三角形（`assets/manifests/machine_001_body_sf3d.json`）
  - 結果: TripoSR より良いが形が溶けたように柔らかく、エッジ・開口部が失われ品質不足。ブロックアウト/参考用まで
  - v2（穴なし・不透明キャノピー・マット・平坦照明の塊状ボディ画像）でも、まとまりは改善したがエッジは溶ける（`assets/manifests/machine_001_body_v2.json`）
  - **結論（2026-11-29）: 単一画像→3D（SF3D/TripoSR）はこのマシンの外装品質に届かない。** 36.14 に従い、外装も Blender で作る方針を検討（AI画像はデザイン参考、AI 3D はプロポーション参考）
- `tools/.venv-triposr`（同 torch）: TripoSR 動作確認済み。numpy<2, opencv-python-headless<4.12 に固定
- Windows ビルドの注意（日本語ロケール）:
  - vcvars64 + `CUDA_HOME` 設定の cmd から `pip install --no-build-isolation`
  - torch 2.9.1 の `torch/csrc/dynamo/compiled_autograd.h` 1134-1135行が MSVC+nvcc で C2872 → venv 内でコメントアウト（`.orig` に原本）
  - CMake 系（torchmcubes）は `CMAKE_GENERATOR=Ninja`、`CUDAFLAGS=-Xcompiler=/utf-8`、`CXXFLAGS=/utf-8`、`VSLANG=1033` が必要
  - TripoSR `tsr/bake_texture.py` にデバイス不一致のローカル修正。`--bake-texture` 時の `mesh.glb` は中身が OBJ なので trimesh で GLB 化する
- 計測（TripoSR, 1枚）: 48秒、VRAM ピーク約7.0GB（うち画面表示等 1.3GB）
- 結果: TripoSR の外装は表面がでこぼこでエッジが崩れ、品質不足（`assets/manifests/machine_001_body_triposr.json`）
- 確認用レンダー: `blender --background --factory-startup --python scripts/blender/render_preview.py -- <in.glb> <out_prefix>`

### Blender 手続き生成ボディ（2026-11-29）
- 共通規格（ドラフト）: `assets/standards/chassis_standard.json`（m 単位、+X 前、+Z 上、原点＝前後車軸の中点の地面。ホイールベース 80mm、トレッド 70mm、タイヤ径 26mm）
- ボディ生成: `scripts/blender/build_body.py` + 仕様 `assets/source/blender/specs/machine_001_body.json`（断面ステーションをロフト → タイヤアーチをブーリアン → スポイラー結合 → 角度でシャープ線を付けたスムーズシェード）
  - 実行: `blender --background --factory-startup --python scripts/blender/build_body.py -- <spec.json> --render`
  - 出力: `public/models/machines/machine_001/body.glb`（2,086 三角形、149.5×75×32mm）、`.blend`、プレビュー `assets/source/blender/previews/`
  - **仮モデル**: 形・色は良好だが、インテーク・パネルライン・ライト等のディテールは未実装
- JSON は PowerShell 5.1 の `Set-Content -Encoding utf8` だと BOM が付く → スクリプト側は `utf-8-sig` で読む

### 第37章 高品質マシン再設計（2026-11-30〜、仕様要約 `docs/spec/37-hq-machine-redesign.md`）
- 改善前: `assets/reviews/machine-001/before.png`（スポーツ版プロトタイプ）
- コンセプト6枚: `assets/source/concepts/machine-001/`（hero/front/side/rear-quarter/top/body-shell、`prompts.json`）
- SF3D: 公式サンプル OK、body-shell → 溶けた形で不採用（`assets/manifests/machine-001_sf3d_body-shell.json`）
- HQ パイプライン（Blender 5.3）:
  - `scripts/blender/build_machine_hq.py -- assets/source/blender/specs/machine-001.json [--render] [--no-lod]`
  - `mlib.py`（共通処理・旋盤・ブーリアン・box UV・PBR・numpy でテクスチャ生成）、`parts_hq.py`（ホイール/タイヤ/ローラー/シャーシ/バンパー/翼型ウイング/モーター/ギア/電池/ネジ）、`body_hq.py`（ロフトした骨組み＋クリース＋Subsurf、ホイールアーチ、吸気口、泡形キャノピー、エアロ）、`render_studio.py`（スタジオ/ガレージ風のレビュー画像）
  - 出力: `public/models/machines/machine-001/machine-lod{0,1,2}.glb`（81,792 / 15,964 / 4,002 三角形）、`metadata.json`、`thumbnail.webp`、`assets/source/blender/machine-001.blend`、`assets/reviews/machine-001/after-*.png`
  - 階層: `Machine_001` 直下に Body, Aero_Parts, Chassis, Motor, Gearbox, Battery_Left/Right, Wheel_*/Tire_*（FL/FR/RL/RR）, Roller_*（子に _lower/_upper が回転、_mount は固定）, Front/Rear_Bumper, Rear_Wing, Fasteners。パーツの情報は glTF extras と metadata.json に入れている
  - レビュー用カメラは `clip_start=0.002` が必須（初期値 0.1m だと接写で部品が切れる）
- Web 組み込み（2026-11-30）: `/garage`（`app/garage/page.tsx` → `components/garage/GarageClient.tsx`（dynamic ssr:false）→ `GarageViewer.tsx`）、カタログは `three/machines/catalog.ts`
  - useGLTF で LOD0/1/2 と改善前（`machine_001_sport/machine.glb`）を切り替え、OrbitControls、タップでパーツ選択（metadata.json の情報を表示）、塗装変更（`paint_metallic_blue` を差し替え）、タイヤ・ローラーの回転、Body/Aero/Wing/ネジの表示・非表示、Lightformer の環境光、ContactShadows、AgX、PerformanceMonitor で品質を下げる、読み込み表示、エラーの境界、マテリアルの解放
  - drei の `<Html>` を Suspense の fallback に使うと、React 19 の dev で removeChild 例外が出る → 読み込み表示は Canvas の外の DOM にする
  - PC で確認: Chrome＋RTX 4060 Ti、LOD0 で 174fps、135 draw。スマホは **PC のウィンドウを 390×844 にして見ただけで、実機では未確認**
  - Node: PC はポータブル版 `tools/node`（v26.13.1、gitignore 済み）。使うときは `$env:PATH = "<repo>\tools\node;$env:PATH"`
  - 既存の型エラー: `game/study/timer.ts:166`（比較の型が重ならない）※今回の変更とは関係ない
- 作り込み（2026-11-30）: `body.blades`（パスに沿った薄いパネル。`snap` でボディ表面に BVH レイキャストして法線に沿わせる、`radial_center` でアーチのリップ）、ハニカムテクスチャ（`grille` マテリアル）を吸気口と鼻先のパネルに使用。鼻先をブーリアンでくり抜くとボディが壊れる（頂点が6個になる）ので、グリルはくり抜かずにパネルを付ける
- 作り込み2（2026-11-30）: LED ライン（snap した blade、`led` マテリアル）、カナード、リアのフィン、キャノピーの枠、室内（シート・ダッシュ）、透過するキャノピー（transmission 0.65）、全幅テールライト・リアグリル・ディフューザー板、ウイング側板の2層化とガーニーフラップ。GLB のテクスチャは WebP（LOD0 3.3MB / LOD1 1.0MB / LOD2 0.43MB）
- LOD: ボディは削らずに、骨組みから細分化の回数を下げて作り直す（`build_body(lod=1/2)`、LOD2 はブレードなし・小さい部品なし）。ローラーと取付部（LOD1）、タイヤとホイールも（LOD2）簡略版の形に差し替え。三角形数は 86,402 / 22,400 / 6,128（LOD2 は目安の 5k を少し超える）
- 残っている作業: デカール、パーツの付け替え、スマホ実機での確認、描画回数の削減（LOD0 で約200）、キャノピーの透過はスマホでは重い可能性（品質 low のとき無効化を検討）

### 未確定・保留
- 3D 生成ツールの選定（無料手段優先。Meshy 等は有料クレジットの可能性があり、許可が必要）
- 3D マシンは高品質モデルができるまで「仮モデル」と明記して使う

- 2026-12-04 **読み込みの軽量化とタイムアタックの開始待ち**（クラウドで作業）
  - タイムアタックは「スタート」を押した瞬間に時計が動き、3Dの読み込み中にカウントダウンとレースが進んでいた → `RaceView` に `onReady`（背景・路面・壁・マシン・全ゴーストが読み込まれ、`compileAsync` でシェーダーを用意し、2フレーム描いてから呼ぶ）。`TimeAttackScreen` はそれまで「準備中」のロード画面を出し、時計を止めておく。結果画面からの再走は、3Dが残っているのですぐ始まる
  - ゴーストは常に lod2（最軽量）
  - 画質「自動」: iPad（iPadOS は Mac と名乗る）がPC扱いで「高」になっていた → タッチ点数で判定して「中」。メモリ4GB以下・4コア以下のPCも「中」
  - **GLB を Meshopt で圧縮**（`npm run models:compress`、`scripts/optimize-models/compress-glb.mjs`）。配信用モデル合計 185.7MB → 83.6MB（machine-001: lod0 4.3→1.6MB、lod1 1.2→0.6MB、lod2 0.49→0.32MB）。**POSITION は量子化しない**（量子化するとノードの位置・スケールが書き換わり、タイヤ回転・パーツ交換などのコードが壊れる）。NORMAL と [0,1] の UV だけ量子化。圧縮済みはスキップするので、**Blender で書き出したら毎回実行する**。ultra（PC専用）は対象外。圧縮前後のガレージ表示を比較して差がないことを確認
  - `public/sw.js` の VERSION を v3 に上げた（古いモデルのキャッシュを捨てる）
  - 確認: 型チェック、テスト154件、`STATIC_EXPORT=1` ビルド、ブラウザ（タイムアタックが 読み込み→READY→GO の順で始まる）。実機（iPad）は未確認

---

## 9. セッション間の運用ルール

- **クラウド（claude.ai/code）**: プログラム作業（エンジン・画面・テスト）を主に担当。
- **PC（Windows, `C:\Users\takum\study-car-race-tycoon`）**: 画像生成（Codex CLI）、Blender など PC にしかない作業を担当。
- 作業前に `git pull`、作業後にコミットして `git push`。同じファイルを両方で同時に編集しない。
- 作業ブランチ: `claude/charming-ride-gpmu0z`（現在のリポジトリの既定ブランチ）。
- コミットやプルリクエストの本文にモデル名を書かない。
