# G7-INDEPENDENT-REVIEW

复核者：`agent-2`（未参与实现、只读复核 + 隔离副本实测；经受限独立验证入口创建）。受测 HEAD：`2be8239`（复核后主 Agent 又补跑生命周期与文档修正，见下）。

## 复核结论

| 项 | 结论 | 复核者实测 |
|---|---|---|
| 官方管理器生命周期 | **VERIFIED** | 本人独立执行 remove（exit 0、目录删除、manifest 移除）+ add（exit 0、32 文件、Helper `E9255060…` 一致、manifest/bundles/`.plugin-manager`/pnpm-lock 恢复）；激活 `test/g7-activation.mjs` exit 0、`appliedEffects=1`、真实 cordis Loader 挂载 |
| 确定性构建 | **VERIFIED** | `pin-helper-mvid.mjs` 代码审查（COFF 时间戳 PE+8 动态定位；MVID 经 PE→可选头→数据目录[14]→CLR 头→BSJB→流头动态找 #GUID，无硬编码偏移；同一驱动种子）；独立跑 `test/g8-deterministic-verify.mjs` 三构建 SHA-256 全等 `DECF8548…` |
| 文件清理 | **VERIFIED（数字修正后）** | manifest 2,323 条存在；抽查 3 条均为 `mkdtemp` 临时根、无 git 跟踪/历史、结论已沉淀于保留日志——删除合理。指出 3 处数字问题（目录数 183→179、删除文件数 off-by-one、≈428 KB 对账缺口），主 Agent 已修正报告 |
| 清理后回归 | **VERIFIED** | `g7-cleanup-npm.log` 176/174/0/2；`native-regression.json` 17/17 且时间戳在 cleanup 之后（helperSha256=E9255060） |
| 报告夸大 | **1 处必须修正（已修正）** | 初版把 A66C52A2 批的三轮生命周期标为当前 Helper；已改述为"两批各 3/3"，并补跑当前 Helper 的 rounds 4–6 使其 3/3 成立（`lifecycle.json` 全量 6 轮） |
| 代码签名 | **VERIFIED（未伪造）** | PE 证书表 RVA 0/size 0（Helper 无 Authenticode）；`trust=file-hash-only`；证书库 0 张 |
| Windows 验收就绪 | **VERIFIED（全部 BLOCKED 未冒充）** | 11 项全标 BLOCKED；"本候选无 host/PipeControl.cs"属实 |

## 复核者提出的修正（全部落实）

1. Lifecycle Helper 哈希声明（A66C52A2 实测 vs E9255060 声称）→ 报告改述 + 补跑 rounds 4–6（当前 Helper 3/3）。
2. 清理报告目录数/文件数/对账缺口 → 已按 179/2,323/差额 ≈371 KB 如实改述。
3. "native (17/4/10)" 简写无依据 → 改为逐套件表述。

## 复核边界

- Desktop GUI 激活路径未验（无桌面会话；CLI/Loader 路径已验）。
- `dsh-plugin-manager` 内部 pnpm 调用细节未逐行审。
- 跨机器确定性未声明（同机三构建）。
