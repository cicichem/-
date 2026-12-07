# 知之：收藏关键词库

从收藏中提炼关键词，用主题排行榜、内容总结与分类记录，把收藏变成可以重新找到的知识。

## 功能

- **关键词排行榜**：按包含关键词的收藏条数统计，每篇收藏内同一关键词只计一次。
- **主题总结**：查看关联主题、细分类别、收藏数量与最近七天趋势。
- **我的记录**：按主题、关键词、细分类别或时间筛选，支持排序、详情与刷新保留筛选。
- **本机整理**：排除及恢复记录，不删除知乎原始收藏。
- **账号与同步**：保留知乎 OAuth、收藏夹选择与分页同步的后端实现。

移动端界面以 iPhone 13 的 390 × 844 CSS 像素为基准，无底部导航。

## 在线版本

[打开已部署网站](https://shizhi-mobile-png.wittycord2.chatgpt.site/)

当前 Sites 网站已公开。真实知乎授权尚未重新配置；内置的设计收藏均为原创虚构示例，不代表真实用户数据。

## 界面参考

以下为项目使用的原始设计参考，运行时的数量和内容由当前数据计算。

| 关键词排行榜 | 主题总结 | 我的记录 |
| --- | --- | --- |
| ![排行榜](public/reference-ranking.png) | ![总结](public/reference-summary.png) | ![记录](public/reference-records.png) |

## 本地运行

推荐 Node.js 24。

```bash
npm ci
cp .env.example .env.local
npm run db:local
npm run dev:next
```

按终端提示打开开发地址。生产构建：

```bash
npm run build:next
npm run start:next
```

示例界面可以直接体验。真实知乎同步需要在服务端配置应用凭证、与开放平台完全一致的 HTTPS 回调地址，并由用户完成授权。不得将真实凭证提交到 Git。

## 技术与目录

Next.js App Router、React、TypeScript；独立部署使用 Node.js 与 SQLite，同时保留 Sites / Cloudflare Worker / D1 构建路径。

- `components/mobile-client.tsx`：三屏界面与交互。
- `components/mobile.css`：手机端视觉样式。
- `components/mobile-demo.ts`：原创虚构设计收藏。
- `backend/worker.js`：共享后端逻辑。
- `app/api/`、`app/auth/`：接口和授权路由。
- `public/mobile/`：原始设计素材切片。
- `tests/`：后端、授权和整理规则测试。

独立 SQLite 部署需要持久磁盘和单实例。收藏通过手动同步或页面前台定时检查更新，不监听知乎 App 的实时行为。

## 检查

```bash
npm test
npm run check
npm run build:next
```

发布准备阶段已通过 18 项测试、类型检查和生产构建，完成三屏主要交互验证；真实知乎账号端到端联调仍待完成。

## 部署说明

本仓库不携带已发布站点的项目身份、真实密钥、数据库或构建缓存。若使用 Sites，请先注册自己的站点并配置 `.openai/hosting.json`；独立 Next.js 部署可直接使用上述 `:next` 命令。

## GitHub Pages 无需登录版本

```bash
npm ci
npm run build:pages
```

`dist-pages/` 是可独立托管的静态网站，包含 HTML、脚本、样式和图片。资源均使用相对路径，适用于 `用户名.github.io/仓库名/`，页面采用查询参数保留筛选状态，刷新无需服务器路由重写。GitHub Pages 版本不发送账号/同步 API 请求，不要求 ChatGPT 登录；账号入口会解释静态体验范围。

上传到公开仓库的 `main` 分支后，在 Settings → Pages → Source 选择 **GitHub Actions**；本仓库的 `.github/workflows/pages.yml` 会自动构建发布。成功后以 Actions 部署结果中的 `page_url` 为正式链接。不要提交 `.env.local`、数据库、令牌或密钥。

真实知乎授权和数据库仍需独立后端。完整 Next.js 服务端代码保留于本项目，Pages 静态构建不会部署后端。
