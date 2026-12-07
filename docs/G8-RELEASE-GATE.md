# G8 发布就绪评估（终版）

日期：2026-12-07。

| 项目 | 状态 | 关键依据 |
|---|---|---|
| CODE | **VERIFIED** | 协议 4 对端认证实现并有真实管道测试；事务故障注入 4/4；npm 197/194/0/3、native 17/4/10、pack 7/7 全绿；确定性构建保留。唯一保留 OPEN：pipe ack（G7-21，如实 skip，控制面默认关闭） |
| LOADER | **VERIFIED** | 新 ZIP（protocol 4）重跑 2/2 |
| INSTALLATION | **VERIFIED** | 官方管理器 remove+add exit 0，33 文件，Helper 一致 |
| SECURITY | **PARTIAL** | 协议 4 认证+审计已实现并测试；但文件通道（默认）无对端认证为已知边界；无签名；跨用户未实测 |
| WINDOWS ACCEPTANCE | **BLOCKED** | D01–D19/跨用户/Job/音频/多屏/睡眠（`G8-WINDOWS-ACCEPTANCE-REPORT.md` 全 BLOCKED + 脚本草案） |
| SIGNING | **BLOCKED** | 无证书（`G7-CODE-SIGNING-READINESS.md` 方案就绪） |
| UPGRADE | **BLOCKED** | 无受信旧版本包（禁止伪造） |
| RELEASE | **NOT READY** | 硬条件：签名、D01–D19、跨用户、ack 闭环均未达成 |

## G8 相对 G7 的推进

| 项 | G7 | G8 |
|---|---|---|
| 协议 | 3（无认证管道源码不存在） | **4**（Named Pipe 认证实现+测试；默认关闭） |
| 事务 | unknown fence（result-ready 一律误 fence） | **持久化结果跨重启存活**；4 项故障注入锁定 |
| 确定性构建 | 已实现 | 保留（种子含 PipeControl.cs） |
| 测试 | 176 项 | **197 项**（+pipe 13+pipe-native 3+txn 4+argv 1） |
| 安装生命周期 | VERIFIED（32 文件） | **VERIFIED**（33 文件，protocol 4） |

## RELEASE 结论

**NOT READY**。未满足的硬条件：正式签名、D01–D19 独立设备验收、跨用户实测、pipe ack 闭环（或维持文件通道默认并接受该边界由发布方签署确认——需产品决策）。G8 已把所有**当前环境可完成**的阻断项闭环；剩余阻断全部依赖外部资源（证书、设备、第二账户、受信旧版本包）。
