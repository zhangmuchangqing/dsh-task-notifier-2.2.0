# G7-OFFICIAL-MANAGER-IMPLEMENTATION-AUDIT

日期：2026-12-06。

## 确认方式分级

| 事实 | 源码 | 运行时 | 文档 | 未确认 |
|---|---|---|---|---|
| CLI 入口与语法：`dsh [--profile] <name>`；`dsh plugin --profile <name> <pnpm-args...>`（help 实测输出） | `@deepseek-ai/dsh/lib/bin.js` + `src/plugin.ts` | `--help` 运行时 exit 0 实测 | help 文本 | — |
| 管理器实现：`runPlugin()` 委派 `@deepseek-ai/dsh-plugin-manager/operations` 的 `runPluginCommand`/`runProfilePnpm`（pnpm 透传） | `src/plugin.ts:1-108` 已读 | add/remove 实测 | — | plugin-manager 内部 pnpm 调用细节未逐行审 |
| 安装路径：`$DSH_HOME/profiles/<name>/node_modules`；注册：profile `package.json` 的 `dependencies` + `dsh.profile.bundles` | 同上 + 官方 `add` 后实测 manifest | 实测（install1/file add/remove/re-add ×5 次） | — | — |
| 激活：Loader 按 profile manifest 挂载 bundle；插件以 patch-layer/bundle 注册 | `dsh-app-boot` `loadProfileDirectory`（运行时读） | `test/g7-activation.mjs`：真实 cordis Loader 挂载官方 profile，插件 entry 真实执行（appliedEffects=1） | — | Desktop GUI 激活 UI 未验（无桌面会话） |
| 版本兼容审批：`allow-version/revoke-version/version-exemptions` | `src/plugin.ts:18-63` | 未运行 | help | — |
| 卸载/重装/回滚 | pnpm remove/add 透传 | 实测（remove 后目录删除、manifest 清空；中断后恢复） | — | — |
| 更新 | pnpm add 覆盖 | 通过三轮 add/remove 等价覆盖 | — | 原位 `update` 子命令不存在（pnpm 语义即 add 覆盖） |

## 关键发现

1. **`dsh plugin` 对非 desktop profile 就是 pnpm 的类型化透传**（`runPluginCommand`），安装目录、注册、锁（`withFileLock` on `package.json`）由 DSH 管理，包操作由 pnpm 执行。desktop profile 要求先由 Desktop 应用初始化（`requireDesktopProfile`）。
2. **注册位置是 profile `package.json`，不是 patch 文件**：官方 `add` 会把插件写入 `dsh.profile.bundles` 与 `dependencies`（实测），`cordis.patch.yml` 保持 `[]`。这对任何"手动解压冒充安装"是可区分的判据（真安装有 manifest 注册 + `.plugin-manager` 目录 + `pnpm-lock.yaml`）。
3. **peer 警告**：`@deepseek-ai/schemastery@~3.19.0` peer 由 DSH 运行时提供（Schemastery peer 已在装载时解析），add 时 pnpm 打 WARN 属预期，非缺陷（与历史 G2 记录一致）。

## 结论

官方管理器**源码+运行时双确认**；隔离 profile（`test-results/g7/home`）的安装、激活、卸载、重装、三轮生命周期、中断恢复全部通过真实 `dsh plugin` 完成。
