# 羽迹 AvianAtlas

可以交互的全球鸟类分布图鉴：242 种鸟的分布地图、迁徙航线、濒危名录、拍照识鸟、听音识鸟和带引用的 AI 问答。

**国赛版 · 这是鹦鹉吗？队**  
省赛一等奖晋级，在本人原《羽迹》基础上继续开发。详见 [版本与实测](docs/国赛交付.md)。

> 仓库说明：原工程以 ZIP 保存，没有此前的 Git 历史。本仓库从国赛收尾时导入，之后的静态适配和材料按实际改动提交。公开版仅署队名。

### 在浏览器体验

[打开羽迹](https://stelllla64.github.io/avian-atlas-2026/)　·　[作品介绍（在线）](https://stelllla64.github.io/avian-atlas-2026/intro/)　·　[技术文档 PDF](showcase/technical.pdf)　·　[介绍 PDF](showcase/brief.pdf)

公开版使用独立的 `gh-pages` 分支，不需要注册、安装或填写密钥。推荐：听音识鸟 → 云雀示例 → 复听 → 图鉴四月 → 问问羽迹 → 查看八月 → 撤销。

- **静态站**：中英文图鉴和地图、BirdNET 本地推理、关键词资料检索、字段与月份对比、测验、场馆和学校演示。第一次使用需在线加载图鉴与声音模型。图片只在本机预览。
- **完整项目**：还包含服务端接口、可选视觉与生成模型、向量检索及 MCP。请在自己控制的计算机上运行，不要向公共站点提供服务凭证。
- **复现静态版**：在仓库根目录按下文安装依赖，再执行 `node scripts/pages/export.mjs /avian-atlas-2026`。脚本复制所需文件到新的 `.pages-build/` 目录，生成站点 `.pages-build/out/`。请将该目录的内容（含 `.nojekyll`）部署在同名站点子路径，不要双击 HTML。已有构建时请先另存原构建。导出脚本不覆盖应用源码或读取本机环境文件。

## 技术架构

- 前端：Next.js 16（App Router）+ React 19 + TypeScript，Tailwind CSS 4，next-intl 中英双语
- 地图与动效：d3-geo、topojson、h3-js（分布网格），three.js / react-three-fiber（地球），GSAP、Framer Motion
- 状态与存储：Zustand、TanStack Query、Dexie（IndexedDB 收藏与记录）
- AI：Vercel AI SDK（OpenAI 兼容协议与 Claude 协议），@huggingface/transformers（本机向量检索），BirdNET + TensorFlow.js（浏览器内听音识鸟）
- MCP：@modelcontextprotocol/sdk 提供的独立服务
- 测试：Vitest（单元测试）、Playwright（端到端测试）

```
app/          页面与接口（app/[locale] 为各页面，app/api 为问答、识图等接口）
components/   界面组件，按页面分目录
lib/          业务逻辑：数据读取、模型接入、RAG 检索、限流与护栏
stores/       前端状态
messages/     中英文界面文案
data/         整理好的物种数据和 RAG 段落与向量（data/rag）
public/       静态资源，含 BirdNET 模型（public/models）和底图
scripts/      数据抓取、构建、RAG 索引、评测脚本
mcp/          MCP 服务
evals/        30 道评测题
tests/        单元测试与端到端测试
docs/         评测报告、MCP 使用说明
```

## 安装与运行

### 评审先看：两个发行包任选一个

- **Windows 离线版**：完整解压，进入 avian-atlas，双击「一键启动.bat」。内含 Node、第三方依赖、生产构建、BirdNET、向量模型和索引；不要先运行安装脚本。
- **联网一键下载依赖版 / 作品源码**：完整解压，进入 avian-atlas-source，首次双击「一键安装.bat」。自动下载和校验 Node 24.21.0、pnpm 11.25.0，按锁文件安装项目依赖并完成本地生产构建，随后打开网页。以后点「一键启动.bat」即可。无需全局安装，下载工具保存在 runtime，依赖由 pnpm 管理。两个 ZIP 均含完整业务源码与数据，不能解压到同一目录。
- Windows 10 1803+ / 11 x64，Edge 或 Chrome。建议解压到短路径并预留至少 4 GB。启动器在 127.0.0.1:3174–3194 选择本机端口，以窗口显示为准。关闭该窗口可结束运行。
- 主线：听云雀 → 分析 → 复听 → 详情四月 → 地图提问 → 查看八月 → 撤销。更多 → 商业合作 → 场馆展陈，可投屏原首页；学校研学另设月历练习。
- 启动校验（Windows 已安装或离线）：powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/windows/start.ps1 -VerifyOnly。仅检查本次临时服务的 7 条路由和物种索引，不打开浏览器。

### 手动开发和重新构建

使用 Node.js 24 LTS 与 pnpm 11.25.0（pnpm 11 要求 Node.js 不低于 22.13）。在源码目录执行：

~~~sh
pnpm install --frozen-lockfile
pnpm build
pnpm start --hostname 127.0.0.1
~~~

默认打开 http://127.0.0.1:3000/zh 。开发调试用 pnpm dev。改动源码后先关闭该项目的服务，手动执行 pnpm build；安装脚本会复用已有构建。若只使用了包内安装器，可在联网包根目录用 PowerShell 执行：

~~~powershell
$env:Path = "$PWD\runtime;" + $env:Path
.\runtime\node.exe .\runtime\package\bin\pnpm.mjs build
~~~

无须配置即可使用离线主线。可选服务：复制 .env.example 为 .env.local，在本机填入所选择的服务。CHAT_* 为问答，VISION_* 为识图；未配置视觉服务时只演示预览，不冒充生成结果。切勿提交自己的 .env.local 或带个人信息的素材。

运行说明：

- 物种数据、RAG 向量索引和 BirdNET 模型都已在仓库里，克隆后不需要再抓取数据。
- 不配置大模型时，问答退回本地检索，拍照识鸟不可用，其他功能正常。
- Windows 离线包已附带向量模型；仅源码版在缺少本地缓存时需要下载到 `.cache/transformers`。模型不可用时退回关键词检索，也可设置 `RAG_VECTOR=off`。
- `pnpm test` 不联网、不调用大模型，克隆后可以直接跑。

### 依赖清单

完整依赖及版本见 `package.json`，锁定版本见 `pnpm-lock.yaml`。环境变量模板见 `.env.example`。
## 模型接入

问答、拍照识鸟和鸟鸣讲解共用一个接入层，支持两种协议：

- OpenAI 兼容接口：GPT、DeepSeek、通义千问、智谱、Kimi、豆包、硅基流动和各类中转站
- Claude 原生接口（Anthropic Messages）

站点默认模型在 `.env.local` 里配置（见 `.env.example`）。访问者也可以在网站的“设置”页填写自己的地址、密钥和模型名，设置保存在本机浏览器；使用自配服务时，授权信息会随相应请求传给接入层。不要在公共终端保存密钥。

## AI 问答是怎么工作的

1. 限流和输入护栏：按 IP 限流；注入指令和无关话题直接给固定回复，不调用模型。
2. RAG 检索：物种资料切成 2343 段，关键词（BM25）和向量（本机运行的 multilingual-e5-small）两路检索，用 RRF 融合。
3. 大模型依据检索到的段落作答，流式输出，句末标注引用编号，并可以调用地图工具。
4. 没有配置模型或模型出错时，退回不依赖大模型的本地检索。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` / `pnpm build` / `pnpm start` | 开发、构建、运行 |
| `pnpm test` | 单元测试 |
| `pnpm test:e2e` | 浏览器端到端测试（先 `pnpm build`）。加 `E2E_SLOW=1` 会多跑两项调用真实模型的测试 |
| `pnpm typecheck` / `pnpm lint` | 类型检查、代码检查 |
| `pnpm rag:build` | 重新生成资料段落和向量索引（`data/rag/`） |
| `pnpm eval` | 跑 30 道题评测并更新 `docs/评测报告.md` |
| `pnpm mcp` / `pnpm mcp:check` | 启动 MCP 服务 / 自检 |

## 文档

- [展翼版说明](docs/展翼版.md)：本次改动与录音复核口径
- [历史评测报告](docs/评测报告.md)：原版 30 道题，非国赛版新测
- [MCP 使用说明](docs/MCP%20使用说明.md)：把图鉴接入 Claude Desktop、Cursor 等客户端

## 数据来源

GBIF（分类、观测记录）、IUCN 红色名录（保护等级）、Wikipedia / Wikimedia Commons（简介、照片、鸟鸣录音）、Xeno-canto（麻雀与金眶鸻录音）、Natural Earth（底图）、BirdNET（声学识别模型）。数据为整理汇总，不代表官方分布范围。

## 团队信息

| 项目 | 内容 |
| --- | --- |
| 团队名称 | 这是鹦鹉吗？队 |

## 许可

代码采用 MIT 许可。BirdNET 模型（public/models/birdnet）来自康奈尔鸟类学实验室与开姆尼茨工业大学，按 [BirdNET 2.4 许可](https://birdnet-team.github.io/birdnet/dev/reference/models.html#sources-and-licenses) 标示为 CC BY-NC-SA 4.0，不包含商用授权；浏览器端推理脚本参考 github.com/georg95/birdnet-web。
