# G7-BASELINE-IDENTITY（终版，2026-12-06）

## 身份

| 项 | 值 |
|---|---|
| 项目 | `dsh-task-notifier@2.2.0`，protocol 3 |
| Git | 分支 `main`；本任务书起点 HEAD 为 `333fbaa`，本轮结束为 **`HEAD` 见 `git log`（G8/清理/报告提交）** |
| Helper | **56,320 B，`E9255060836A4F84E5D84B655BC533B15C79D2BE6D2EC063027BF7EC652A8A26`**（确定性构建产物） |
| Helper metadata | 与 Helper 一致；provenance 三源哈希与当前 `host/*.cs`、`scripts/build-host.ps1` 匹配 |
| ZIP | **141,201 B，32 entries，`AEE88744E28BB14B73221DA7B22D12179821B0BFD6CA397AB9D5A789BB1ED82F`** |
| 历史候选（保留） | G7 起点 ZIP `A6906004…`（141,218 B，`333fbaa` 时点）；整改前 Helper `A66C52A2…`——均已被确定性构建取代，但原始字节保留于本报告与 Git 历史 |
| 构建 | `pwsh -File scripts/build-host.ps1` + `scripts/pin-helper-mvid.mjs`（G8 确定性固定：COFF TimeDateStamp + CLI MVID，种子=源文件哈希） |

## 本轮起点校验（任务书§一逐项）

- HEAD 起点 `333fbaa`：**确认**（本轮第一个 `git rev-parse` 输出）。
- 起点 Helper `A66C52A2…` / ZIP `A6906004…`（141,218 B / 32）：**确认**。
- Loader VERIFIED：**确认**（本轮以新 Helper 重跑官方重装 + Loader 仍 2/2，见 `test-results/g8-loader.log`、`g7/logs/final-*.out`）。

## 变更说明（为何哈希变化）

G8 确定性构建落地后，Helper 的 COFF 时间戳与 MVID 从"构建时刻"改为"源内容哈希"，因此 Helper 与 ZIP 哈希必然改变。这是**构建治理的预期结果**，不是候选内容变化——源码相对 `34dac9b`（上轮整改最后一笔）没有逻辑变更，两轮回归（npm 174 pass / native 17+4+10）结果一致。

## 文件治理后体量

| 指标 | 清理前 | 清理后 |
|---|---:|---:|
| 项目文件总数 | 3,762 | **1,438** |
| 项目总大小 | 14,729,040 B | **13,169,512 B** |
| 清理对象 | 183 个过期测试运行目录（2,323 文件 / 1,930,431 B）+ `.g8y-proj` 遗留 EXE + `.tmp-script.js` | 已删除，SHA-256 清单存于 `test-results/g7-archived-rundirs-manifest.json` |

清理后回归：`npm test` 176/174/0/2、`native-regression` 17/17 —— 全部通过，无误删。
