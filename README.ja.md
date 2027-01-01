# TurboWarp Data Observer

<img src="assets/block-icon.svg" alt="" width="48" height="48">

[English](README.md) | 日本語

構造化データの操作を観察し、回数や履歴の取得と変更通知を扱います。

スレッド実行ポートのあるホストでは変更ごとに独立して受信スクリプトを開始します。先の処理が待機中でも次の変更を受信できます。`startHats` のみを提供するホストでは実行中の同じハットが省略される場合があります。対象のスクリプトを列挙できる場合、起動できなかった件数を未配信数に加えます。大文字と小文字だけが異なるハットを `startHats` が区別できない場合は誤配信を防ぐため起動しません。

> **使える環境:** Plus Editor の機能拡張の追加画面から入れてください。Structured Data など必要な拡張も一緒に入ります。通常の TurboWarp には拡張どうしをつなぐサービス接続口がないので、両方を読み込んでも観察できません。`データ観察 API に接続している`は偽になり、`直前の観察エラー`は `UNAVAILABLE` を返します。

単体版では Structured Data も同じ作品に追加し、両方の非サンドボックス実行を許可します。たとえば A の観察開始後に Structured Data で JSON `[1]` を A に設定すると、書き込みを1回記録します。観察先は利用時に Extension Loader のサービス接続口（v1）で取得します。非サンドボックス実行の許可がなければ単体版は登録されません。接続先がない場合は `UNAVAILABLE` を返します。提供元の交代を検出したときや拡張の破棄時には古い購読を解除します。

単体版は各 VM ステップで通知を処理する前に Structured Data の提供元を確認します。交代したら以前の購読を解除し、保留中の変更を破棄します。新しい提供元で観察を開始し直してください。条件の判定中に Events が交代した場合、古い通知を送らず未配信数に加え、その登録を解除します。新しい提供元へ通知するには再登録してください。Events の交代では観察の累計と履歴は残ります。

## 使い方

`[1,3,5,7,9]` で 9 と 0 を順に二分探索し、中央の値を読むたびに比較を1回記録すると、読み取り5回・比較5回・書き込み0回です。

「A の観察を履歴付きで開始する」を実行し、Structured Data で A を `[3,2,1]` に設定します。バブルソートで比較ごとに「A の比較を1回記録する」を実行し、交換ごとに交換ブロックを1回使います。途中で打ち切らない場合、**比較3回・交換3回**、開始時が `[1,2,3]` なら**比較3回・交換0回**になります。観察の終了後も集計結果を読めます。記録を消すと結果も失われます。

- 原本の ID、クローンの ID、データ名で観察を分離します。データ作成前から観察できます。開始前にある値は初期値として履歴に加え、書き込み回数は増やしません。失敗時は失敗回数だけを増やします。
- 回数のみのモードでは履歴を保持しません。履歴付きでは最古を1番とし、既定で1件の観察につき1,000フレーム・2 MiB、VM の観察全体で履歴予約16 MiB・32セッションを上限にします。JSON の null は文字列 `null`、削除後は空文字と `NO_VALUE` を返します。エラーはスレッドごとに保持します。
- 変更確定後、次の VM ステップで通し番号、操作、パス、変更前後の版と取得可能な値の写しを渡します。通知は既定で1セッション64件・2 MiB まで保留します。未配信数、条件エラー数、履歴破棄数は個別に確認できます。`createScratchObserver` の第4引数で上限を調整できます。
- 「データ A が変わったとき」と `onChange` は任意のイベント通知から独立して動きます。条件付き通知では Named Functions の条件関数に変更内容を渡し、真の場合だけ選んだイベントに通知します。同一の登録は重複させません。解除時は待機中の条件判定も中断します。
- 全停止、次の緑の旗、作品切替で観察と記録を破棄します。必要な結果は全停止の前に変数へ退避してください。履歴は作品に自動保存しません。

## ビルドと検証

