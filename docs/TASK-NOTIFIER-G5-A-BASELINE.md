# Task Notifier 2.2.0 — G5-A 基线

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-29（Asia/Shanghai）
- 适用候选：dsh-task-notifier-v2.1-candidate
- 证据范围：test-results/g5-20261129/baseline-inventory.json.txt、baseline-originals、候选 package.json、dist/bin。
- 完成状态：环境与文件基线已冻结到证据目录。
- 未完成状态：候选无 Git；无法报告 branch/HEAD/origin/main/clean diff。
- 风险：源码整改后旧 dist ZIP 与当前源码不再同一版本，不能把旧包哈希当作新候选身份。
- 复核记录：Node 24.19.0，Windows PowerShell 5.1，-NoProfile -NonInteractive；普通 test runner 的 pipe spawn 返回 EPERM。

## 基线事实

| 项目 | 结果 |
|---|---|
| package | dsh-task-notifier 2.2.0 |
| platform | win32 |
| Node | v24.19.0 |
| Git | 候选目录无 .git，rev-parse exit 128 |
| 旧 ZIP | 旧证据 SHA `2C5DA602...F39CD61`，仅旧字节身份 |
| 旧 Helper | 旧证据 SHA `DE7E6886...B048BEB` |
| 旧 metadata | 旧证据 SHA `9F6E5C25...4784A5D` |
| filesystem | 文件创建、读回、SHA-256 已验证 |

冻结前源码指纹见 `test-results/g5-20261129/baseline-inventory.json.txt`；源码原件见 `baseline-originals/`。本轮不得把旧 ZIP、旧 Helper 或历史报告冒充当前整改产物。

## 环境验收

命令入口及输出见 `environment-probe.txt`、`baseline-journal-inprocess.log`、`baseline-suite.log`。非 PTY PowerShell 通道实际可执行；历史 PTY 启动故障没有被证明修复。文件写入/读回/哈希、Node、Git 只读查询已执行；完整最终构建和 Windows 行为未执行。