# 羽迹 MCP 服务使用说明

羽迹把图鉴的检索能力做成了一个小型 MCP（Model Context Protocol）服务。接上之后，Claude Desktop、Claude Code、Cursor 这类支持 MCP 的 AI 客户端可以直接查询图鉴里的 242 种鸟：按条件找物种、读资料卡、检索资料段落、读迁徙航线、对比物种。

服务只读取本项目自带的数据文件。它不调用任何大模型，不需要 API 密钥，也不会修改任何数据。

## 准备

1. 安装 Node.js 20 或更高版本。
2. 在项目目录（`avian-atlas`）里安装依赖：

   ```bash
   pnpm install
   ```

3. 确认资料索引存在（`data/rag/passages.json` 和 `data/rag/vectors.bin`）。项目里已经生成好这两个文件；如果文件不在或改过物种数据，重新生成：

   ```bash
   pnpm rag:build
   ```

4. 自检。下面的命令会像真实客户端一样启动服务，列出工具并逐个调用，全部通过会显示“全部通过”：

   ```bash
   pnpm mcp:check
   ```

## 两种接入方式

| 方式 | 适合的情况 | 地址或命令 |
| --- | --- | --- |
| 本机方式（stdio） | 客户端和项目在同一台电脑上 | `node <项目路径>/mcp/server.mjs` |
| 网络方式（Streamable HTTP） | 网站已经启动或部署，客户端通过网络访问 | `<网站地址>/api/mcp` |

两种方式提供的工具完全相同。

### 本机方式

客户端会自己启动服务，不需要先运行网站。把下面配置里的 `/你的路径/avian-atlas` 换成仓库在你电脑上的实际位置（Windows 例如 `D:/projects/avian-atlas`，路径里用正斜杠）。

**Claude Desktop**：打开“设置 → 开发者 → 编辑配置”，在 `claude_desktop_config.json` 里加入：

```json
{
  "mcpServers": {
    "avian-atlas": {
      "command": "node",
      "args": ["/你的路径/avian-atlas/mcp/server.mjs"]
    }
  }
}
```

保存后完全退出并重新打开 Claude Desktop。

**Claude Code**：

```bash
claude mcp add avian-atlas -- node "/你的路径/avian-atlas/mcp/server.mjs"
```

**Cursor**：在项目的 `.cursor/mcp.json`（或全局的 `~/.cursor/mcp.json`）里加入与 Claude Desktop 相同的 `mcpServers` 配置。

### 网络方式

先启动网站（`pnpm dev` 或部署后的正式地址），然后把客户端指向 `/api/mcp`。本地开发时的地址是 `http://localhost:3000/api/mcp`。

**Claude Code**：

```bash
claude mcp add --transport http avian-atlas http://localhost:3000/api/mcp
```

**Cursor**：

```json
{
  "mcpServers": {
    "avian-atlas": { "url": "http://localhost:3000/api/mcp" }
  }
}
```

网络接入点的特点：

- 无状态：每个请求独立处理，不保存会话，只接受 POST。
- 限流：按访问者 IP 计数，每分钟最多 60 次请求，超出返回 429。
- 没有登录验证。因为工具都是只读的，而且数据本来就是公开的，所以可以直接开放；如果不想对外提供，在部署时屏蔽 `/api/mcp` 路径即可。

## 工具

所有工具都带一个可选参数 `locale`：`zh`（默认）或 `en`，决定返回的名字和文字用哪种语言。物种编号 `id` 是小写拉丁学名加连字符，例如 `grus-japonensis`，可以先用 `search_species` 查到。

| 工具 | 作用 | 主要参数 |
| --- | --- | --- |
| `search_species` | 按条件搜索物种，多个条件同时满足 | `keyword`、`iucn`、`realms`、`habitat`、`diet`、`families`、`migratory`、`sort`、`limit` |
| `get_species` | 读取一个物种的资料卡 | `id` |
| `search_passages` | 按语义和关键词检索资料段落，每段带出处 | `query`、`speciesIds`、`k` |
| `get_migration_route` | 读取迁徙航线和逐月观测数 | `id` |
| `compare_species` | 并排对比 2 到 4 个物种 | `ids` |

`search_species` 的条件取值：

