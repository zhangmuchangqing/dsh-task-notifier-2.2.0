# Task Notifier 2.2.0 — G5 进程生命周期

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-30（Asia/Shanghai）
- 适用候选：dsh-task-notifier-v2.1-candidate
- 审计方式：只读源码核对 + 合同测试；不启动真实 Helper、真实子进程或生产流程。

- 完成状态：managed adapter 合约与 provider 源码证据已核验，定向测试通过。
- 未完成状态：真实 Job Object 成员、Breakaway、崩溃/断电和多实例现场未执行。
- 风险：便携合约不能证明 Windows 进程树现场行为。
- 复核记录：test-results/g5-final/lifecycle/ 与 final-regression-round2.log；独立审计待 round2 回报。

## Spec

候选 `src/managed-process.js` 将 DSH `ctx.subprocess` 句柄收窄为三项硬契约：`terminate()`、`waitForExit()` 与 Promise-like `done`。`done` 只报告 spawned command 的 direct outcome；managed range 退出只能由 `waitForExit()` 返回布尔值 `true` 确认。adapter 将 `false`、`undefined`、非布尔对象和 rejection 保持为未确认，并把直接退出标记为不足以证明 descendants 已停止。

候选 `src/hostlink.js` 的 `stopOwnedProcess()` 对 managed child 先调用 `terminate()`，再等待 `waitForExit()`；只有显式 `true` 才返回成功。`settled`、`exitCode` 或 direct `exit` 不能绕过 range proof。dispose 路径在 PID 已退出时仍会调用 managed wait，失败则进入 `HELPER_EXIT_UNCONFIRMED`。

## Standards / installed DSH evidence

已安装 DSH 位于 `D:\AI\Deepseek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh`，provider 为 `@deepseek-ai/dsh-subprocess-local`，Win32 primitive 为 `@deepseek-ai/dsh-win32-process`。

源码证据：

- `dsh-subprocess/src/types.ts` 定义 `done: Promise<SubprocessOutcome>` 与 `waitForExit(signal?): Promise<boolean>`，并说明二者观察同一 managed range。
- `dsh-subprocess-local/src/windows-job.ts` 通过 private runner 维护 `rangeExit`；runner 在 direct result 后仍需成功退出，异常时报告“before proving its managed range empty”。
- `dsh-win32-process/src/process.ts` 的 `spawnJobProcess()` 创建带 `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` 的 Job Object，以 `CREATE_SUSPENDED` 创建目标，调用 `AssignProcessToJobObject` 后 `ResumeThread`；Assign 或 Resume 失败会终止并关闭句柄。
- `dsh-subprocess-local/src/spawn-runner.ts` 标明 Windows Job-owning subprocess runner，`dsh-subprocess-local/src/runner-launch.ts` 将 target stdio 与 runner IPC 分离。

本机普通 Node 测试进程不能直接穿透 Desktop `app.asar` 读取这些 `.ts` 文件，因此合同测试将已核对的安装源路径和关键摘录写入 `installed-provider-contract.json`，并对该审计记录做一致性断言；安装源的原始内容已通过 DSH 的 Electron runtime/file-read 路径读取。

因此，安装源明确具备 Job Object 路径；这只能证明实现材料和静态契约存在，不能替代目标部署的实际成员、ACL、breakaway、崩溃或断电现场。

## Coverage and result

`test/g5-lifecycle-final.test.js` 覆盖：

1. 安装 provider 的 Job Object、suspended-create、Assign、Resume 静态合同；
2. provider `done` 与 managed `waitForExit` 的分离；
3. adapter 对不完整 handle 的拒绝及三项硬契约；
4. 只有显式 `true` 才能设置 `rangeExited`；
5. HostLink 在 direct child 已退出时仍拒绝绕过 managed range；
6. 真实现场边界和 BLOCKED 原因写入 `test-results/g5-final/lifecycle/`。

目标命令：

```text
node --test --test-isolation=none test/g5-lifecycle-final.test.js
```

测试只使用内存 fake handle 和安装源文件读取，不启动 Helper、runner、子孙进程或生产程序。

现场清单：

- [x] 安装 DSH subprocess seam 已定位；
- [x] Windows provider Job Object 源码路径已定位；
- [x] managed adapter 要求 `terminate` / `waitForExit` / `done`；
- [x] HostLink direct exit 绕过已由合同测试覆盖；
- [x] provider contract 证据写入 lifecycle 目录；
- [ ] 真实 Helper / descendant 退出链路：**BLOCKED**（本轮禁止启动）；
- [ ] 真实 Job Object 成员与 kill-on-close：**BLOCKED**（本轮禁止启动）；
- [ ] breakaway 子孙进程：**BLOCKED**（本轮禁止启动）；
- [ ] crash / power-loss / 多实例隔离现场：**BLOCKED**（本轮禁止生产或真实现场）。

结论：G5-C 的 adapter 和 HostLink 生命周期边界为源码支持并经合同测试验证；安装 DSH 的 Windows provider 具备 Job Object 实现路径。真实 Job / Breakaway 仍保持 BLOCKED，不能宣称现场验收完成。
