# G10-RELEASE-CANDIDATE-FREEZE

日期：2026-12-07。发布候选冻结。

## 冻结身份

| 项 | 值 |
|---|---|
| Git commit | 6806f8a568a2938a0d15e6ffc5add5d7e493ff3c |
| package.json | dsh-task-notifier@2.2.0 |
| protocol | 4 |
| Helper | 67,584 B, SHA-256 8595B2EF6EC2318B514E6AFACAF64ACEDB1DE099F2EF691A56852670D36D920C |
| ZIP | 150,363 B, 33 entries, SHA-256 4E16E4EB61E5D9097DEC296528676378542188C3D8A61A914FC0EC7743941D73 |
| 构建命令 | `pwsh -File scripts/build-host.ps1` + `pwsh -File scripts/pack.ps1` |
| 构建依赖 | csc 14.8.10001.0 (.NET Framework 4.x, AnyCPU Winexe); Node v24.19.0 |

## 确定性验证（G10 复跑）

| 实验 | 结果 |
|---|---|
| `node test/g8-deterministic-verify.mjs`（3 次编译，2 个 temp + 1 个项目内目录） | **三次 SHA-256 全等 `988C8420…`** |
| 生产 `build-host.ps1` 连续两次 | **两次 Helper SHA-256 全等 `8595B2EF…`** |
| 与冻结身份匹配 | **是** |
| ZIP 可重复 | 是（`pack.ps1` 固定 entry 顺序 + DOS 时间戳；G5 起一直如此） |

## 冻结状态

本候选（HEAD `6806f8a`）的 Helper 与 ZIP 哈希在确定性构建下**可复现**。任何同源码同工具链的重编译产生完全相同的字节。`scripts/pin-helper-mvid.mjs` 覆写 COFF TimeDateStamp 与 CLI MVID 为源内容哈希派生值。
