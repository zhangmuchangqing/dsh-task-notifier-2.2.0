# 独立复核附注（Loader 专项）

复核者：`agent-1`（未参与实现、只读、在 `git archive` 一次性副本中运行；模型 `deepseek/deepseek-v4.1-flash-1017-free`）。
受测版本：HEAD `9270b6f`；ZIP `A6906004…`（141,218 B / 32 entries）；Helper `A66C52A2…`。

## 结论：VERIFIED

复核者独立跑出 3 次 2/2 PASS（含全新副本、Windows 风格 env），并做了 4 组对照：

| 对照 | 结果 | 意义 |
|---|---|---|
| 去掉三个 `DSH_TEST_*` | 2 skip / 0 pass | skip 不冒充 pass |
| 改用普通 `node --test`（非 Electron） | 2 fail，`ERR_MODULE_NOT_FOUND … app.asar\…\cordis\lib\index.js` | 通过依赖真实 ASAR 安装域，非偶然 |
| 负向对照 A：把副本内插件 `src/index.js` 改为抛错 | release-loader **1 fail**，报错即该 sabotage 信息 | 确实挂载 ZIP 内插件源码 |
| 负向对照 B：把副本内 `config-store.mute()` 改为失败 | mute-loader **1 fail**，`code:'negative-control'` | 确实走生产 `ConfigStore.mute` |

其它独立观察：
- shim 指向真实实现（`cordis.Context` 3364 字符真实类、`Loader extends EntryTree`、`ConfigEditor` 原型含 `configuration/edit/entries`）；非 mock。
- `app.asar` 209,083,008 B，mtime **2026-11-18T11:34:12Z**，运行前后一致；`app.asar.unpacked` 同。
- `loader-anchor` 仅 **5 文件 / 660 B**；`loader-home` 34 文件 / 389,275 B（= ZIP 32 件 + 2 个 profile 夹具）。
- `git diff --stat 2513d2f HEAD -- test/mute-loader.test.mjs test/release-loader.test.mjs`：**空**（两条测试自基线未被改动，skip 条件原样）。

## 复核提出的修正（已全部落实）

| # | 问题 | 处置 |
|---|---|---|
| G01 | 我方称"两项均调用真实生产实现"过于笼统：mute-loader 的 runtime 是测试自写 stub | 已改为分项如实描述（见报告 §5） |
| G02 | "未复制任何文件"字面不成立（loader-home 含 ZIP 解包件） | 已改为"未复制 DSH 安装树"，并列出 loader-home 实际构成 |
| G03 | release-loader 仅断言父目录 `ipc` 存在，断言薄于主张 | **已加固**：新增"存在 per-profile 根且 `protocol-3` 版本化根被创建"断言；加固后重跑仍 2/2 PASS（`remediation-loader-strengthened.log`） |
| G04 | native 三项（17/4/10）复核者未运行 | 保持 INCONCLUSIVE 于独立口径；主 Agent 本轮实测结果单列，不冒充独立证据 |
| G05 | 安装域 459 MB/20,564 文件为只读统计，未复算 | 已在报告注明为只读统计 |
| G06 | mute-loader 运行残留 `test-results/mute-loader-*` 目录（junction 未清净） | 属 gitignored 隔离目录，保留为证据，不删除既有测试证据 |
| G07 | 仓库源码 CRLF、ZIP 内 LF（`equalIgnoringCRLF=true`） | 已在报告中注明引用哈希需区分来源 |

## 边界

Loader VERIFIED **仅**证明："当前 2.2.0 ZIP 在真实 DSH Loader 下可挂载，并完成一次真实 ConfigEditor Mute 持久化且不触发重新挂载"。
**不证明**：官方 `dsh plugin` 管理器安装、卸载/升级/回滚、签名、真机桌面、D01–D19、跨用户/Job/exactly-once。
