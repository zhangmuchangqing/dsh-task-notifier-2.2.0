# G15-GATE-08-DESTRUCTIVE-TESTS

状态：**BLOCKED**（需授权+隔离环境）。

| 测试 | 注入方式 | 预期 | 风险 |
|---|---|---|---|
| Helper 意外退出 | `taskkill /F` | Journal unknown；不重执行 | 低 |
| 主程序异常退出 | kill Runtime | Helper 存活；世代隔离 | 低 |
| IPC 中断 | 删除 ipc/ 目录 | 下次启动重建 | 低 |
| 文件损坏 | 截断 history.jsonl | degraded+quarantine | 低 |
| 锁文件残留 | 创建 .lock 后不释放 | 后续写入 fail-closed | 低 |
| 安装中断 | kill pnpm add | 可恢复（G7 已验） | 低 |
| 数据目录权限异常 | `icacls /deny` | fail-closed 拒绝写入 | 中 |
| 磁盘满 (D12) | 填满磁盘 | QUEUE_FULL fail-closed | **高** |

全部在隔离环境（临时 DSH_HOME + 临时 Helper root）中执行。禁止对生产数据操作。
