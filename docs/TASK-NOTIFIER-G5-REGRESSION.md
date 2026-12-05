# Task Notifier 2.2.0 — G5 回归环境证据

- 版本：2.2.0 / G5 continuation
- 版本：2.2.0 / G5 continuation
- 日期：2026-11-30（Asia/Shanghai）
- 采样时间：2026-11-30（Asia/Shanghai）
- 适用候选：`dsh-task-notifier-v2.1-candidate`
- 本轮范围：只读运行时取证；仅新增 `test-results/g5-final/environment/` 证据与本报告；未改源码、未改变执行策略、未提权。
- ENV-PTY：**INCONCLUSIVE（当前为非 PTY）**。PowerShell 参数显示 `ConsoleHost`、PowerShell 5.1.26100.9818、`FullLanguage`、`ExecutionPolicy=Bypass`，stdin/stdout/stderr 均重定向，`TERM` 未设置、`WT_SESSION=false`。这证明当前入口是非 PTY 参数形态；没有可复核的 PTY 会话，不能宣称历史 PTY 故障已修复。

- 完成状态：环境证据、文档契约和当前 59/59 便携回归已记录。
- 未完成状态：PTY 真实修复、普通 runner 稳定性、Windows native/UI 和现场矩阵未完成。
- 风险：当前非 PTY 入口不能证明 PTY 故障已经修复。
- 复核记录：test-results/g5-final/environment/、final-regression-round2.log；独立审计待 round2 回报。

## 结论矩阵

| 门槛 | 判定 | 现场证据 |
|---|---|---|
| 非 PTY PowerShell 参数可记录 | VERIFIED | `environment/non-pty-parameters.stdout.txt`，exit `0`；原始 stderr 为空。 |
| Node / npm 可用 | VERIFIED | Node `v24.19.0`、npm `11.17.0`，见 `node-version.stdout.txt`；exit `0/0`。 |
| 普通 `node --test` 受限 pipe 的 EPERM | INCONCLUSIVE（本轮未复现） | 既有 G5 原始日志明确记录 Node test runner `Error: spawn EPERM`：`test-results/g5-20261129/baseline-journal.log`；本轮普通单文件/多文件 runner 未重现该环境错误。为遵守约束，未重试受限 pipe 路线。 |
| `--test-isolation=none` 可运行 | VERIFIED（指定文档契约入口） | `node --test --test-isolation=none test/docs-contract.test.mjs`，5/5 pass，exit `0`，stderr 为空；见 `node-test-isolation-none.stdout.txt`。 |
| 普通多文件 runner 当前行为 | FAILED（产品测试断言） | `node --test test/action-journal.test.js test/core-regression.test.js`，22 项中 20 pass、2 fail，exit `1`；失败为 action-journal retention/prune 断言，不是 EPERM；见 `node-test-multifile.stdout.txt`。 |
| 文件读写与 hash | VERIFIED | 31 bytes UTF-8 精确读回；写入 SHA-256 与读回 SHA-256 相同（大小写差异仅格式），`exact_utf8=true`，exit `0`；见 `file-hash.stdout.txt`。 |
| Git 元数据 | VERIFIED（无元数据） | `git rev-parse --is-inside-work-tree` 与 `git status --porcelain` 均失败；原始 stderr 为 `fatal: not a git repository`；记录于 `git.stderr.txt`，无 `.git` 可供回滚。 |
| 可用命令边界 | VERIFIED | `active-powershell.json`：`powershell`, `node`, `npm`, `git`, `dotnet`, `tar`, `cmd`, `where` 可用；`pwsh`, `csc`, `7z` 不可用。 |

## 普通 Node spawn 与历史 EPERM 的边界

本轮实际执行的普通 `node --test` 单文件和多文件入口均进入测试并产生业务断言结果，没有观察到 spawn EPERM。单文件 action-journal 与 `--test-isolation=none` 均为同样的 7/9（2 个现有 retention/prune 失败），说明 `--test-isolation=none` 在该文件上没有把业务失败变成通过。

历史 G5 原始证据仍有效但属于先前采样：`baseline-journal.log` 的 Node test runner 失败栈为 `Error: spawn EPERM`（`node:internal/test_runner/runner`）；`isolated-package-verify.log` 的 `spawnSync powershell.exe EPERM` 也保留原始 stderr/exit 证据。两条受限路线本轮均未重试，不能把历史 EPERM 推断为当前必现。

## 安全替代入口

- 文档契约回归：`node --test --test-isolation=none test/docs-contract.test.mjs`（本轮 5/5，exit 0）。
- 需要拆分测试时，使用单文件入口并逐项记录失败；不要把业务失败归因于 PTY/pipe。
- 原生/打包入口属于危险入口：`npm run test:native` 会启动 Helper/桌面交互；`npm run pack:zip`、`npm run build:host` 通过 `powershell.exe -NoProfile -ExecutionPolicy Bypass`；`npm run simulate` 使用 `--wait` 可能保持进程。它们本轮未执行。
- `npm test` 是多文件 Node test runner，可能触发受限 worker/pipe 边界；在未获得独立 PTY/权限证据前，不把其失败当作产品回归结论。

## 证据索引

本轮环境证据集中于 `test-results/g5-final/environment/`，并由 `manifest.json` 列出文件大小与 SHA-256。原始 stdout/stderr/exit 分开保存；PowerShell 输出为 Windows Unicode 原始编码，读取时需按 Unicode 解码。

本次未做（及原因）：未执行 `npm test` 全量、`test:native`、`pack:zip`、`build:host`、`simulate`，因为用户要求只读环境取证，且这些入口包含原生 Helper、桌面交互或 `powershell.exe` 子进程危险边界；未重试受限 pipe 路线；未进行 PTY 复核，因为当前工具入口仅提供非 PTY PowerShell。

默认决策（可逆取舍）及依据：将普通 runner 的当前未复现标记为 INCONCLUSIVE，并保留历史 EPERM 原始证据；依据是本轮可复核结果与既有日志结论不一致，且用户明确要求不重试受限 pipe 路线。
