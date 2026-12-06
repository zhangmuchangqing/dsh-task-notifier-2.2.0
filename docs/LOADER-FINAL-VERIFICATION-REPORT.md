# LOADER FINAL VERIFICATION REPORT

日期：2026-12-06。对象：`dsh-task-notifier-v2.1-candidate`（`dsh-task-notifier@2.2.0`，protocol 3）。

## 1. 原始问题与根因

**现象**：`mute-loader` / `release-loader` 在默认 `npm test` 中 SKIP；强行提供环境后失败于
`Error: EISDIR: illegal operation on a directory, read`
↑ `dsh-app-boot/lib/index.js:1489 (readPackageManifest)` ← `:1502 (collectInstallationScopePackages)`。

**根因（读源码确认，非候选代码缺陷）**：

```js
function readPackageManifest(anchor) { return JSON.parse(readFileSync(anchor, "utf8")); }
function collectInstallationScopePackages(installAnchor, skippedBundles) {
  const canonicalAnchor = join(realModuleDirectory(dirname(installAnchor)), basename(installAnchor));
  const appManifest = readPackageManifest(canonicalAnchor);   // ← anchor 必须是「清单文件」
```

DSH 的 `installAnchor` 语义是**包清单文件路径**（其 `dirname` 才是安装包目录）。此前的测试环境把
`DSH_TEST_RUNTIME_ANCHOR` 指向了**目录**，于是 `readFileSync(<目录>)` → `EISDIR`。
第二个叠加因素：测试用 `join(modules, pkg, 'lib', …)` 平铺寻址，而真实安装把四个包放在
`@deepseek-ai/` 作用域下，直接指向 ASAR 的 `node_modules` 同样解析失败。

**判定**：测试环境参数/布局错误。**候选代码与 ZIP 未被牵连**；因此本轮未修改任何生产代码。

## 2. 安装树来源与完整性

| 项 | 值 |
|---|---|
| 安装根 | `D:\AI\Deepseek Harness\resources\app.asar` |
| app.asar | 209,083,008 B，mtime **2026-11-18T11:34:12Z**（早于本会话，证明未被本轮写入） |
| dsh 安装域 | `app.asar/dsh`，459,372,732 B / 20,564 文件（只读统计） |
| DSH CLI 包清单 | `app.asar/dsh/package.json`，18,905 B，SHA-256 `EF1E65E27F16FEEB54ADEAD68173E52A5A755D0D02602335BBF5D41CE3554FD9` |
| Loader 入口 | `@deepseek-ai/{cordis, cordis-plugin-loader, dsh-config-editor, dsh-app-boot}`（均在 ASAR 内，Electron-as-Node 可读） |
| 符号链接/硬链接 | 未发现需要处理的重定向；ASAR 为单文件归档 |
| 敏感数据 | 未读取、未复制任何凭据/令牌/浏览器状态 |

## 3. 隔离方案（零复制）

未复制 459 MB 安装树。采用**原地只读 + 隔离 shim**：

- `test-results/loader-anchor/modules/` 仅含 5 个 shim 文件，内容为指向 ASAR 的 re-export：
  - `cordis/lib/index.js`、`cordis-plugin-loader/lib/index.js`、`dsh-config-editor/lib/index.js`
  - `dsh-app-boot/lib/index.js`
  - `dsh-app-boot/lib/worker/profile-resolution-bootstrap.js`（side-effect import，供 Loader 引导）
- `DSH_TEST_RUNTIME_ANCHOR = <app.asar>/dsh/package.json`（清单文件，符合 DSH 契约）
- `DSH_TEST_RUNTIME_MODULES = test-results/loader-anchor/modules`（满足测试的平铺寻址）
- `DSH_TEST_INSTALLED_HOME = test-results/loader-home`（隔离 home；`profiles/notifier-acceptance/` 内为**当前 ZIP 解包**：32 文件，Helper `A66C52A2…`，与外部一致）

**为什么这样更安全**：未复制 DSH 安装树（459 MB），原安装一个字节都没动（只读访问，`app.asar` mtime 仍为 2026-11-18T11:34:12Z）；隔离目录不含任何 DSH 凭据、不含用户 profile、不含凭据。**需准确表述**：`loader-home` 内确有**当前 ZIP 的 32 个产品文件**解包副本（这是被验收对象本身，不是安装树），外加 2 个手写的 profile 夹具文件，合计 34 文件 / 389,275 B。

## 4. 敏感文件排除记录

在 `test-results/loader-home` 与 `loader-anchor` 递归扫描 `.credentials* / *token* / *apikey* / *.key / cookies* / Local Storage / *password*`：**0 命中**。未复制用户 profile、未读取 `.credentials.yaml`、未接触 API Key。

## 5. Loader 两项测试原始结果

命令（Electron-as-Node，真实 ASAR 安装域）：

```
ELECTRON_RUN_AS_NODE=1 "DeepSeek Harness.exe" --test --test-reporter=spec \
  test/mute-loader.test.mjs test/release-loader.test.mjs
```

| 轮次 | 结果 | 日志 |
|---|---|---|
| 第 1 轮（当前 ZIP） | exit 0，**2 tests / 2 pass / 0 fail / 0 skip** | `test-results/remediation-loader-round1.log` |
| 第 2 轮（当前 ZIP，复跑） | exit 0，**2 tests / 2 pass / 0 fail / 0 skip** | `test-results/remediation-loader-round2.log` |

