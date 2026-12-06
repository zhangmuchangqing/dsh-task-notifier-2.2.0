# G7-INSTALLATION-LIFECYCLE-REPORT

日期：2026-12-06。全部通过官方管理器（`dsh plugin` → pnpm）在隔离 `DSH_HOME=test-results/g7/home` 完成。安装源：`test-results/g7/pkg` = **当前候选 ZIP 解包**（32 文件）。

## 环境证明

| 项 | 值 |
|---|---|
| 隔离 profile | `test-results/g7/home/profiles/g7`（`DSH_HOME` 指向 `test-results/g7/home`，官方 CLI 实际创建并使用） |
| 管理器实际安装目录 | `profiles/g7/node_modules/dsh-task-notifier` |
| 插件注册 | profile `package.json`：`dependencies["dsh-task-notifier"]="file:…"` + `dsh.profile.bundles=["@deepseek-ai/dsh-base","dsh-task-notifier"]` |
| 管理器状态目录 | `profiles/g7/.plugin-manager/`（官方创建） |
| 配置/锁 | `cordis.patch.yml`（官方模板 `[]`）、`pnpm-workspace.yaml`、`pnpm-lock.yaml`（单条目） |
| 数据/IPC/Helper | 激活探针实测：`data/actions-v1`、`ipc/<profileKey>/protocol-3/{queue,ctrl,events,receipts,rejected}`、Helper 于安装目录 `bin/` 内 |
| 日志 | `test-results/g7/logs/`（install/uninstall/reinstall/rollback/lifecycle 全量 stdout+stderr） |

## G7-01 发现

官方 `add` 正确识别候选包：名称 `dsh-task-notifier`、版本 2.2.0、manifest 解析成功（无错误输出）、32 文件全部安装、Helper 哈希与包内一致、协议 3。peer 警告（Schemastery）为预期行为（运行时提供）。

## G7-02 首次安装

| 检查 | 结果 |
|---|---|
| `dsh plugin --profile=g7 add file:…` | exit 0 |
| 安装目录 | `profiles/g7/node_modules/dsh-task-notifier`，32 文件 |
| 内容完整性 | ZIP 内 32 文件与安装后 32 文件逐项对应（`file:` 安装由 pnpm 从 store 硬链接） |
| Helper SHA-256 | `E9255060…`（与当前候选一致） |
| Manifest/注册 | 见上表 |
| 目录逃逸 | 无（pnpm 虚拟 store 限于 profile node_modules） |

## G7-03 真实激活

`test/g7-activation.mjs`：`dsh-app-boot.loadProfileDirectory` 读官方 profile → 真实 cordis `Loader` + `ConfigEditor` 挂载 → `import(…/node_modules/dsh-task-notifier/src/index.js)` **真实执行插件入口** → Cordis effect 应用计数 1 → 插件创建隔离 IPC 根。**不是仅安装成功。**

## G7-04 核心功能

- Loader 测试（2/2）覆盖：真实 ConfigEditor **Mute 持久化**、真实 Runtime 挂载、隔离 IPC 创建。
- 生产链路其余项（通知触发/Journal 重试/diagnostics/受管守卫/控制面隔离）由 `npm test`（174 pass）+ native-regression 17 项、engine-native 4 项、native-ux 10 项在真实 Helper 上覆盖。
- 物理音频：**BLOCKED**（无设备， played ≠ 可闻，不得 Mock）。
- 连续多次通知：native-ux 内同键替换/容量/队列用例覆盖。

## G7-05 卸载

`dsh plugin --profile=g7 remove dsh-task-notifier`：exit 0；安装目录**真实删除**；`dependencies` 清空、`bundles` 移除插件；无后台进程残留（Helper 由 Runtime 生命周期管理，激活探针已 dispose）。未手动删目录。

## G7-06 重装

remove→add：单实例、`pnpm-lock.yaml` 单组条目、无旧状态污染（Journal/配置由数据目录随激活重建）、Helper 哈希一致。

## G7-07 升级

**BLOCKED**：无受信旧版本安装包（2.1.0 ZIP 是整改前基线，任务书禁止作为安装源）。配置迁移/Helper 替换/旧文件清理未验证，不得伪造。

## G7-08 失败回滚

中断注入（add 启动 60ms 后 kill）→ 官方 remove（exit 0）→ re-add（exit 0，32 文件，Helper 一致，manifest 正常）。官方管理器对中断安装可恢复。

## G7-09 状态一致性

| 维度 | 交叉证据 |
|---|---|
| 管理器报告 vs 磁盘 | add 后 32 文件实测存在；remove 后目录不存在 |
| manifest vs 注册 | `dependencies` 与 `bundles` 双向核对 |
| 进程/Helper | 激活探针真实 spawn/dispose；native 测试进程级验证 |
| Journal | 独立复核插桩确认激活时真实创建 `data/actions-v1` |

## G7-10 三轮生命周期

**两批，合计 6 轮，均 3/3+3/3 一致**（`logs/lifecycle.json` 全量记录）：

- **A66C52A2… 批（确定性构建前）3 轮**：remove exit 0+目录删除、add exit 0+32 文件。
- **E9255060… 批（当前确定性 Helper）3 轮**：同样 3/3 一致（rounds 4–6，2026-12-06 补跑）。
- 独立复核曾指出初版报告把 A66 批的三轮误标为当前 Helper；已按事实改述并补跑当前 Helper 的三轮。

## 终态判定

| 门禁 | 状态 |
|---|---|
| Discovery | **VERIFIED** |
| Installation | **VERIFIED** |
| Activation | **VERIFIED**（CLI/Loader 路径；Desktop GUI 未验） |
| Core Function | **VERIFIED**（除物理音频 BLOCKED） |
| Uninstall | **VERIFIED** |
| Reinstall | **VERIFIED** |
| Upgrade | **BLOCKED** |
| Rollback | **VERIFIED** |
| Lifecycle | **VERIFIED**（3/3） |
