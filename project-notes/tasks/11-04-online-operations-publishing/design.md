# 实现合同与边界

## 架构
Go/PocketBase 为角色、状态、草稿与资产唯一写入边界；SvelteKit 使用当前用户会话薄代理。原始 trails 继续承担公开地图/搜索/联邦兼容；新 drafts/assets/submissions 的原生规则全锁，文件受保护。不要全局禁用可信 app.Save。公开文章读取审批快照；冻结正文、媒体元数据、文件引用、GPX 与指标。

共享接口的精确形状见 [contracts.md](contracts.md)。Web 与未来客户端可共享 HTTP 服务，本期不实现包同步或 MCP。

## 旧入口收口与兼容
普通/运营用户不得通过旧 trails/waypoints/summit_logs/comments/trail_like/share 请求直接创作、改公开或绕开审核；超级用户保留受控运维。Go 原生请求 hooks 为最终门禁；自定义合并/插件定时导入也必须封口，不误伤联邦远程缓存/回填/公开读取。Web 对旧编辑/上传入口授权后导向新工作台。旧 public 保持；原记录可由其所属运营导入草稿，以原 trail URL 发布新版本。

## 内容与安全
文字块复用 Tiptap，标题单独字段，媒体/点位为有序结构化块，资产只存稳定 ID。后台统一清洗文字、验证类型/归属/引用，SVG 安全子集或拒绝主动内容；禁止脚本/外部资源/内联 SVG 执行。新资产下载由专用服务检查 owner、提交引用或当前公开版本引用，不能复用未鉴权文件代理。

## 并发与发布
所有草稿变更携带 revision；409 保留本地未存内容并提示刷新/重载，不静默覆盖。待审核冻结编辑，退回后重提新 submission。通过在事务内创建或更新既有 trail，复用正常 Save 的搜索/联邦钩子；重复决定返回既有结果或明确冲突，不重复建轨迹。发布后草稿可再编辑，旧公开快照继续读取，直到新批准。

## 分工
Backend worker 拥有全部 db 业务/迁移/测试；运营 worker 拥有 operations 路由与创作组件；公开/管理 worker 拥有 chrome、公开阅读与审核页面及 publishing 展示组件。根代理独占共享 TS 模型、HTTP 客户端、server proxy、layout.server/hooks/auth、中英 catalog 合并、集成和隔离浏览器验收。
