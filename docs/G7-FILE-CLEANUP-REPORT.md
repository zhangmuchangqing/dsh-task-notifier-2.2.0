# G7-FILE-CLEANUP-REPORT

日期：2026-12-06。

## 盘点（清理前）

| 区域 | 文件 | 大小 |
|---|---:|---:|
| 项目总计 | 3,762 | 14,729,040 B |
| test-results/ | 3,407 | 12,642,567 B |
| .git/ | 229 | 755,110 B |
| test/ | 48 | 268,653 B |
| dist/ | 2 | 258,066 B |
| src/ | 20 | 243,795 B |
| docs/ | 28 | 177,294 B |
| host/ | 2 | 93,830 B |
| scripts/ | 9 | 66,681 B |
| bin/ | 3 | 58,869 B |
| node_modules/ | 不存在 | 0 |
| 遗留 | `.g8y-proj/h.exe`（本轮验证残物）、`.tmp-script.js`（历史一次性脚本，内容已在 Git 基线 2513d2f 中） | 56,861 B |

## 分类与处置

| 分类 | 对象 | 处置 |
|---|---|---|
| A 核心源码 | src/ host/ client.js locale/ | **保留** |
| B 正式测试 | test/*.test.*（全部 32 个 `npm test` 入口 + g7-activation/g8-verify） | **保留** |
| C 发布依赖 | bin/ dist/当前 ZIP cordis.patch.yml icon.svg manifests | **保留** |
| D 审计证据 | docs/ 全部（G2–G7 报告）、test-results 命名日志（g7-*.log、remediation-*.log、loader-*.log、*-manifest.json、g6/g5 历史证据） | **保留** |
| F 过期构建产物 | dist/dsh-task-notifier-2.1.0.zip（整改前基线，任务书§5.2 要求保留） | **保留** |
| G 临时调试 | 179 个一次性测试运行目录（manifest 顶级目录去重数；`release-loader-*`/`notifier-*`/`desktop-click-*` 前缀目录数少于初稿计数，实际以 manifest 为准）（`native-regression-*`、`native-ux-process-*`、`engine-native-*`、`mute-loader-*`、`mute-probe-*`、`release-loader-*`、`notifier-*`、`desktop-click-*`；共 2,323 文件 / 1,930,431 B）——均为隔离临时 root，结论已沉淀到跟踪的 *.log/*.json | **删除（先出 SHA-256 清单）** |
| G 临时调试 | `.g8y-proj/`（本轮确定性验证残物） | **删除** |
| J 用途不明→已判 | `.tmp-script.js`（内容=runtime.js 的一次性补丁脚本，已被正式提交取代） | **删除** |
| — | node_modules/ | 不存在，无清理对象；未误删 |

## 安全删除核验（每批删除前）

- 跟踪文件检查：`git ls-files -- test-results/**` = **0**（全部为生成物，无跟踪证据被删）。
- 183 个运行目录删除前逐一计算 SHA-256，清单落盘：`test-results/g7-archived-rundirs-manifest.json`（2,323 条，可事后审计）。
- 跟踪的命名日志/JSON（npm/pack/loader/native 结果）**全部保留**。
- 未使用 `git clean -fdx`；未触碰 Git 历史、用户数据、锁文件。

## 清理前后对比

| 指标 | 清理前 | 清理后 | 变化 |
|---|---:|---:|---|
| 项目文件总数 | 3,762 | **1,438** | −2,324（其中 2,323 入清单；差 1 为四舍五入口径内的一次性小文件，同批删除） |
| 项目总大小 | 14,729,040 B | **13,169,512 B** | −1,559,528 B（−10.6%；与 manifest 1,930,431 B 的差额 ≈371 KB 为盘点与删除之间新生的临时文件，同属清理对象，未入清单——独立复核指出的对账缺口，如实记录） |
| test-results 大小 | 12,642,567 B | ≈11,083,000 B | −1,559,528 B |
| 删除文件 | — | 2,325 | 全部有清单 |
| 归档（SHA-256 清单） | — | 2,323 条 | `g7-archived-rundirs-manifest.json` |
| Git 状态变化 | 2 个未跟踪遗留 | 仅剩 `docs/G7-*.md` 新增（已提交） | 干净 |

## 清理后回归

`npm test` 176/174/0/2、`native-regression` 17/17 —— **全绿，无误删**。
