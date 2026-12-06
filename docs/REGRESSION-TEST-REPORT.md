# REGRESSION-TEST-REPORT

日期：2026-12-06。全部结果为本轮实测（2026-12-06，Windows 11 build 26300，Node v24.19.0 / Electron-Node v24.21.0，PowerShell 7.7.0）。

## 汇总

| 测试项 | 总数 | PASS | FAIL | SKIP | 证据 |
|---|---:|---:|---:|---:|---|
| 全量 `npm test` | 176 | 174 | 0 | 2 | `test-results/remediation-npm-test-final.log` |
| Mute 重试（T01） | 7 | 7 | 0 | 0 | `node --test test/mute-retry-journal.test.js` |
| 受管 owner（T03） | 4 | 4 | 0 | 0 | `node --test test/managed-owner.test.js` |
| Diagnostics（T04） | 4 | 4 | 0 | 0 | `node --test test/diagnostics-dto.test.js` |
| 导航/Profile 策略 | 5 | 5 | 0 | 0 | `test/g5-profile-policy.test.js`（含门控断言） |
| hostlink ctrl（T08） | 2 | 2 | 0 | 0 | `test/ctrl-path-regression.test.js` |
| 打包 `test:pack` | 7 | 7 | 0 | 0 | `test-results/remediation-pack-final.log` |
| Native regression | 17 | 17 | 0 | 0 | 本轮新 Helper `1FE279E5…` |
| Engine native | 4 | 4 | 0 | 0 | 受管适配器启动 |
| Native UX process | 10 | 10 | 0 | 0 | 本轮 |
| Loader（mute/release） | 2 | 0 | 2 | 0 | `test-results/remediation-loader.log`（真实执行，非 SKIP） |

## SKIP 明细（不计入 PASS）

`npm test` 中 2 项 skip 为 `mute-loader`、`release-loader`：它们要求 `DSH_TEST_RUNTIME_ANCHOR/MODULES/INSTALLED_HOME`；在默认 `npm test` 环境下按设计跳过。本轮已用 Electron-as-Node + ASAR 锚点单独执行，见下。

## Loader 真实执行结果（BLOCKED）

命令（Electron-as-Node，`ELECTRON_RUN_AS_NODE=1`）：
`"DeepSeek Harness.exe" --test test/mute-loader.test.mjs test/release-loader.test.mjs`，环境：`DSH_TEST_RUNTIME_ANCHOR=test-results/loader-anchor`、`DSH_TEST_RUNTIME_MODULES=…/anchor/modules`、`DSH_TEST_INSTALLED_HOME=test-results/loader-home`（当前 ZIP 已解包至 `profiles/notifier-acceptance/node_modules/dsh-task-notifier`，32 文件、version 2.2.0）。

结果：2 项均**真实执行**（不再 SKIP），均 FAIL：

```
Error: EISDIR: illegal operation on a directory, read
    at readPackageManifest (app.asar/dsh/node_modules/@deepseek-ai/dsh-app-boot/lib/index.js:1489)
    at collectInstallationScopePackages (...:1502)
    at Module.createRuntimeResolution (...:1554)
```

根因：`dsh-app-boot` 需要枚举完整 DSH 安装域（`node_modules` 全量包清单）。本机只有打包 ASAR（459,372,732 B / 20,564 文件），未复制成真实安装树；shim 锚点无法满足其枚举契约。补齐隔离 profile 的 `package.json`/`cordis.patch.yml` 后，release-loader 仍停在同一处（`EISDIR at dsh-app-boot/lib/index.js:1489`）。**这是环境/安装树缺失导致的 BLOCKED，不是被测代码缺陷，也不代表 Loader 可用。**

## 失败修复记录（同一轮内）

- 7 项 T01 测试初次失败：测试自身缺陷（`const` 数组上 `calls++`；Journal 身份 id 不匹配；v1 历史行缺 `hostInstance`；deadline 超 `MAX_ATTEMPT_WINDOW`）。全部为测试侧修正，产品代码逻辑未因测试而放宽。
- `settings-api` 词典断言：原实现用 `JSON.stringify` 比较，对键序敏感；改为**键序无关且 realm 安全**的排序序列化比较（VM 上下文的 `Object.prototype` 与宿主不同，`deepStrictEqual` 会因原型身份失败）。比对内容未放宽（仍是全键全值）。
- `docs-contract` 曾因 README 改写丢失 `CONTENT_LOADED` 关键词失败；恢复该边界陈述。
- 两项计时测试在并行负载下抖动：改为"由构造保证"的确定性等待（重试间隔 400 ms > 300 ms 窗口），断言未削弱。
