/* Lazy DSH Client factory. No Host/client package imports, no global DOM writes.
 * Dictionaries and preset data below are embedded from this bundle's own sources.
 */
window.__ModuleLoader__.load({
  id: 'dsh-task-notifier',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const DICTIONARIES = {"en":{"title":"Notification reminders","intro":"Changes save automatically. Adjust notifications and sound here; expand other options when needed.","loading":"Loading Host configuration…","unavailable":"The Host does not expose an editable notification configuration.","readonly":"The Host configuration is read-only.","enabled":"Enable notifications","preset":"Presets","quiet":"Quiet","standard":"Standard","talkative":"Talkative","save":"Save changes","discard":"Discard changes","saving":"Saving…","saved":"Preferences saved by the Host.","retrySave":"Retry saving","autosavePending":"Unsaved changes; waiting to save automatically…","autosaveEnabled":"Valid changes save automatically","unsaved":"Unsaved changes","conflict":"The Host configuration changed. Your draft is preserved; discard it to reload before retrying.","rejected":"The Host refused this write. Your draft is preserved. Check the current configuration and retry.","trigger":"When to remind","background":"When DSH is in the background","always":"Always","tray-only":"Tray only (unverified)","trayNote":"Exact tray state is not verified. Minimized is not the same as in the tray; tray-only selection is disabled.","events":"Notification events","chatCompleted":"Reply ended","chatFailed":"Reply failed","taskCompleted":"Task completed","taskFailed":"Task failed","confirmationRequired":"Confirmation required","appearance":"Appearance","width":"Width (px)","theme":"Theme","auto":"Automatic","dark":"Dark","light":"Light","position":"Screen corner","bottom-right":"Bottom right","bottom-left":"Bottom left","top-right":"Top right","top-left":"Top left","opacity":"Opacity","borderless":"Borderless","followTheme":"Follow the system theme","behavior":"Duration and interaction","successDuration":"Success duration (ms)","failureDuration":"Failure duration (ms)","confirmDuration":"Confirmation duration (ms)","durationHint":"0 stays until dismissed; otherwise 3000–120000 ms.","pauseOnHover":"Pause timeout on hover","clickToOpen":"Open the session when clicked","showSuggestion":"Show a relevant failure suggestion","dedupeMs":"Deduplication window (ms)","idleMinutes":"Resident process idle-exit timeout (minutes)","stackLimit":"Maximum visible notifications","sound":"Sound","soundEnabled":"Enable sound","scheme":"Sound scheme","semantic":"Classic electronic","system":"System","none":"Silent","onlyOnFailure":"Sound only for failures","quietWhenFocused":"Quiet while DSH is focused","quietWhenDoNotDisturb":"Respect Do not disturb","dndNote":"Do not disturb detection depends on native support; an unknown state is not proof that it is off.","filters":"Mute and filters","mutedSessionIds":"Muted session IDs","mutedWorkspaces":"Muted workspace names","ignoreKeywords":"Ignored keywords","linesHint":"One item per line. Empty lines are ignored.","advanced":"Runtime and records","historyLimit":"History capacity","residentHost":"Keep the native host warm","logLevel":"Log level","off":"Off","info":"Info","debug":"Debug","preview":"Appearance preview","previewNote":"This in-page sample illustrates draft width, opacity and border only. It follows the page theme; it is not the native renderer or a delivery test.","previewTitle":"Reply failed","previewBody":"Example session · Connection timed out","previewSuggestion":"Suggestion: check the network connection and retry.","test":"Tests and diagnostics","testNote":"Tests use saved Host preferences, not this draft. Native appearance, playback and window activation depend on implemented Host support. Unavailable operations report an error; a queued request does not prove display.","testKind":"Test event","testNotification":"Send a real test notification","soundTest":"Play a sound sample","testing":"Working…","testQueued":"Request accepted. Actual display has not been confirmed; refresh history for receipts.","testShown":"The Host reported a display receipt.","testPlayed":"The Host reported sound playback.","testNoPlayback":"The Host did not confirm sound playback.","testSuppressed":"The Host suppressed this notification.","history":"Notification history","refresh":"Refresh","clear":"Clear history","clearQuestion":"Clear all notification history? This cannot be undone.","confirmClear":"Yes, clear history","cancel":"Cancel","cleared":"History cleared.","search":"Filter by title or detail","state":"Delivery state","all":"All","queued":"Queued","shown":"Shown","suppressed":"Suppressed","failed":"Failed","disposed":"Closed","empty":"No matching history records.","openSession":"Open session","replay":"Send again","replayNote":"Replay creates a new delivery; it does not change the old receipt.","noSession":"No session identity","hostStatus":"Host status","hostReady":"Native host ready","hostNotReady":"Native host not ready","unknown":"Unknown","focused":"Focused","backgroundState":"Background","navigationFailed":"The session could not be opened.","error":"Operation failed","busy":"Another operation is still running. Try again after it settles.","cancelled":"The operation was cancelled or timed out; delivery may still settle on the Host.","operation-refused":"The Host refused the operation or supplied no success result.","operation-failed":"The Host operation failed. Check the notification host status.","invalid-result":"The Host returned an invalid result.","invalid-input":"The request is invalid.","invalid-json":"The request body is not valid JSON.","json-required":"A JSON request body is required.","body-too-large":"The request body is too large.","confirmation-required":"Explicit confirmation is required.","method-not-allowed":"This request method is not supported.","serviceUnavailable":"This operation is not available on the Host.","unauthorized":"The DSH connection is not authenticated (401).","forbidden":"The DSH Host refused access (403).","networkError":"Cannot reach the authenticated DSH Host.","invalidNumber":"Enter a valid value within the displayed limits.","wood":"Wood","previewSuccess":"Preview completion","previewError":"Preview failure","previewWarn":"Preview approval","moreSettings":"More settings","presetNote":"Presets change reminder timing, events, appearance, interaction, sound, and runtime settings together.","notifications":"General settings","soundRules":"Sound and quiet rules","systemVolumeNote":"Volume follows Windows and the current output device.","created":"Created","testCancelled":"Notification request cancelled.","testUnknown":"No display confirmation.","appWoken":"DSH window activated","navigationSubmitted":"Session navigation submitted","diagTitle":"Runtime diagnostics","diagLifecycle":"Lifecycle","diagHelper":"Helper","diagUnknownActions":"Unresolved actions","diagLogFault":"Log fault","taskNote":"Task completed and task failed only save preferences. Task-board events are not connected in this version."},"zh":{"title":"通知提醒","intro":"更改自动保存。通知和声音可直接调整，其他选项按需展开。","loading":"正在读取 Host 配置…","unavailable":"Host 未提供可编辑的通知配置。","readonly":"Host 配置为只读。","enabled":"启用通知","preset":"预设","quiet":"安静","standard":"标准","talkative":"话痨","save":"保存更改","discard":"放弃更改","saving":"正在保存…","saved":"Host 已保存偏好。","retrySave":"重试保存","autosavePending":"有未保存的更改，等待自动保存…","autosaveEnabled":"有效修改将自动保存","unsaved":"有未保存的更改","conflict":"Host 配置已变化。你的草稿仍保留；请放弃草稿以读取新配置后重试。","rejected":"Host 拒绝本次保存，草稿已保留。请检查最新配置后重试。","trigger":"提醒时机","background":"DSH 在后台时","always":"始终提醒","tray-only":"仅托盘（未验证）","trayNote":"精确托盘状态尚未验证。最小化不等于缩到托盘，因此禁用仅托盘选项。","events":"通知事件","chatCompleted":"回复已结束","chatFailed":"回复失败","taskCompleted":"任务完成","taskFailed":"任务失败","confirmationRequired":"需要确认","appearance":"外观","width":"宽度（像素）","theme":"主题","auto":"自动","dark":"深色","light":"浅色","position":"屏幕位置","bottom-right":"右下角","bottom-left":"左下角","top-right":"右上角","top-left":"左上角","opacity":"不透明度","borderless":"无边框","followTheme":"跟随系统主题","behavior":"时长与交互","successDuration":"成功通知时长（毫秒）","failureDuration":"失败通知时长（毫秒）","confirmDuration":"确认通知时长（毫秒）","durationHint":"0 表示保持到手动关闭；其他值须为 3000–120000 毫秒。","pauseOnHover":"悬停时暂停倒计时","clickToOpen":"点击打开对应会话","showSuggestion":"显示相关失败建议","dedupeMs":"去重窗口（毫秒）","idleMinutes":"常驻进程空闲退出时间（分钟）","stackLimit":"同时显示通知数","sound":"提示音","soundEnabled":"启用提示音","scheme":"声音方案","semantic":"经典电子","system":"系统声音","none":"静音","onlyOnFailure":"仅失败时发声","quietWhenFocused":"DSH 聚焦时静音","quietWhenDoNotDisturb":"遵守勿扰状态","dndNote":"勿扰检测依赖原生支持；未知状态不代表勿扰已关闭。","filters":"静音与过滤","mutedSessionIds":"静音会话 ID","mutedWorkspaces":"静音工作区名称","ignoreKeywords":"忽略关键词","linesHint":"每行一项，空行会被忽略。","advanced":"运行与记录","historyLimit":"历史条数上限","residentHost":"保持原生 Host 预热","logLevel":"日志级别","off":"关闭","info":"普通","debug":"调试","preview":"外观预览","previewNote":"页内示例仅演示草稿的宽度、不透明度与边框，跟随页面主题；并非原生渲染器，也不证明通知已显示。","previewTitle":"回复失败","previewBody":"示例会话 · 连接超时","previewSuggestion":"建议：检查网络连接后重试。","test":"测试与诊断","testNote":"测试使用已保存的 Host 偏好，而非当前草稿。原生外观、声音与窗口唤起取决于 Host 已实现的支持；未提供的操作会报错，请求排队不等于已经显示。","testKind":"测试事件","testNotification":"发送真实测试通知","soundTest":"试听声音","testing":"正在处理…","testQueued":"请求已接收，尚未确认实际显示；请刷新历史查看回执。","testShown":"Host 已报告实际显示回执。","testPlayed":"Host 已报告声音播放。","testNoPlayback":"Host 未确认声音播放。","testSuppressed":"Host 抑制了此通知。","history":"通知历史","refresh":"刷新","clear":"清空历史","clearQuestion":"确定清空所有通知历史？此操作无法撤销。","confirmClear":"确认清空","cancel":"取消","cleared":"历史已清空。","search":"按标题或详情筛选","state":"送达状态","all":"全部","queued":"排队中","shown":"已显示","suppressed":"已抑制","failed":"失败","disposed":"已关闭","empty":"没有匹配的历史记录。","openSession":"打开会话","replay":"再次发送","replayNote":"重发会创建新的通知，不会修改旧记录的显示回执。","noSession":"无会话标识","hostStatus":"Host 状态","hostReady":"原生 Host 已就绪","hostNotReady":"原生 Host 未就绪","unknown":"未知","focused":"前台聚焦","backgroundState":"后台","navigationFailed":"无法打开该会话。","error":"操作失败","busy":"另一操作尚未结束，请稍后重试。","cancelled":"操作已取消或超时；Host 上的实际送达可能仍在结束处理中。","operation-refused":"Host 拒绝操作或没有提供成功结果。","operation-failed":"Host 操作失败，请检查通知 Host 状态。","invalid-result":"Host 返回了无效结果。","invalid-input":"请求参数无效。","invalid-json":"请求正文不是有效 JSON。","json-required":"请求需要 JSON 正文。","body-too-large":"请求正文过大。","confirmation-required":"需要明确确认。","method-not-allowed":"不支持此请求方法。","serviceUnavailable":"Host 尚未提供此操作。","unauthorized":"DSH 连接未认证（401）。","forbidden":"DSH Host 拒绝访问（403）。","networkError":"无法连接到受认证的 DSH Host。","invalidNumber":"请输入显示范围内的有效数值。","wood":"轻木","previewSuccess":"试听完成","previewError":"试听失败","previewWarn":"试听待确认","moreSettings":"更多设置","presetNote":"预设会同时更改提醒时机、事件、外观、交互、声音和运行设置。","notifications":"常规设置","soundRules":"声音与静音规则","systemVolumeNote":"音量跟随 Windows 和当前输出设备。","created":"已创建","testCancelled":"通知请求已取消。","testUnknown":"没有收到显示确认。","appWoken":"已唤醒 DSH 窗口","navigationSubmitted":"已提交会话导航","diagTitle":"运行诊断","diagLifecycle":"生命周期","diagHelper":"Helper","diagUnknownActions":"未决动作","diagLogFault":"日志故障","taskNote":"任务完成和任务失败仅保存偏好。当前版本尚未接入任务事件。"}};
    const PRESETS = {"quiet":{"label":"安静","trigger":{"mode":"background"},"events":{"chatCompleted":false,"chatFailed":true,"taskCompleted":false,"taskFailed":true,"confirmationRequired":true},"appearance":{"width":340,"theme":"auto"},"behavior":{"durationMs":{"success":5000,"failure":20000,"confirm":0},"pauseOnHover":true,"clickToOpen":true,"showSuggestion":true,"dedupeMs":5000,"idleMinutes":10},"sound":{"enabled":false,"scheme":"semantic","onlyOnFailure":true,"quietWhenFocused":true,"quietWhenDoNotDisturb":true},"advanced":{"logLevel":"info","historyLimit":200,"residentHost":true}},"standard":{"label":"标准","trigger":{"mode":"always"},"events":{"chatCompleted":true,"chatFailed":true,"taskCompleted":true,"taskFailed":true,"confirmationRequired":true},"appearance":{"width":380,"theme":"auto"},"behavior":{"durationMs":{"success":8000,"failure":25000,"confirm":0},"pauseOnHover":true,"clickToOpen":true,"showSuggestion":true,"dedupeMs":3000,"idleMinutes":10},"sound":{"enabled":true,"scheme":"semantic","onlyOnFailure":false,"quietWhenFocused":true,"quietWhenDoNotDisturb":true},"advanced":{"logLevel":"info","historyLimit":200,"residentHost":true}},"talkative":{"label":"话痨","trigger":{"mode":"always"},"events":{"chatCompleted":true,"chatFailed":true,"taskCompleted":true,"taskFailed":true,"confirmationRequired":true},"appearance":{"width":420,"theme":"auto"},"behavior":{"durationMs":{"success":15000,"failure":40000,"confirm":0},"pauseOnHover":true,"clickToOpen":true,"showSuggestion":true,"dedupeMs":1000,"idleMinutes":10},"sound":{"enabled":true,"scheme":"semantic","onlyOnFailure":false,"quietWhenFocused":false,"quietWhenDoNotDisturb":true},"advanced":{"logLevel":"info","historyLimit":200,"residentHost":true}}};
    const NS = 'task-notifier';
    const css = `
      .tn-settings { display:flex; flex-direction:column; width:100%; min-width:0; gap:28px; padding:8px 0; font:inherit; font-size:14px; line-height:20px; color:var(--dsw-alias-label-primary); overflow-wrap:anywhere; }
      .tn-settings, .tn-settings * { box-sizing:border-box; }
      .tn-settings :is(h2,h3,p) { margin:0; }
      .tn-settings h2 { font-size:18px; line-height:28px; font-weight:500; }
      .tn-settings h3 { font-size:13px; line-height:22px; font-weight:500; }
      .tn-settings strong { font-weight:500; }
      .tn-heading,.tn-row,.tn-actions,.tn-record-head,.tn-status { display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0; }
      .tn-heading { justify-content:space-between; margin-bottom:-4px; }
      .tn-group { display:flex; flex-direction:column; gap:10px; min-width:0; }
      .tn-card { min-width:0; padding:0 16px; border:.5px solid var(--dsw-alias-settings-card-stroke); border-radius:var(--dsw-radius-xl); background:var(--dsw-alias-settings-card-fill); }
      .tn-row { justify-content:space-between; gap:10px 24px; padding:16px 0; }
      .tn-row + .tn-row,.tn-subsection,.tn-record + .tn-record { border-top:.5px solid var(--dsw-alias-border-l2); }
      .tn-row > :first-child { flex:1 1 auto; min-width:0; }
      .tn-row > :last-child { max-width:100%; }
      .tn-settings :is(.tn-note,time,small,.tn-status,.tn-badge) { font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); }
      .tn-card > .tn-note,.tn-subsection-body > .tn-note { padding-bottom:14px; }
      .tn-settings :is(button,select,input,textarea) { color:inherit; font:inherit; min-width:0; max-width:100%; margin:0; }
      .tn-settings :is(select,input[type=search],input[type=number],textarea) { background:var(--dsw-alias-bg-layer-1); border:.5px solid var(--dsw-alias-border-l3); border-radius:var(--dsw-radius-md); padding:5px 10px; font-size:13px; }
      .tn-settings input[type=number] { width:112px; }
      .tn-settings textarea { display:block; margin-top:8px; width:100%; min-height:80px; resize:vertical; }
      .tn-settings button { display:inline-flex; justify-content:center; align-items:center; gap:4px; min-height:28px; padding:4px 10px; font-size:12px; line-height:18px; border:.5px solid transparent; border-radius:var(--dsw-radius-sm); box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3); background:transparent; cursor:pointer; white-space:normal; }
      .tn-settings button:hover:not(:disabled) { background:var(--dsw-alias-interactive-bg-hover); }
      .tn-settings button.tn-primary { background:var(--dsw-alias-button-primary-fill); color:var(--dsw-alias-label-primary-foreground); box-shadow:none; }
      .tn-settings button.tn-primary:hover:not(:disabled) { background:var(--dsw-alias-button-primary-hover); }
      .tn-settings :disabled { opacity:.45; cursor:not-allowed; }
      .tn-settings :focus-visible,.tn-segment input:focus-visible + span { outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary)); outline-offset:2px; }
      .tn-settings input[type=checkbox] { appearance:none; flex:none; cursor:pointer; padding:0; width:16px; height:16px; border-radius:var(--dsw-radius-xs); border:.5px solid var(--dsw-alias-border-l4); background:var(--dsw-alias-bg-layer-1); }
      .tn-settings input[type=checkbox]:checked { border-color:var(--dsw-alias-button-primary-fill); background:var(--dsw-alias-button-primary-fill); }
      .tn-event input:checked::after { content:''; display:block; width:5px; height:9px; transform:translate(4.5px,1px) rotate(45deg); border:solid var(--dsw-alias-label-primary-foreground); border-width:0 1.6px 1.6px 0; }
      .tn-settings input[role=switch] { width:36px; height:20px; padding:2px; border:0; background:var(--dsw-alias-border-l3); border-radius:999px; corner-shape:round; }
      .tn-settings input[role=switch][aria-checked=true] { background:var(--dsw-alias-brand-primary); }
      .tn-settings input[role=switch]::after { content:''; display:block; width:16px; height:16px; border-radius:50%; corner-shape:round; background:var(--dsw-alias-switch-thumb); transition:transform 120ms ease; }
      .tn-settings input[role=switch][aria-checked=true]::after { transform:translateX(16px); background:var(--dsw-alias-label-primary-foreground); }
      .tn-settings input:disabled { cursor:not-allowed; }
      .tn-events { display:flex; flex-wrap:wrap; gap:4px 20px; padding:10px 0; }
      .tn-event { display:flex; gap:8px; align-items:center; min-height:32px; cursor:pointer; }
      .tn-segments { display:inline-grid; grid-auto-flow:column; grid-auto-columns:1fr; padding:4px; gap:2px; background:var(--dsw-alias-interactive-bg-hover); border-radius:var(--dsw-radius-md); }
      .tn-segment { display:flex; position:relative; min-width:0; }
      .tn-segment input { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:pointer; }
      .tn-segment span { display:flex; align-items:center; justify-content:center; width:100%; min-height:28px; border-radius:var(--dsw-radius-sm); padding:0 16px; text-align:center; font-size:13px; font-weight:500; color:var(--dsw-alias-label-secondary); }
      .tn-segment input:checked + span { background:var(--dsw-alias-bg-layer-1); box-shadow:var(--dsw-elevation-soft); color:var(--dsw-alias-label-primary); }
      .tn-segment input:disabled + span { opacity:.45; }
      .tn-segment:hover input:enabled + span { color:var(--dsw-alias-label-primary); }
      .tn-settings summary { display:flex; align-items:center; justify-content:space-between; gap:12px; cursor:pointer; font-weight:500; padding:16px 0; list-style:none; }
      .tn-settings summary::-webkit-details-marker { display:none; }
      .tn-settings summary::after { content:''; width:7px; height:7px; flex:none; margin:0 5px 3px; border:solid var(--dsw-alias-label-secondary); border-width:0 1.5px 1.5px 0; transform:rotate(45deg); }
      .tn-settings details[open] > summary::after { transform:rotate(225deg); margin:3px 5px 0; }
      .tn-subsection-body,.tn-advanced-body { min-width:0; }
      .tn-subsection-body { padding-bottom:14px; }
      .tn-actions { padding:6px 0 12px; }
      .tn-status { position:sticky; bottom:0; z-index:1; background:var(--dsw-alias-bg-layer-2); padding:10px 0; margin:-16px 0; }
      .tn-status:empty { display:none; }
      .tn-status > span { flex:1 1 200px; }
      .tn-settings .tn-error,.tn-settings .tn-warning { color:var(--dsw-alias-label-primary); border-inline-start:3px solid var(--dsw-alias-state-error-primary); padding-inline-start:8px; }
      .tn-settings .tn-warning { border-color:var(--dsw-alias-state-warn-primary); }
      .tn-icon { flex:none; vertical-align:middle; margin-right:5px; color:var(--dsw-alias-state-success-primary); }
      .tn-icon[data-tone=error] { color:var(--dsw-alias-state-error-primary); }
      .tn-icon[data-tone=warn] { color:var(--dsw-alias-state-warn-primary); }
      .tn-preview { max-width:100%; padding:20px; border:1px solid var(--dsw-alias-border-l2); border-radius:16px; background:var(--dsw-specific-input-major); box-shadow:var(--dsw-elevation-panel); line-height:22px; }
      .tn-preview p { color:var(--dsw-alias-label-secondary); margin-top:4px; }
      .tn-history { max-height:440px; overflow:auto; list-style:none; margin:0; padding:0 4px; }
      .tn-record { padding:12px 0; }
      .tn-record-head { margin-bottom:4px; }
      .tn-record-head time { margin-left:auto; }
      .tn-badge { padding:2px 8px; background:var(--dsw-alias-interactive-bg-hover); border-radius:var(--dsw-radius-sm); }
      .tn-confirm { border-left:3px solid var(--dsw-alias-state-warn-primary); padding-left:12px; }
      @media (max-width:480px) {
        .tn-segments { width:100%; }
        .tn-segment span { padding:2px 4px; }
        .tn-row { column-gap:12px; }
        .tn-row > :is(select,input[type=search]) { width:100%; }
      }
      @media (prefers-reduced-motion:reduce) { .tn-settings input[role=switch]::after { transition:none; } }
      @media (forced-colors:active) {
        .tn-settings input[type=checkbox] { appearance:auto; }
        .tn-settings input[type=checkbox]::after { display:none; }
        .tn-segment input:checked + span { border:1px solid Highlight; }
      }
    `;
    const clone = value => JSON.parse(JSON.stringify(value));
    const at = (value, path) => path.reduce((node, key) => node?.[key], value);
    function changed(value, path, next) {
      const copy = clone(value);
      let node = copy;
      for (const key of path.slice(0, -1)) node = node[key] ??= {};
      node[path.at(-1)] = next;
      return copy;
    }
    function leaves(value, prefix = []) {
      return Object.entries(value).flatMap(([key, entry]) => key === 'label' ? [] :
        entry && typeof entry === 'object' && !Array.isArray(entry)
          ? leaves(entry, [...prefix, key]) : [{ op: 'set', path: [...prefix, key], value: entry }]);
    }
    /** One cancellable debounce; lifecycle/error policy stays with the editor. */
    function scheduleAutosave(save, clock = globalThis) {
      const handle = clock.setTimeout(save, 450);
      return () => clock.clearTimeout(handle);
    }
    function Bell({ size = 18 }) {
      return h('svg', { width:size, height:size, viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', strokeWidth:1.7, strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':true },
        h('path', { d:'M5 17h14l-1.5-2.5V10a5.5 5.5 0 0 0-11 0v4.5L5 17ZM10 20h4M12 3V2' }));
    }
    function startNavigationRelay(ctx) {
      // Desktop capability detection; the existing carrier separately authenticates the owner.
      if (typeof location === 'undefined' || location.protocol !== 'dsh-app:' || location.hostname !== 'app' ||
          window !== window.top || globalThis.dshDesktop?.protocolVersion !== 1 || typeof globalThis.dshDesktop?.deviceInfo !== 'function') return () => {};
      const lifecycle = new AbortController();
      const clientId = globalThis.crypto.randomUUID();
      let pending = false, activeOffer = null;
      const results = new Map();
      const focused = () => document.visibilityState === 'visible' && document.hasFocus();
      const identity = request => ({ protocol:3, clientId, attemptId:request.attemptId, lease:request.lease });
      async function post(action, value, retiring = false) {
        const timeout = new AbortController();
        const handle = setTimeout(() => timeout.abort(), 3000);
        try {
          const response = await fetch('/api/task-notifier/navigation/' + action, { method:'POST', credentials:'same-origin', cache:'no-store',
            headers:{'content-type':'application/json'}, body:JSON.stringify(value), keepalive:retiring,
            signal:retiring ? timeout.signal : AbortSignal.any([lifecycle.signal, timeout.signal]) });
          const result = await response.json();
          if (!response.ok || result.ok !== true) throw new Error('navigation relay unavailable');
          return result.value;
        } finally { clearTimeout(handle); }
      }
      function releaseOffer(retiring = false) {
        const offer = activeOffer; activeOffer = null;
        // Once claiming starts, release is unsafe: the server may have committed.
        if (offer && !offer.claiming) void post('release', identity(offer), retiring).catch(() => {});
      }
      async function tick() {
        if (pending || lifecycle.signal.aborted) return;
        pending = true;
        try {
          // Retry only result delivery; never repeat openSession or a claim.
          for (const [attemptId, item] of results) {
            if (Date.now() >= item.expiresAt) { results.delete(attemptId); continue; }
            try { await post('result', item.value); results.delete(attemptId); } catch { /* Next heartbeat retries the same ACK. */ }
          }
          const request = await post('poll', {protocol:3, clientId, focused:focused()});
          if (!request || request.protocol !== 3 || !request.attemptId || !request.lease) return;
          activeOffer = request;
          if (lifecycle.signal.aborted || !focused() || Date.now() >= request.offerExpiresAt || Date.now() >= request.expiresAt) { releaseOffer(); return; }
          request.claiming = true;
          // If this response is lost, no navigation runs here and the broker will
          // report an unknown submission rather than offer it to another client.
          const claim = await post('claim', identity(request));
          activeOffer = null;
          if (!claim?.proceed) return;
          let submitted = false;
          if (!lifecycle.signal.aborted && focused() && Date.now() < request.expiresAt) {
            try { ctx.uiWorkspace.openSession(request.sessionId); submitted = true; }
            catch { /* A throw may follow a partial action; do not replay. */ }
          }
          const value = {...identity(request), outcome:submitted ? 'navigation-submitted' : 'submission-unknown'};
          results.set(request.attemptId, {value, expiresAt:request.expiresAt});
          await post('result', value);
          results.delete(request.attemptId);
        } catch { /* The card receives failure/unknown through its correlated attempt. */ }
        finally { activeOffer = null; pending = false; }
      }
      const timer = setInterval(() => { void tick(); }, 1500);
      const onFocus = () => { void tick(); };
      const onBlur = () => { releaseOffer(); void post('poll', {protocol:3, clientId, focused:false}).catch(() => {}); };
      const onVisibility = () => { if (focused()) onFocus(); else onBlur(); };
      window.addEventListener('focus', onFocus); window.addEventListener('blur', onBlur);
      document.addEventListener('visibilitychange', onVisibility);
      void tick();
      return () => {
        releaseOffer(true); lifecycle.abort(); clearInterval(timer);
        window.removeEventListener('focus', onFocus); window.removeEventListener('blur', onBlur);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    }
    function eventIcon(kind) {
      const tone = kind === 'task.confirmationRequired' ? 'warn' : kind.endsWith('failed') ? 'error' : 'success';
      return h('svg', { className:'tn-icon', 'data-tone':tone, width:16, height:16, viewBox:'0 0 16 16',
        'aria-hidden':true, fill:'none', stroke:'currentColor', strokeWidth:1.4, strokeLinecap:'round', strokeLinejoin:'round' },
        tone === 'warn' ? h('path', { d:'M8 1.6 15 14H1Z' }) : h('circle',{ cx:8, cy:8, r:6.5 }),
        h('path', { d:tone === 'success' ? 'm5 8 2 2 4-4' : tone === 'warn' ? 'M8 6v3m0 2.3v.1' : 'M6 6l4 4m0-4-4 4' }));
    }
    function compareDraft(config, ops) {
      const conflicts = [], remaining = [];
      for (const op of ops) {
        const current = at(config, op.path);
        const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
        if (equal(current, op.value)) continue;
        if (!equal(current, op.base)) conflicts.push(op.path.join('.'));
        remaining.push({ ...op, base: current });
      }
      return { conflicts, remaining };
    }
    const CONFIG_LABELS = {
      reloadConfig: ['Refresh configuration', '刷新配置'],
      rebaseDraft: ['Rebase unchanged fields', '将未冲突的修改移到新版本'],
      reviewConflict: ['Configuration changed. Your draft is retained. Refresh to review the latest values.', '配置已更改。草稿已保留，请刷新以查看最新值。'],
      'commit-unknown': ['Save outcome is unknown. Refresh before retrying.', '无法确认是否已保存，请先刷新再重试。'],
      'upgrade-required': ['Reload the settings page to use the current save API.', '请重新加载设置页以使用新版保存接口。'],
      retryable: ['Configuration is temporarily unavailable. Retry when ready.', '配置暂时无法写入，请稍后手动重试。'],
      'stale-entry': ['The settings service reloaded. Refresh before retrying.', '设置服务已重新加载，请先刷新再重试。'],
      matchedDraft: ['The latest configuration already matches your edits.', '最新配置已包含你的修改。'],
      latestValue: ['Latest value', '最新值'],
      conflictingFields: ['Conflicting fields', '冲突字段'],
    };
    function SettingsPage({ openSession, close, t, configT }) {
      const [snapshot, setSnapshot] = React.useState({ status:'loading', value:undefined, revision:null, writable:false });
      const [draft, setDraft] = React.useState(undefined);
      const [revision, setRevision] = React.useState(null);
      const [ops, setOps] = React.useState([]);
      const [listText, setListText] = React.useState({});
      const [notice, setNotice] = React.useState('');
      const [error, setError] = React.useState('');
      const [working, setWorking] = React.useState('');
      const [history, setHistory] = React.useState([]);
      const [status, setStatus] = React.useState(null);
      const [query, setQuery] = React.useState('');
      const [stateFilter, setStateFilter] = React.useState('all');
      const [testKind, setTestKind] = React.useState('chat.completed');
      const [confirmClear, setConfirmClear] = React.useState(false);
      const [autoPaused, setAutoPaused] = React.useState(false);
      const [saveProblem, setSaveProblem] = React.useState('');
      const [conflictFields, setConflictFields] = React.useState([]);
      const [reviewValues, setReviewValues] = React.useState(null);
      const [requiresReview, setRequiresReview] = React.useState(false);
      const pending = React.useRef(false);
      const lifecycle = React.useRef(null);
      const refreshSequence = React.useRef(0);
      const dirty = ops.length > 0;
      const id = React.useId();
      const section = React.useRef(null);
      const clearButton = React.useRef(null);
      const cancelButton = React.useRef(null);
      const restoreFocus = React.useRef(null);
      React.useLayoutEffect(() => {
        if (working || !restoreFocus.current) return;
        const target = restoreFocus.current;
        restoreFocus.current = null;
        if (document.activeElement === document.body) {
          (target.isConnected ? target : section.current).focus({ preventScroll:true });
        }
      }, [working]);
      React.useLayoutEffect(() => {
        if (confirmClear) cancelButton.current?.focus();
      }, [confirmClear]);
      function cancelClear() {
        setConfirmClear(false);
        clearButton.current?.focus();
      }
      React.useEffect(() => {
        if (!dirty && snapshot.value) { setDraft(clone(snapshot.value)); setRevision(snapshot.revision); setListText({}); }
      }, [snapshot.value, snapshot.revision, dirty]);
      React.useEffect(() => {
        const controller = new AbortController();
        lifecycle.current = controller;
        // Initial reads have their own lifetime; StrictMode's aborted first effect
        // must not hold the user-action gate or block the replacement effect.
        void loadSnapshot(controller.signal).then(value => {
          if (!controller.signal.aborted) adoptSnapshot(value);
        }, reason => {
          if (!controller.signal.aborted) {
            setSnapshot({ status:'unavailable', value:undefined, revision:null, writable:false });
            setError(messageFor(reason));
          }
        });
        void refresh(controller.signal).catch(reason => {
          if (!controller.signal.aborted) setError(messageFor(reason));
        });
        return () => { controller.abort(); };
      }, []);
      const label = key => Object.hasOwn(CONFIG_LABELS, key) ? configT(key) : t(key);
      React.useEffect(() => {
        if (!dirty || autoPaused || requiresReview || working || snapshot.status !== 'ready' || !snapshot.writable) return;
        return scheduleAutosave(() => { void run('save', save); });
      }, [dirty, autoPaused, requiresReview, working, draft, ops, revision, snapshot.status, snapshot.writable, snapshot.revision]);
      function messageFor(error) {
        const key = error?.code;
        if (key === 'unavailable') return label('serviceUnavailable');
        return key && (Object.hasOwn(DICTIONARIES.en, key) || Object.hasOwn(CONFIG_LABELS, key)) ? label(key) : label('networkError');
      }
      async function api(action, body, signal) {
        let response;
        try {
          const endpoint = action === 'config' && body !== undefined ? 'config-save' : action;
          response = await fetch(`/api/task-notifier/${endpoint}`, {
            method: body === undefined ? 'GET' : 'POST', credentials:'same-origin', cache:'no-store', signal,
            ...(body === undefined ? {} : { headers:{ 'content-type':'application/json' }, body:JSON.stringify(body) }),
          });
        } catch { throw { code: signal?.aborted ? 'cancelled' : 'networkError' }; }
        if (response.status === 401) throw { code:'unauthorized' };
        if (response.status === 403) throw { code:'forbidden' };
        if (response.status === 404) throw { code:'unavailable' };
        let result;
        try { result = await response.json(); } catch { throw { code:'invalid-result' }; }
        if (result?.error?.code) throw result.error;
        if (response.status === 503) throw { code:'unavailable' };
        if (!response.ok || result?.ok !== true) throw { code:'operation-failed' };
        return result.value;
      }
      async function refresh(signal) {
        const sequence = ++refreshSequence.current;
        const results = await Promise.allSettled([api('status', undefined, signal), api('history', undefined, signal)]);
        if (signal.aborted || sequence !== refreshSequence.current) return;
        if (results[0].status === 'fulfilled') setStatus(results[0].value);
        if (results[1].status === 'fulfilled') setHistory(results[1].value.items || []);
        const failure = results.find(result => result.status === 'rejected');
        if (failure) throw failure.reason;
      }
      async function run(name, operation) {
        if (pending.current) return;
        if (section.current?.contains(document.activeElement)) restoreFocus.current = document.activeElement;
        pending.current = true; setWorking(name); setError(''); setNotice('');
        const signal = lifecycle.current?.signal;
        try { await operation(signal); }
        catch (reason) {
          if (!signal?.aborted) {
            if (name === 'save') { setAutoPaused(true); setSaveProblem('networkError'); }
            else setError(messageFor(reason));
          }
        }
        finally { pending.current = false; if (!signal?.aborted) setWorking(''); }
      }
      function applyOps(nextOps) {
        // Editing after a transient refusal can rearm autosave. A stale or possibly committed write requires a fresh read.
        if (!requiresReview) { setAutoPaused(false); setSaveProblem(''); }
        setDraft(previous => nextOps.reduce((value, op) => changed(value, op.path, op.value), previous));
        setOps(previous => {
          const keyed = new Map(previous.map(op => [op.path.join('.'), op]));
          for (const op of nextOps) {
            const name = op.path.join('.');
            const base = keyed.get(name)?.base ?? at(snapshot.value, op.path);
            if (JSON.stringify(op.value) === JSON.stringify(base)) keyed.delete(name);
            else keyed.set(name, { path:op.path, value:op.value, base });
          }
          return [...keyed.values()];
        });
        setNotice(''); setError('');
      }
      function set(path, value) { applyOps([{ path:path.split('.'), value }]); }
      async function loadSnapshot(signal) {
        const value = await api('config', undefined, signal);
        return snapshotFrom(value);
      }
      function snapshotFrom(value) {
        if (!value?.config || typeof value.config !== 'object' || Array.isArray(value.config)) throw { code:'invalid-result' };
        const token = typeof value.revision === 'string' && /^v1\.[a-f0-9]{64}$/.test(value.revision) ? value.revision : null;
        return { status:'ready', value:value.config, revision:token, writable:value.writable === true && token !== null };
      }
      function adoptSnapshot(latest) {
        setSnapshot(latest); setDraft(clone(latest.value)); setRevision(latest.revision);
        setOps([]); setListText({}); setAutoPaused(false); setSaveProblem('');
        setRequiresReview(false); setConflictFields([]); setReviewValues(null);
      }
      async function recoverConfig(mode, signal) {
        const latest = await loadSnapshot(signal);
        if (signal?.aborted) return;
        if (mode === 'discard' || !ops.length) { adoptSnapshot(latest); return; }
        const review = compareDraft(latest.value, ops);
        if (!review.remaining.length) {
          adoptSnapshot(latest);
          setNotice(label('matchedDraft'));
          return;
        }
        // A refresh preserves draft values and their original base. An explicit rebase is available for non-overlapping changes.
        if (mode !== 'rebase' || review.conflicts.length) {
          setRequiresReview(true); setConflictFields(review.conflicts); setReviewValues(latest.value);
          pauseSave('reviewConflict');
          return;
        }
        setSnapshot(latest); setRevision(latest.revision); setOps(review.remaining);
        setDraft(review.remaining.reduce((current, op) => changed(current, op.path, op.value), clone(latest.value)));
        setListText({}); setRequiresReview(false); setConflictFields([]);
        pauseSave('');
      }
      function pauseSave(reason) { setAutoPaused(true); setSaveProblem(reason); }
      function validateDraft(value) {
        if (!value || typeof value !== 'object') return 'invalid-input';
        const numbers = [
          ['appearance.width', 280, 560], ['appearance.opacity', .8, 1],
          ['behavior.stackLimit', 1, 5], ['behavior.dedupeMs', 0, 60000], ['behavior.idleMinutes', 1, 240],
          ['advanced.historyLimit', 20, 2000],
          ['behavior.durationMs.success', 0, 120000], ['behavior.durationMs.failure', 0, 120000], ['behavior.durationMs.confirm', 0, 120000],
        ];
        for (const [path, min, max] of numbers) {
          const v = at(value, path.split('.'));
          if (v === '' || v === undefined || !Number.isFinite(Number(v)) || Number(v) < min || Number(v) > max) return 'invalidNumber';
          if (path !== 'appearance.opacity' && Number(v) % 1) return 'invalidNumber';
          if (path.includes('durationMs') && Number(v) !== 0 && Number(v) < 3000) return 'invalidNumber';
        }
        return null;
      }
      async function save(signal) {
        if (!revision || snapshot.status !== 'ready') { pauseSave('unavailable'); return; }
        if (!snapshot.writable) { pauseSave('readonly'); return; }
        if (requiresReview || snapshot.revision !== revision) { pauseSave('reviewConflict'); return; }
        const invalid = validateDraft(draft);
        if (invalid) { pauseSave(invalid); return; }
        try {
          const value = await api('config', { revision, ops }, signal);
          if (signal?.aborted) return;
          adoptSnapshot(snapshotFrom(value));
          setNotice(label('saved'));
        } catch (reason) {
          if (signal?.aborted) return;
          const code = reason?.code;
          setConflictFields(Array.isArray(reason?.fields) ? reason.fields : []);
          if (code === 'conflict' || code === 'stale-entry') {
            setRequiresReview(true);
            pauseSave(code === 'conflict' ? 'reviewConflict' : code);
          } else if (['commit-unknown', 'cancelled', 'networkError', 'unavailable', 'invalid-result', 'operation-failed'].includes(code)) {
            setRequiresReview(true);
            pauseSave('commit-unknown');
          } else {
            const feedback = ['retryable', 'upgrade-required', 'readonly'].includes(code) ? code : 'rejected';
            pauseSave(feedback);
          }
        }
      }
      function receipt(value, soundOnly = false) {
        return soundOnly ? label(value.played === true ? 'testPlayed' : 'testNoPlayback') :
          label(value.shown === true ? 'testShown' : value.deliveryState === 'failed' ? 'operation-failed' : value.deliveryState === 'suppressed' ? 'testSuppressed' : value.deliveryState === 'disposed' ? 'testCancelled' : value.deliveryState === 'queued' ? 'testQueued' : 'testUnknown');
      }
      async function test(soundOnly, signal, kind = testKind) {
        const value = await api('test', { kind, soundOnly }, signal);
        if (signal.aborted) return;
        setNotice(receipt(value, soundOnly));
        await refresh(signal);
      }
      const inputsDisabled = snapshot.status !== 'ready' || !snapshot.writable;
      const busyDisabled = !!working;
      const disabled = inputsDisabled || ['save','reloadConfig','rebaseDraft','discard'].includes(working);
      function eventOption(key) {
        return h('label', { key, className:'tn-event' }, h('input', {
          type:'checkbox', checked:draft.events?.[key] === true, disabled,
          'aria-describedby':key.startsWith('task') ? id + '-tasks' : undefined,
          onChange:event => set('events.' + key, event.target.checked),
        }), label(key));
      }
      function checkbox(path, text) {
        return h('label', { className:'tn-row', key:path }, h('span', null, label(text)), h('input', {
          type:'checkbox', role:'switch', checked:at(draft, path.split('.')) === true,
          'aria-checked':at(draft, path.split('.')) === true, disabled,
          onChange:event => set(path, event.target.checked),
        }));
      }
      function number(path, text, min, max, step = 1) {
        return h('label', { className:'tn-row', key:path }, h('span', null, label(text),
          !path.includes('durationMs') && h('small', { id:id+path }, ' · ' + min + '–' + max)), h('input', {
          type:'number', min, max, step, required:true, disabled, 'aria-label':label(text),
          'aria-describedby':path.includes('durationMs') ? id+'-duration' : id+path, value:at(draft, path.split('.')) ?? '',
          onChange:event => set(path, event.target.value === '' ? '' : Number(event.target.value)),
        }));
      }
      function select(path, text, values) {
        if (path === 'trigger.mode') {
          return h('div', { key:path, className:'tn-row' }, h('span', { id:id+'-trigger' }, label(text)),
            h('div', { className:'tn-segments', role:'radiogroup', 'aria-labelledby':id+'-trigger' },
              values.map(value => h('label', { key:value, className:'tn-segment' },
                h('input', { type:'radio', name:id+'-mode', value, checked:draft.trigger?.mode === value,
                  disabled:value === 'tray-only' || disabled, onChange:() => set(path, value) }),
                h('span', null, label(value))))));
        }
        return h('label', { className:'tn-row', key:path }, h('span', null, label(text)), h('select', {
          disabled:disabled || (path === 'appearance.theme' && draft.appearance.followTheme), value:at(draft, path.split('.')), onChange:event => set(path, event.target.value),
        }, values.map(value => h('option', { value, key:value, disabled:value === 'tray-only' }, label(value)))));
      }
      function group(title, children) {
        if (['notifications','events','sound'].includes(title)) {
          return h('section', { key:title, className:'tn-group', 'aria-labelledby':id+title },
            h('h3', { id:id+title }, label(title)), h('div', { className:'tn-card' }, children));
        }
        return h('details', { key:title, className:['history','test'].includes(title) ? 'tn-card' : 'tn-subsection' },
          h('summary', null, label(title)), h('div', { className:'tn-subsection-body' }, children));
      }
      function button(text, onClick, blocked = !!working, extra = {}) {
        return h('button', { type:'button', disabled:blocked, onClick, ...extra }, label(text));
      }
      const items = history.filter(item => (stateFilter === 'all' || item.deliveryState === stateFilter) &&
        `${item.title} ${item.object} ${item.detail} ${item.workspace}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).slice().reverse();
      const draftIssue = draft ? validateDraft(draft) : null;
      const editor = draft && snapshot.status === 'ready' ? h(React.Fragment, null,
        group('notifications', [checkbox('enabled','enabled'),
          select('trigger.mode','trigger',draft.trigger?.mode === 'tray-only' ? ['always','background','tray-only'] : ['always','background']),
          draft.trigger?.mode === 'tray-only' && h('p', { key:'tray', className:'tn-note' }, label('trayNote'))]),
        group('events', [h('div', { className:'tn-events', key:'choices' },
          ['chatCompleted','chatFailed','taskCompleted','taskFailed','confirmationRequired'].map(eventOption)),
          h('p', { key:'tasks', className:'tn-note', id:id+'-tasks' }, label('taskNote'))]),
        group('sound', [checkbox('sound.enabled','soundEnabled'), select('sound.scheme','scheme',['wood','semantic','system','none']),
          h('div',{className:'tn-actions',key:'earcons'},[['previewSuccess','chat.completed'],['previewError','chat.failed'],['previewWarn','task.confirmationRequired']].map(([text,kind])=>button(text,()=>run('sound',signal=>test(true,signal,kind)),!!working || dirty || !draft.sound?.enabled || draft.sound.scheme==='none',{key:kind}))),
          h('p', { className:'tn-note', key:'volume' }, label('systemVolumeNote'))]),
        h('details', { className:'tn-card tn-advanced' },
          h('summary', null, label('moreSettings')),
          h('div', { className:'tn-advanced-body' },
            h('p', { className:'tn-note' }, label('presetNote')),
            h('div', { className:'tn-actions', 'aria-label':label('preset') }, h('strong', null, label('preset')),
              ['quiet','standard','talkative'].map(name => button(name, () => { applyOps(leaves(PRESETS[name])); setListText({}); }, disabled, { key:name }))),
            group('soundRules', [checkbox('sound.onlyOnFailure','onlyOnFailure'), checkbox('sound.quietWhenFocused','quietWhenFocused'), checkbox('sound.quietWhenDoNotDisturb','quietWhenDoNotDisturb'), h('p',{className:'tn-note',key:'dnd'},label('dndNote'))]),
            group('appearance', [number('appearance.width','width',280,560), select('appearance.position','position',['bottom-right','bottom-left','top-right','top-left']),
              checkbox('appearance.followTheme','followTheme'), select('appearance.theme','theme',['auto','dark','light']),
              number('appearance.opacity','opacity',.8,1,.01), checkbox('appearance.borderless','borderless')]),
            group('behavior', [number('behavior.durationMs.success','successDuration',0,120000), number('behavior.durationMs.failure','failureDuration',0,120000), number('behavior.durationMs.confirm','confirmDuration',0,120000),
              h('p', { className:'tn-note', key:'duration', id:id+'-duration' }, label('durationHint')), number('behavior.stackLimit','stackLimit',1,5),
              checkbox('behavior.pauseOnHover','pauseOnHover'), checkbox('behavior.clickToOpen','clickToOpen'), checkbox('behavior.showSuggestion','showSuggestion'),
              number('behavior.dedupeMs','dedupeMs',0,60000), number('behavior.idleMinutes','idleMinutes',1,240)]),
            group('filters', ['mutedSessionIds','mutedWorkspaces','ignoreKeywords'].map(key => h('label', { key, style:{ display:'block', marginBottom:12 } }, label(key),
              h('textarea', { disabled, value:listText[key] ?? (draft.filters?.[key] || []).join('\n'),
                onChange:event => { const text = event.target.value; setListText(value => ({ ...value, [key]:text })); set(`filters.${key}`, [...new Set(text.split('\n').map(line => line.trim()).filter(Boolean))]); },
                placeholder:label('linesHint'), maxLength:8192 })))),
            group('advanced', [number('advanced.historyLimit','historyLimit',20,2000), checkbox('advanced.residentHost','residentHost'), select('advanced.logLevel','logLevel',['off','info','debug'])]),
            group('preview', [h('p', { className:'tn-note', key:'note' }, label('previewNote')), h('div', { key:'sample', className:'tn-preview', style:{ width:Math.max(280, Math.min(560, Number(draft.appearance?.width) || 380)), opacity:Math.max(.8, Math.min(1, Number(draft.appearance?.opacity) || .97)), borderStyle:draft.appearance?.borderless ? 'none' : 'solid' } },
              h('strong', null, eventIcon('chat.failed'), label('previewTitle')), h('p', null, label('previewBody')), draft.behavior?.showSuggestion && h('small', null, label('previewSuggestion')))]),
          )),
        group('test', [h('p', { className:'tn-note', key:'test-note' }, label('testNote')),
          h('p', { className:'tn-note', key:'status' }, `${label('hostStatus')}: ${label(status?.hostReady === true ? 'hostReady' : status?.hostReady === false ? 'hostNotReady' : 'unknown')}`),
          status?.diagnostics && h('p', { className:'tn-note', key:'diagnostics' }, [label('diagTitle'),
            status.diagnostics.lifecycle && ` ${label('diagLifecycle')}: ${status.diagnostics.lifecycle}`,
            status.diagnostics.helper?.status && ` ${label('diagHelper')}: ${status.diagnostics.helper.status}`,
            status.diagnostics.unknownActions > 0 && ` ${label('diagUnknownActions')}: ${status.diagnostics.unknownActions}`,
            status.diagnostics.logFault && ` ${label('diagLogFault')}: ${status.diagnostics.logFault}`,].filter(Boolean).join(' · ')),
          h('label', { className:'tn-row', key:'kind' }, h('span', null, label('testKind')), h('select', { value:testKind, disabled:!!working, onChange:event => setTestKind(event.target.value) },
            [['chat.completed','chatCompleted'],['chat.failed','chatFailed'],['task.confirmationRequired','confirmationRequired']].map(([value,key]) => h('option', { value, key:value }, label(key))))),
          h('div', { className:'tn-actions', key:'buttons' }, button('testNotification', () => run('test', signal => test(false, signal))))]),
        h('div', { className:'tn-actions' },
          autoPaused && dirty && !requiresReview && button('retrySave', () => run('save', save), disabled, { className:'tn-primary' }),
          dirty && button('discard', () => run('discard', signal => recoverConfig('discard', signal))),
          dirty && requiresReview && button('rebaseDraft', () => run('rebaseDraft', signal => recoverConfig('rebase', signal))),
          h('span', { className:(saveProblem || draftIssue) ? 'tn-warning' : 'tn-note', role:'status', 'aria-live':'polite' },
            label(working === 'save' ? 'saving' : saveProblem || draftIssue || (dirty ? autoPaused ? 'unsaved' : 'autosavePending' : 'autosaveEnabled'))),
          conflictFields.length > 0 && h('ul', { className:'tn-warning', 'aria-label':label('conflictingFields') },
            conflictFields.map(field => h('li', { key:field }, field,
              reviewValues && ` · ${label('latestValue')} ${JSON.stringify(at(reviewValues, field.split('.')))}`)))),
      ) : h('p', { role:'status' }, label(snapshot.status === 'loading' ? 'loading' : 'unavailable'));
      return h('section', { className:'tn-settings', ref:section, tabIndex:-1, 'aria-labelledby':id+'-title', 'aria-busy':!!working,
        onKeyDown:event => {
          if (confirmClear && event.key === 'Escape' && !working) {
            event.preventDefault(); event.stopPropagation(); cancelClear();
          }
        } },
        h('style', null, css),
        h('div', { className:'tn-heading' }, h('h2', { id:id+'-title' }, label('title')),
          h('div', { className:'tn-actions' },
            snapshot.status === 'ready' && h('span', { className:'tn-note' }, label(snapshot.writable ? 'autosaveEnabled' : 'readonly')),
            button('reloadConfig', () => run('reloadConfig', signal => recoverConfig('refresh', signal)), !!working || snapshot.status === 'loading'))),
        h('p', { className:'tn-note' }, label('intro')),
        editor,
        group('history', [h('div', { className:'tn-actions', key:'actions' }, button('refresh', () => run('refresh', refresh)), button('clear', () => setConfirmClear(true), !!working, { ref:clearButton })),
          confirmClear && h('div', { className:'tn-confirm', key:'confirm', role:'group', 'aria-label':label('clearQuestion') }, h('p', null, label('clearQuestion')),
            h('div', { className:'tn-actions' }, button('confirmClear', () => run('clear', async signal => {
              await api('clear', { confirm:true }, signal); if (signal.aborted) return; ++refreshSequence.current; setHistory([]); restoreFocus.current = clearButton.current; setConfirmClear(false); setNotice(label('cleared'));
            })), button('cancel', cancelClear, !!working, { ref:cancelButton }))),
          h('label', { className:'tn-row', key:'query' }, h('span', null, label('search')), h('input', { type:'search', value:query, maxLength:200, onChange:event => setQuery(event.target.value) })),
          h('label', { className:'tn-row', key:'state' }, h('span', null, label('state')), h('select', { value:stateFilter, onChange:event => setStateFilter(event.target.value) }, ['all','created','queued','shown','suppressed','failed','disposed'].map(value => h('option', { value, key:value }, label(value))))),
          h('p', { className:'tn-note', key:'replay-note' }, label('replayNote')),
          items.length === 0 ? h('p', { key:'empty' }, label('empty')) : h('ul', { className:'tn-history', key:'items' }, items.map(item => h('li', { key:item.id, className:'tn-record' },
            h('div', { className:'tn-record-head' }, h('strong', null, eventIcon(item.kind), item.title || item.object), h('span', { className:'tn-badge' }, label(item.deliveryState)), h('time', null, Number.isFinite(item.ts) ? new Date(item.ts).toLocaleString() : '')),
            item.object && h('div', null, item.object), item.detail && h('p', { className:'tn-note' }, item.detail), item.failureReason && h('p', { className:'tn-error' }, item.failureReason),
            item.suppressed && h('p', { className:'tn-note' }, item.suppressed),
             item.clickStage && h('p', { className:'tn-note' }, label(item.clickStage === 'app-woken' ? 'appWoken' : 'navigationSubmitted')),
            h('div', { className:'tn-actions' }, button('openSession', () => {
              if (!item.sessionId) { setError(label('noSession')); return; }
              Promise.resolve().then(() => openSession(item.sessionId)).then(() => close(), () => setError(label('navigationFailed')));
            }, !!working || !item.sessionId), button('replay', () => run('replay', async signal => {
              const value = await api('replay', { id:item.id }, signal); if (signal.aborted) return; setNotice(receipt(value)); await refresh(signal);
            }))))))]),
        h('div', { className:'tn-status', role:'status', 'aria-live':'polite' },
          (working || notice) && h('span', null, working ? label(working === 'save' ? 'saving' : 'testing') : notice),
          error && h('p', { className:'tn-error', role:'alert' }, error)),
      );
    }
    return {
      inject:['slots','locale','uiWorkspace'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARIES));
        const configNS = `${NS}-config`;
        const configCopy = Object.entries(CONFIG_LABELS);
        ctx.effect(() => ctx.locale.register(configNS, {
          en: Object.fromEntries(configCopy.map(([key, [text]]) => [key, text])),
          zh: Object.fromEntries(configCopy.map(([key, [, text]]) => [key, text])),
        }));
        ctx.effect(() => startNavigationRelay(ctx), 'task-notifier native navigation');
        const t = ctx.locale.bind(NS);
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name:'settings.section', id:NS, order:65, label:() => t('title'), locale:NS,
          inject:() => ({ openSession:id => ctx.uiWorkspace.openSession(id), configT:ctx.locale.bind(configNS) }),
        }, SettingsPage));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name:'settings.section.icon', id:NS }, Bell));
      },
    };
  },
});
