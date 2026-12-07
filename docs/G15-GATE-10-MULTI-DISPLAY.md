# G15-GATE-10-MULTI-DISPLAY

状态：**BLOCKED**（需 ≥2 显示器）。

## 测试方案

| 步骤 | 操作 | 预期 |
|---|---|---|
| 1 | 单屏启动 | 通知在 Primary WorkArea |
| 2 | 连接第二显示器 | WorkArea 扩展 |
| 3 | 发通知 | 通知仍在 Primary（当前实现仅 PrimaryScreen） |
| 4 | DPI 缩放变化 | 卡片缩放正确 |
| 5 | 主副屏切换 | 位置重新计算 |
| 6 | 断开第二屏 | 不崩溃；回退到 Primary |
| 7 | 分辨率变化 | WorkArea 更新 |
| 8 | 睡眠唤醒 | 通知正常 |

当前实现 `native-ux.mjs` 断言 `primary WorkArea contains bordered host at all corners`——单屏已覆盖。多屏需真实硬件。
