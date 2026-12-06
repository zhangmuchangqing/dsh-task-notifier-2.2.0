# G7-ROLLBACK-VERIFICATION

日期：2026-12-06。方法：真实官方管理器（`dsh plugin` → pnpm）。

| 步骤 | 结果 |
|---|---|
| 中断注入 | `dsh plugin --profile=g7 add file:…pkg` 启动后 ~80ms 强杀（进程被终止，安装不完整） |
| 恢复 remove | exit 0（pnpm 能清理半安装状态） |
| 恢复 re-add | exit 0，重装后 32 文件、`dsh.profile.bundles` 含 `dsh-task-notifier` |
| 结论 | 官方管理器对中断安装可恢复；无半安装残留阻塞后续操作（日志 `test-results/g7/logs/rollback-*.out`） |

# G7-REINSTALL-UPGRADE-REPORT（要点）

- **重装（G7-06）**：remove→add 后单实例、单注册（`pnpm-lock.yaml` 仅一组 `dsh-task-notifier` 条目；`node_modules` 无重复目录），Helper 哈希与包内一致。
- **升级（G7-07）**：**BLOCKED** —— 无受信旧版本安装包。2.1.0 ZIP 是整改前基线，任务书 §3.2 禁止将其作为安装源；不得伪造旧版本。升级路径（配置迁移、Helper 替换、旧文件清理）因此未验证。
- **三轮生命周期（G7-12）**：分两批各 3/3 一致——A66C52A2…（确定性构建前）3 轮、E9255060…（当前确定性 Helper，rounds 4–6 补跑）3 轮；`test-results/g7/logs/lifecycle.json` 全量记录。
