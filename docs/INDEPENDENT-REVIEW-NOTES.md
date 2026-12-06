# 独立复核发现与处置（并入本报告附注）

主 Agent 在整改完成后，委派**未参与实现**的独立复核角色（`agent-1`，独立会话、只读、未修改受测仓）复核。其结论及我方处置如下。

| # | 复核发现 | 我方处置 | 状态 |
|---|---|---|---|
| 1 | T01 修复有效：把源码换回基线后新测试 3 pass/4 fail；三次变异（deadline/owner/state 判据）全部被测试杀死 | 无需改动 | **VERIFIED** |
| 2 | T03 主路径 fail-closed 有效，但 `src/notifier.js`（随 ZIP 发布的 CLI）与 `hostlink.js` 兼容单例仍可 raw spawn | 已修：两处均纳入 `requireManagedProcess` 门控（`DSH_NOTIFIER_ALLOW_RAW_SPAWN=1` 为唯一逃生口）；新增 2 项测试锁定"唯一启动点 + 守卫在前" | **FIXED** |
| 3 | T04 投影正确：真实 `HelperSupervisor.status()` 经 bridge 后不含路径 | 无需改动 | **VERIFIED** |
| 4 | T02/T05 只门控了按钮，**整卡与子控件 Click 仍调用 RaiseOpen**，光标仍为 Hand；我的测试把"恰好 2 次 OpenAvailable"钉死 | 已修：`openBtn.Click`、子控件 `c.Click`、整卡 `Click` 三处全部改为 `if (host.OpenAvailable)`；两处光标改为 `OpenAvailable ? Hand : Default`；测试改为断言 3 处门控 + 0 处无门控调用 | **FIXED** |
| 5 | `NativeUxTests.cs` 删除了 open 失败反馈与 `open-failed` 事件断言（覆盖被放宽） | 已恢复：新增"程序化 RaiseOpen 仍 fail-closed"检查，断言反馈文案与 attempt 绑定的 `open-failed` 事件；`Check` 数 19→20 | **FIXED** |
| 6 | `IMPLEMENTATION-STATUS.md` 当前身份节哈希陈旧（8834F7F3 vs 实际） | 已修：全部文档同步为最终哈希（见下） | **FIXED** |
| 7 | `REGRESSION-TEST-REPORT` 把两条 Loader 都归因 EISDIR；diagnostics 测试数记为 5 | 已修：两条均为 `EISDIR at dsh-app-boot/lib/index.js:1489/1502/1554`（release-loader 在补齐 profile manifest 后同样停在此处）；diagnostics 测试实数 4 | **FIXED** |
| 8 | `RELEASE-READINESS-REPORT` 把"独立审计"标为 VERIFIED 而实际无附注，且同文件另处写 INCONCLUSIVE | 已修：本附注即实际记录；门禁表该行改为"独立复核已执行（发现 5 类问题并促使修复）；受限验证入口未达 VERIFIED" | **FIXED** |
| 9 | Helper 字节与源码同一性不可复现（三次编译三个哈希） | 接受为真实缺口，已写入 HELPER-IDENTITY-REPORT | **INCONCLUSIVE（如实保留）** |

## 最终身份（本次报告固定）

- Helper：56,320 B，`A66C52A2BD8387846A8F628EE356619C57292CC9E9A16D090965918728D13A61`
- ZIP：`dist/dsh-task-notifier-2.2.0.zip`，141,218 B，32 entries，`A69060048ACC7AF66D215C9123993A324199B4876699F6309E2B39FEC7896ED0`
- 协议 3；metadata 与 provenance 三源一致

## 复核限制

- 复核角色未运行 `test:native`（会启动 WinForms 桌面组件）与 D01–D19 现场；其 T02/T05 结论为静态审查。
- 复核使用 `git archive` 一次性副本，受测仓零写入。
