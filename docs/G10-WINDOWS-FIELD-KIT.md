# G10-WINDOWS-FIELD-KIT

日期：2026-12-07。D01–D19 现场验收工具包（设备到位后逐项执行）。

## 使用说明

每项测试在独立 DSH_HOME 与隔离 Helper 下执行。测试前记录 Helper SHA-256（8595B2EF…）与 OS build。每项测试记录：执行命令全文、开始/结束时间、期望、观察、exit code、日志路径、截图/采集。FAIL 时保留原始 state.kv/events/ 目录。测试后运行清理脚本删除临时目录。

## 逐项脚本

### D01 通知弹出
```powershell
$root = New-Temp; & helper.exe $root --allow-file-control
# 写 queue notification; 等 3s; 读 state.kv → 断言 cards=1 visible=1 paintVerified=true
# 日志: $root/events/*.kv + $root/state.kv
# PASS: cards=1; FAIL: cards=0 或 paintVerified=false
```
### D02 通知关闭
```powershell
# 同 D01 设置 durationMs=3000; 等 4s; 读 events/ → 断言 type=closed 存在
```
### D03 点击唤起（预期安全拒绝）
```powershell
# 写 queue; 等 paint; 发 ctrl type=dismiss id=... → 观察当前行为
# 当前安全门控下预期 window-binding-untrusted 拒绝
```
### D04 会话导航
```powershell
# 需真实 DSH Desktop client；设置 navigationSupported=1；点击卡片
```
### D05 Mute 持久化
```powershell
# 已由 Loader mute-loader 真实覆盖（隔离环境 2/2 PASS）
# 现场确认：在 Desktop 中点击静音 → 重启 → filters.mutedSessionIds 仍包含
```
### D06 物理音频
```powershell
# config.kv sound=1 scheme=wood; 发通知; 人耳确认可闻
# played receipt ≠ 可闻证明
```
### D07–D09 容量/替换/过期
```powershell
# native-ux 已覆盖（隔离 10/10）；现场确认相同行为
```
### D10 主题/DPI
```powershell
# config.kv theme=dark/light followTheme=1; 多 DPI 屏幕
```
### D11 锁定升级（需授权）
```powershell
# 破坏性：锁定 Helper 文件后触发升级
```
### D12 磁盘满（需授权）
```powershell
# 破坏性：填充磁盘后发通知 → 预期 QUEUE_FULL fail-closed
```
### D13/D14 崩溃恢复
```powershell
# taskkill /F helper → 重启 → 断言 journal unknown + 不重执行
```
### D15 跨用户拒绝
```powershell
# runas /user:UserB "cmd /c echo test > <ipc_root>\ctrl\fake.kv"
# 预期：NTFS 拒绝写入
```
### D16 跨 Profile
```powershell
# 两个 DSH_HOME 并行 → instance 不同
```
### D17 睡眠恢复
```powershell
# psshutdown -d → 30s 后唤醒 → 断言 state.kv 仍有效
```
### D18 多屏
```powershell
# ≥2 显示器 → 移动到副屏 → 断言窗口在副屏
```
### D19 长稳 24h
```powershell
# 连续 24h 运行 → 每小时采样 state.kv + 进程句柄数 + 内存
```

## 安全风险说明

D11/D12 为破坏性注入，可能导致数据丢失或系统不稳定，必须单独授权后在隔离设备执行。
D15 需创建第二用户账户。
