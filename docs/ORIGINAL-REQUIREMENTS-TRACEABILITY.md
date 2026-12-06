# ORIGINAL-REQUIREMENTS-TRACEABILITY

日期：2026-12-05。结论先行：**ORIGINAL 12+3 的原始逐项任务文本在全部可检索语料（workspace docs、候选根/候选 docs、最早 dsh-task-notifier-work）中 NOT FOUND**。本轮不做补写；下表以整改任务书的标签为需求锚点，逐项给出当前证据状态。

## 检索记录

- 全树一次递归搜索因 test-results 内失效 fixture junction 返回 rg exit 2（原始错误已记录，2026-12-05 审计）；改用定向目录检索，均无 ORIGINAL/T01-T12/E01-E03 原文匹配。
- 最早材料：2026-11-18 `dsh-task-notifier-work/IMPLEMENTATION-STATUS.md`（实现检查点）与 2026-11-21 技术交接报告，均非原始任务书。

## 需求矩阵（标签 → 当前证据）

| 标签 | 原文 | 当前状态 | 证据 |
|---|---|---|---|
| T01 Helper 安装与更新 | NOT FOUND | IMPLEMENTED（更新故障注入 BLOCKED） | helper-supervisor.js 单句柄校验/版本目录；G5 FAULT-INJECTION D11/D12 NOT RUN |
| T02 打包与发布 | NOT FOUND | IMPLEMENTED（官方安装待隔离验收） | pack.ps1/pack-support.mjs；packaging 7/7 |
| T03 Approval 生命周期 | NOT FOUND | IMPLEMENTED（真实 DSH 未验） | events.js + approval-lifecycle/events 测试 |
| T04 Action Attempt | NOT FOUND | REMEDIATED（本轮 T01） | test/mute-retry-journal.test.js 7 项，32/32 相关套件通过 |
| T05 导航状态 | NOT FOUND | 方案 B 落地（原生入口门控；settings openSession 可用） | g5-profile-policy + NotifierHost OpenAvailable |
| T06 Config CAS | NOT FOUND | IMPLEMENTED | config-store.js；config-store/docs-contract 测试 |
| T07 存储维护 | NOT FOUND | IMPLEMENTED | storage-maintenance.js；storage/journal 测试 |
| T08 Mute 重试 | NOT FOUND | REMEDIATED（同 T04） | 同上 |
| T09 通知状态 | NOT FOUND | IMPLEMENTED | history.js 状态机；history-contract 测试 |
| T10 文档同步 | NOT FOUND | REMEDIATED（本轮 T07） | README/IMPLEMENTATION-STATUS 当前身份锚点 |
| T11 音频许可 | NOT FOUND | IMPLEMENTED | sound.js 合成；AUDIO-LICENSE.md；wood.test |
| T12 Native UX | NOT FOUND | PARTIAL（真机交互 BLOCKED） | native 17/4/10（本轮新 Helper）；桌面交互未验 |
| E01 诊断中心 | NOT FOUND | REMEDIATED（DTO+UI 摘要；完整中心仍无） | diagnostics-dto.test |
| E02 事件指纹去重 | NOT FOUND | PARTIAL（仅进程内） | engine.js dedupe；无双进程测试 |
| E03 Policy/Engine/Host 分离 | NOT FOUND | PARTIAL | 纯函数在 engine.js；无独立 policy 模块 |

完成率口径：NOT FOUND 原文下，任何"原始任务完成率"均为**按标签的估算**，不充当历史精确值（详见 FINAL-REMEDIATION-REPORT 完成率节）。