- `keyword`：物种、科或目的中文名、英文名、拉丁名的一部分。
- `iucn`：保护等级代码，如 `CR`（极危）、`EN`（濒危）、`VU`（易危）、`NT`（近危）、`LC`（无危）。
- `realms`：生物地理界代码。`PA` 古北界、`NA` 新北界、`NT` 新热带界、`AT` 非洲热带界、`IM` 印度-马来界、`AU` 澳大拉西亚界、`OC` 大洋洲界、`AN` 南极界。
- `habitat`：`urban`、`farmland`、`forest`、`mountain`、`tundra`、`wetland`、`shrub`、`grassland`、`desert`、`savanna`、`river`、`lake`、`coast`、`ocean`。
- `diet`：`seeds`、`insects`、`omnivore`、`invertebrates`、`fruit`、`nectar`、`fish`、`plants`、`vertebrates`。
- `families`：科的中文名，如 `鹤科`。
- `migratory`：`true` 只要候鸟，`false` 只要留鸟。
- `sort`：`size-desc` 从大到小，`size-asc` 从小到大。
- `limit`：最多返回几种，默认 12，上限 50。

另有一个资源 `avian-atlas://overview`：图鉴概览，包含物种总数、各保护等级和各生物地理界的物种数、资料段落数和数据来源。

## 调用示例

找出非洲热带界的极危鸟类。请求：

```json
{ "name": "search_species", "arguments": { "realms": ["AT"], "iucn": ["CR"] } }
```

返回（节选）：

```json
{
  "total": 2,
  "returned": 2,
  "species": [
    { "id": "necrosyrtes-monachus", "name": "冠兀鹫 Necrosyrtes monachus", "iucn": "CR", "sizeCm": 70 },
    { "id": "spheniscus-demersus", "name": "非洲企鹅 Spheniscus demersus", "iucn": "CR", "sizeCm": 65 }
  ]
}
```

按描述找鸟。请求：

```json
{ "name": "search_passages", "arguments": { "query": "哪种鸟因为头顶有红色肉冠而得名", "k": 3 } }
```

返回的第一段来自丹顶鹤（段落编号 `grus-japonensis#zh-1`），并附带出处的名称和链接。`retrieval` 字段说明这次实际用的检索方式：`hybrid` 表示关键词和向量都用上了，`keyword` 表示向量模型不可用，只用了关键词。

## 在客户端里可以这样问

- “用 avian-atlas 查一下非洲有哪些极危的鸟。”
- “丹顶鹤和灰鹤有什么不同？”
- “东方白鹳的迁徙路线经过哪些地方？几月到达越冬地？”
- “哪种企鹅的叫声像驴？请给出处。”

## 常见问题

**客户端里看不到工具。** 先运行 `pnpm mcp:check`。自检通过说明服务本身正常，问题多半在客户端配置里的路径：路径要写完整的绝对路径；在 Windows 的 JSON 配置里用正斜杠 `/`，或者把反斜杠写成两个 `\\`。改完配置要完全退出客户端再打开。

**第一次检索段落很慢。** `search_passages` 第一次调用时要加载本机的向量模型（约 120 MB）。模型文件不在仓库里，首次使用会自动下载到 `.cache/transformers`。下载或加载失败时，检索会自动退回只用关键词，结果里的 `retrieval` 会显示 `keyword`。可以用环境变量 `HF_ENDPOINT` 更换下载源，用 `RAG_MODEL_DIR` 更换存放位置。

**提示 “The knowledge base index is missing”。** 资料索引文件不存在，运行 `pnpm rag:build` 生成。

**返回 “is not in the atlas”。** 图鉴只收录 242 种鸟，这个编号不在其中。先用 `search_species` 按名字查出正确的编号。

**网络方式返回 429。** 触发了每分钟 60 次的限流，按响应里的 `Retry-After` 秒数等待后再试。

## 可选的环境变量

| 变量 | 作用 |
| --- | --- |
| `AVIAN_SITE_URL` | 网站的公开地址。设置后，`get_species` 的结果里会带上该物种的页面链接 |
| `AVIAN_DATA_DIR` | 物种数据所在目录，默认是项目里的 `public/data` |
| `RAG_MODEL_DIR` | 向量模型的存放位置，默认 `.cache/transformers` |
| `HF_ENDPOINT` | 向量模型的下载源，默认 `https://hf-mirror.com` |

## 数据说明

- 物种分类、观测记录和分布来自 GBIF；保护等级来自 IUCN 红色名录（经 GBIF 获取）；简介来自维基百科。
- 迁徙航线由逐月观测和文献中的典型路线整理而成，只用于示意，不能当作精确的迁徙轨迹。
- 数据为整理汇总，不代表官方分布范围；用于科研或保护工作时请查阅原始数据。

## 相关文件

| 文件 | 内容 |
| --- | --- |
| `lib/mcp/server.ts` | 服务本体：工具和资源的定义 |
| `mcp/server.mjs`、`mcp/main.mts` | 本机方式的启动入口 |
| `app/api/mcp/route.ts` | 网络方式的接入点 |
| `scripts/mcp-check.mts` | 自检脚本（`pnpm mcp:check`） |
