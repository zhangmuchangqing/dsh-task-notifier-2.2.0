# G12-UPGRADE-POLICY-DECISION

日期：2026-12-07。产品建议（本轮不编写迁移代码）。

## 背景

当前 Helper protocol 4–4（`min=4, max=4`）。旧 2.1.0 基线 protocol 3。两者不兼容：`helper-supervisor.js` 的 `HELPER_PROTOCOL_MIN=4` 会拒绝 protocol 3 Helper。

## 方案 A：支持旧版升级

- 需要：可信 protocol 3 历史发布包（当前不可得）、迁移实现（protocol 协商或双协议支持）、升级测试、回滚验证。
- 优点：已有 2.0/2.1 用户可平滑升级。
- 缺点：增加复杂度；protocol 3 无对端认证的安全边界必须保留。
- 建议：**不推荐**——protocol 3 的安全边界（无对端认证）是 G3–G8 的核心整改对象，保留其兼容性等于保留已知安全弱点。

## 方案 B：全新安装（推荐）

- 明确采用"2.2.0 仅支持全新安装，不支持从 protocol 3 直接升级"。
- 在 README/发布说明中标注：升级需卸载旧版 → 全新安装 2.2.0。
- 用户数据（notifications-v2.jsonl、actions-v1 Journal）位于 DSH_HOME 独立目录，卸载不触碰——重装后自动恢复。
- Supervisor 的版本化安装（side-by-side `v<ver>-<hash16>` 目录）天然支持新旧共存。

## 建议

**采用方案 B。** 在发布说明中明确声明"本版本不支持从 protocol 3 前身直接升级，请先卸载旧版本再全新安装"。这消除了 GATE-11 的升级测试要求（改为 NOT APPLICABLE），需产品负责人正式批准。
