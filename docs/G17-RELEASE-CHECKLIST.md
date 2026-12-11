# G17-RELEASE-CHECKLIST

日期：2026-12-11。发布前逐项检查清单。

## 发布候选

| 项 | 值 | 已验证 |
|---|---|---|
| 版本 | dsh-task-notifier@2.2.0 | ✅ |
| Protocol | 4 | ✅ |
| Helper | 67,584 B / `8595B2EF6EC2318B514E6AFACAF64ACEDB1DE099F2EF691A56852670D36D920C` | ✅ |
| ZIP | 150,351 B / 33 entries / `A701B01411A1868749074AC25112CCC9B1F4648C72A674A791290D592ABF74AB` | ✅ |
| Git | `24dfa1a`（main，GitHub 同步 VERIFIED） | ✅ |
| 确定性 | 三构建+双生产字节一致 | ✅ |

## 发布前必须完成的项

| # | 门禁 | 条件 | 状态 | 所需资源 |
|---|---|---|---|---|
| 1 | GATE-05 | Authenticode 签名 | **BLOCKED** | OV/EV 证书 + signtool |
| 2 | GATE-06 | 独立设备 D01–D04, D06 | **BLOCKED** | 独立 Windows 设备 |
| 3 | GATE-07 | 跨用户 D15 | **BLOCKED** | 第二 Windows 账户 |
| 4 | GATE-08 | 破坏性测试 | **BLOCKED** | 授权 |
| 5 | GATE-09 | 24h 稳定性 | **BLOCKED** | 24h 窗口 |
| 6 | GATE-10 | 多显示器 D17–D19 | **BLOCKED** | ≥2 显示器 |

## 已完成的项

| # | 门禁 | 状态 |
|---|---|---|
| 1 | GATE-01 冻结身份 | **VERIFIED** |
| 2 | GATE-02 核心测试 | **VERIFIED** |
| 3 | GATE-03 Loader | **VERIFIED** |
| 4 | GATE-04 安装 | **VERIFIED** |
| 5 | GATE-11 升级策略 | **VERIFIED** |
| 6 | GATE-12 回滚 | **VERIFIED** |

## 发布步骤（全部 BLOCKED 项解除后）

1. 执行 `docs/G10-SIGNING-READINESS.md` 签名脚本。
2. 执行 `docs/G10-WINDOWS-FIELD-KIT.md` D01–D04, D06。
3. 执行 `docs/G10-CROSS-USER-TEST-PLAN.md` D15。
4. 执行 `docs/G15-GATE-08-DESTRUCTIVE-TESTS.md` D11/D12（如已授权）。
5. 执行 `docs/G10-STABILITY-READINESS.md` 24h。
6. 执行 `docs/G15-GATE-10-MULTI-DISPLAY.md` D17–D19。
7. 重跑全量回归（npm test + test:pack + native + pipe + Loader + 生命周期）。
8. 重出包（签名后）→ 验证 SHA-256。
9. 逐项确认 GATE-01–12 全 VERIFIED。
10. 判定 RELEASE READY / NOT READY。

## 当前结论

**RELEASE NOT READY。** 6 项 BLOCKED，全部需外部资源。