```
✔ bundled ConfigEditor persists a mute without disposing a linked notifier (2984.6814ms)
✔ the officially installed release ZIP mounts the real Runtime in an isolated Loader (3660.7928ms)
ℹ tests 2  ℹ pass 2  ℹ fail 0  ℹ skipped 0
```

**第一项（mute-loader）**：真实部分是 `dsh-config-editor`（真实 `ConfigEditor` 服务）与仓库内真实的 `src/config.js`/`src/config-store.js`；其 `runtime.js` 是测试自写的合成 stub（基线起如此，见 `test/mute-loader.test.mjs:43-55`），并非生产 runtime。**第二项（release-loader）**：通过 `import('…/node_modules/dsh-task-notifier/src/index.js')` 挂载**当前 ZIP 内的插件源码**，并实例化真实 `cordis` Loader、真实 `dsh-config-editor` 与真实 `dsh-app-boot`；运行期真实创建 `data/actions-v1`、`logs/events.log`、`ipc/<key>/protocol-3/{queue,ctrl,events,receipts,rejected,cache/sound}` 与 `config.kv`。

## 6. 实际修改文件与 Git Diff

**生产代码：无修改。** 本轮唯一新增/变更为测试环境与证据：

- 新增（未跟踪→将纳入忽略区）：`test-results/loader-anchor/**`、`test-results/loader-home/**`（隔离环境，含当前 ZIP 解包）
- 新增日志：`test-results/remediation-loader-round{1,2}.log`、`loader-final-*.log`
- 新增本文档：`docs/LOADER-FINAL-VERIFICATION-REPORT.md`

`git diff`（跟踪文件）在本轮为空 → 候选代码与上一轮 `34dac9b` 完全一致。

## 7. 修复前后对比

| | 修复前 | 修复后 |
|---|---|---|
| 触发方式 | `npm test` 内 SKIP；强跑则 EISDIR | 独立命令真实执行 |
| mute-loader | FAIL（EISDIR） | **PASS** |
| release-loader | FAIL（EISDIR / 早期 ENOENT） | **PASS** |
| 生产代码差异 | — | 无 |

## 8. 全量回归

| 套件 | 结果 | 证据 |
|---|---|---|
| `npm test` | **176 / 174 pass / 0 fail / 2 skip** | `test-results/loader-final-npm-test.log` |
| `npm run test:pack` | **7 / 7 pass** | `test-results/loader-final-pack.log` |
| Loader（真实） | **2 / 2 pass ×2 轮** | `remediation-loader-round1/2.log` |
| native-regression | 17 / 17 | 本轮（Helper `A66C52A2…`） |
| engine-native | 4 / 4 | 本轮 |
| native-ux | 10 / 10 | 本轮 |
| 身份一致性 | Helper = metadata = ZIP 内 Helper | 本轮实测 |
| ZIP 完整性 | 32 entries，`A6906004…` | `pack.ps1` 自检 + 解包核对；隔离 profile 内 32 文件与 ZIP 逐字节一致（独立复核 mismatch=0） |

**SKIP 明细（不计 PASS）**：`npm test` 内 2 项 skip 仍是 `mute-loader`、`release-loader`——它们在默认环境无 `DSH_TEST_*` 锚点，按设计跳过；其真实执行结果见上表（已单独通过）。这 2 项 skip **不冒充 PASS**，也说明默认 `npm test` 覆盖不含 Loader。

## 9. 剩余阻断

1. **官方 plugin manager 安装/激活**：本轮的 profile 是"ZIP 解包 + 手写 profile manifest"的隔离夹具，**不是** `dsh plugin add` 的真实管理器路径。
2. **无签名**；构建不可复现（同源码三次编译三个哈希）。
3. **控制面无对端认证**（协议 3）；协议 v4/Named Pipe 不在本候选。
4. **D01–D19、跨用户 ACL、真实 Job、物理音频、多屏/睡眠**未执行。
5. Loader 通过只证明 2.2.0 ZIP 在真实 Loader 下可挂载并完成一次 Mute 持久化，**不证明**产品发布就绪。

## 10. 候选版本身份

| 对象 | 值 |
|---|---|
| 版本 / 协议 | `dsh-task-notifier@2.2.0` / protocol 3 / anycpu |
| ZIP | `dist/dsh-task-notifier-2.2.0.zip`，**141,218 B，32 entries，SHA-256 `A69060048ACC7AF66D215C9123993A324199B4876699F6309E2B39FEC7896ED0`** |
| Helper | **56,320 B，SHA-256 `A66C52A2BD8387846A8F628EE356619C57292CC9E9A16D090965918728D13A61`** |
| metadata | 与 Helper 一致（provenance 三源与当前 `host/*.cs`、`scripts/build-host.ps1` 匹配） |
| Git | `2513d2f`(基线) → … → `9270b6f`（本轮报告提交）；生产代码最后变更为 `34dac9b` |

## 验收判定

| 条件 | 结果 |
|---|---|
| 两项测试真实执行 | ✅ |
| 两项均 PASS | ✅（2/2，两轮） |
| 无 SKIP 冒充 PASS | ✅（skip 单列，另附真实执行） |
| 安装树复制完整性经核实 | ✅（**零复制**，原安装 mtime 未变；隔离件为 5 个 shim） |
| 原始安装环境未修改 | ✅（app.asar mtime 2026-11-18） |
| 结果可重复 | ✅（两轮一致） |
| 证据可追溯 | ✅（日志路径见上） |

**LOADER STATUS = VERIFIED**（仅指"两项 Loader 测试在真实 DSH Loader 下通过"这一命题）。
产品发布状态**不受此影响**，仍见下方门禁。