Node.js 26 と pnpm 12.31.0 を使用します。単体版、マニフェスト、型定義付きの ESM モジュールを生成します。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check
```

公開前に `pnpm run release:archive` と `npm pack --ignore-scripts` で ZIP と npm アーカイブをローカルに作成できます。`pnpm check` は単体版の権限、ESM の明示的な登録、各配布物の一致を確認します。リリース用のワークフローは `v` とパッケージの版を組み合わせたタグ用です。

## ホストへの接続例

単体版は Loader の `getById` で拡張 ID `kubohiroyastructureddata` を引きます。この API がない旧 v1 ポートに限り、VM の `_loadedExtensions` から該当する非サンドボックスのサービス名を取得します。所有権の確認に失敗した場合は別の登録を探しません。Events と Named Functions はイベント通知や条件関数が必要な場合に追加します。

`RUNTIME_DISPOSED` は作品の読込時にも発生するため、観察状態のみをリセットします。ホストが接続を外す際には `api.dispose()` を呼びます。

同じ VM に接続済みの Structured Data インスタンスを渡します。Algorithm Trace 0.2.0、Structured Data 0.19.0、Named Data 0.10.1 と結合検証しています。公開 API の `observe` から専用の `TraceSession` に操作を渡し、Named Data の候補が利用できれば参照します。

Structured Data 0.19.0 の `data/v1` で直接書き込んだ操作は `observe` を通らず、回数や変更通知に含まれません。次の観測対象の読み取りで版が飛んでいれば `data/v1.read` で最新の値を取得し、履歴にスナップショットを追加します。次の操作が書き込みで直前の版が不明なら変更前の値を省略します。条件判定には Named Functions の `callResult` を使います。解除時は判定を中断し、そのスクリプトは Named Functions が止めます。

並行受信の試験では、ビルド後に `SCRATCH_VM_PATH` に Scratch VM のソースディレクトリ、`LOADER_DIR` に Extension Loader の `dist/scratch-vm`、`EVENTS_VM_HOST` に TurboWarp Events リポジトリの `tests/host.mjs` の絶対パスを指定し、`node tests/observer.vm.mjs` を実行します。Events からは VM の試験環境だけを利用します。コンパイラーの両設定で、原本とクローンの分離、通知の満杯、古い履歴の破棄、直接書き込み後のスナップショット復元、停止を確認します。

```ts
import * as trace from '@kubohiroya/turbowarp-algorithm-trace';
import {createExtension, createScratchObserver, type Runtime, type ScratchApi,
  type StructuredSource} from '@kubohiroya/turbowarp-data-observer';

export function register(scratch: ScratchApi, runtime: Runtime, data: StructuredSource) {
  const api = createScratchObserver(trace, runtime, data);
  scratch.extensions.register(createExtension(scratch, api));
  return () => api.dispose();
}
```

独自ホストには [接続口](src/api.ts) に沿って `createObserver(trace, source, limits)` を使えます。VM では Events の `events/v1` と Named Functions の `function-calls/v1` を利用時に取得します。条件の関数には `callResult` のある Named Functions 0.30.0 以降が必要です。開発 ID と opcode は暫定で、観測とハットの並行実行は VM コンパイラー有効・無効で確認しました。ローカルの Plus Editor で SB3 の再読込後とオフライン HTML で書き込み・比較の回数を確認しました。切り戻し時は観察を破棄して固定版を戻します。

## 関連 Issue

[#442](https://github.com/kubohiroya/turbowarp-plus-packages/issues/442) · [#431](https://github.com/kubohiroya/turbowarp-plus-packages/issues/431) · [#454](https://github.com/kubohiroya/turbowarp-plus-packages/issues/454) · [#461](https://github.com/kubohiroya/turbowarp-plus-packages/issues/461) · [#447](https://github.com/kubohiroya/turbowarp-plus-packages/issues/447)

ビルド構成は [turbowarp-extension-template 0.13.5](https://github.com/kubohiroya/turbowarp-extension-template/tree/57bc0de6de4babb5211cc14da9110bed00e1c2a5) を基にしています。[MPL-2.0](LICENSE) で提供します。
