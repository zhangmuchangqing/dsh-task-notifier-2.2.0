# Task Notifier 2.2.0 — G5 整改日志

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-29（Asia/Shanghai）
- 适用候选：dsh-task-notifier-v2.1-candidate
- 证据范围：test-results/g5-20261129、当前源码和测试。
- 完成状态：记录本轮实际修改与验证。
- 未完成状态：中止代理的最终 diff、History 冲突契约和最终产物仍需复核。
- 风险：无 Git，所有差异依赖 baseline-originals 与当前文件指纹。
- 复核记录：主线程已读回关键日志；独立审计待回报。

| 项目 | 结果 | 证据 |
|---|---|---|
| Journal claim/token/recovery | 已修改，便携验证通过 | journal-engine-final.log, journal-ownership.log |
| Runtime duplicate recovery | 已移除 | src/runtime.js |
| Managed range exit | 已修改，定向验证通过 | owned-range.log |
| Event ACK field binding | 已修改，定向验证通过 | lead-hostlink.log |
| Junction detection | 已修改，P1/边界通过 | journal-engine-final.log |
| History conflict quarantine | 现有旧契约与安全目标冲突，未强行改断言 | history-boundary.log |
| Profile/Provenance/Windows | 未闭环 | BLOCKED |