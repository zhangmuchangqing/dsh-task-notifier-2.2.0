# G14-DOCS-CONTRACT-AUDIT

日期：2026-12-07。

## 检查项目

| 检查 | 结果 | 证据 |
|---|---|---|
| README 机读契约块存在 | ✅ | `<!-- docs-contract:start -->` at line 15 |
| `helperProtocol` = {min:4, max:4} | ✅ | line 27 |
| `HELPER_PROTOCOL_MIN/MAX` = 4 与 README 一致 | ✅ | `helper-supervisor.js:13-14` |
| README 正文"协议目标为 3"已更正为 4 | ✅ 本轮修正 | line 61 |
| 新增兼容性章节 | ✅ 本轮加入 | "版本兼容与安装" 章节 |
| 链接到 `INSTALLATION-COMPATIBILITY-POLICY.md` | ✅ | 相对路径 `docs/INSTALLATION-COMPATIBILITY-POLICY.md` |
| 无重复兼容性说明冲突 | ✅ | 仅一处声明"不支持直接升级" |
| 文档区分现有能力与未验证能力 | ✅ | "安全边界见 README"、"未经 Authenticode 签名" 如实声明 |
| 无将 BLOCKED 描述为 VERIFIED | ✅ | 跨用户/签名/多屏均标 BLOCKED |
| docs-contract 测试（`node --test test/docs-contract.test.mjs`） | ✅ 5/5 pass | 本轮验证 |

## 结论

文档契约核验通过。README 协议声明已从 3 更正为 4（正文），兼容性说明已正式加入。政策文档与 docs-contract 一致。
