# G17-FILE-GOVERNANCE

日期：2026-12-11。文件治理审计。

## 体量

| 指标 | 值 |
|---|---:|
| 项目文件总数 | 1,894 |
| 总大小 | 13.96 MB |
| test-results/ | 1,560 文件 / 11.2 MB |
| 源码+测试+文档+脚本+构建 | ≈2.8 MB |

## test-results/ 审计

### 证据文件（92 个命名文件，保留）

全部命名日志/JSON 为 G2–G16 各轮验收证据，保留。

### 临时目录（61 个，分类如下）

| 类别 | 目录 | 文件 | 大小 | 处置 |
|---|---|---|---|---|
| **必须保留** | loader-anchor/, loader-home/, g7/ | Loader + 官方安装依赖 | — | **不可删除** |
| **必须保留** | g5-20261129/, g5-final/, g3-*/g6-*/p1-*/pre-remediation-*/final-isolated-*/verified-*/release-*/isolated-* | 历史审计证据 | — | **保留** |
| **可安全删除** | native-regression-* (20) + native-ux-process-* (4) + engine-native-* (4) + mute-loader-* (2) + native-ux-controls-* (2) + 其余 mkdtemp 目录 | 隔离测试临时根，每次运行重建，结论已沉淀到命名 JSON | ≈5 MB | **删除候选** |

**删除候选合计**：约 30 个 mkdtemp 目录 / ≈5 MB（每次 `npm test` 和 `test:native` 会重新生成，删除后不影响任何证据完整性——汇总 JSON 已保存在命名文件中）。

**本轮不执行删除**——等待用户批准。

### 删除候选清单

以下目录在下次 `test:native` 运行时会自动重建，删除不影响任何已保存的证据：

```
native-regression-3U6kgg, native-regression-5NSRFE, native-regression-8spCeR,
native-regression-9KUxhr, native-regression-BiBoHn, native-regression-bwSZ2s,
native-regression-bXs5JH, native-regression-ecSoet, native-regression-IcN0dX,
native-regression-IElkpn, native-regression-J0isoI, native-regression-K3F3Bk,
native-regression-N0hUhA, native-regression-oGSD6l, native-regression-RIAXsC,
native-regression-Ssa2Yr, native-regression-ucvTF9, native-regression-UMptFb,
native-regression-uVIaGk, native-regression-vfZtaJ, native-regression-z0OqQl,
native-regression-Z6HgRF, native-ux-process-CQnSzn, native-ux-process-qlYSUu,
native-ux-process-rfWcgb, native-ux-process-ryKpjP, engine-native-djpNt5,
engine-native-ikiMIS, engine-native-qhiKAK, engine-native-SxEcFq,
mute-loader-7qyc9l, mute-loader-kpIEy7,
native-ux-controls-4a882c89..., native-ux-controls-a7291d83...
```

**预计释放**：≈5 MB。
'@ | Set-Content docs\G17-FILE-GOVERNANCE.md -Encoding utf8
Write-Output 'file governance written'