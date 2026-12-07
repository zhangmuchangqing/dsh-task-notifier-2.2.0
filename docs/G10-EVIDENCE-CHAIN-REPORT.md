# G10-EVIDENCE-CHAIN-REPORT

日期：2026-12-07。

## 证据链

源码提交（6806f8a）→ 构建（build-host.ps1 + pin-helper-mvid.mjs）→ Helper（8595B2EF…，67,584 B）→ ZIP（4E16E4EB…，150,363 B / 33 entries）→ 官方安装（33 文件，Helper 一致）→ Loader（2/2）→ pipe-native（3/3 含 ack）→ 事务故障注入（4/4）→ npm test（197/195/0/2）→ 发布候选冻结。

## 证据清单

| 证据 | 文件/位置 | 对应版本 |
|---|---|---|
| 基线审计 | docs/G10-BASELINE-AUDIT.md | 6806f8a |
| G9 报告 ×8 | docs/G9-*.md | 09d89e9 |
| G8 报告 ×5 | docs/G8-*.md | 09d89e9 |
| G7 报告 ×11 | docs/G7-*.md | 2be8239–f15ca6c |
| npm test 日志 | test-results/g10-full-npm.log | 6806f8a |
| pack 日志 | test-results/g10-full-pack.log | 6806f8a |
| native 日志 | test-results/native-regression.json 等 | 6806f8a |
| pipe-native | test-results/g9-pipe-native2.log | 8595B2EF |
| 管道稳定性 | test-results/g10-pipe-stability.log | 8595B2EF |
| 故障注入 | test/g8-txn-fault-injection.test.js 运行输出 | 6806f8a |
| Loader | test-results/g9-loader.log | 4E16E4EB |
| 官方生命周期 | test-results/g7/logs/g8-add.out | 7D6F2FC2→4E16E4EB |
| 确定性构建 | test/g8-deterministic-verify.mjs 运行输出 | 6806f8a |

## 历史报告与当前版本的关联

G2–G6 报告对应 protocol 3 时代（v2.1-candidate 旧基线或旧 ZIP）；G7 报告对应 32-entry protocol 3 候选；G8 报告对应 protocol 4 首次实现（33-entry ZIP `7D6F2FC2…`）；G9 报告对应 ack 修复后（ZIP `4E16E4EB…`）；G10 对应当前冻结 `6806f8a`。**只有 G9/G10 报告描述当前候选。**
