<div align="center">

# nokey

**一个 HTML 文件，免费用 AI：会上网查、读网页、跑代码、处理你的文件。**<br>
不用注册，不用 API key，不用安装。打开文件就能问。<br>
也可以<a href="#一条命令在自己电脑上用">一条命令</a>在本机开一个免费接口，给 Claude Code、OpenCode 和你自己的程序用。

[English](README.md) | 简体中文

<img src="docs/ask-zh.png" width="900" alt="一个问题、模型为它做了什么，以及带来源的回答">
</div>

## 开始

**[在线直接用](https://nokey.zhangyvjing.com/)**，或者存成文件：

1. 下载 [`nokey.html`](https://github.com/Vist233/nokey/releases/latest/download/nokey.html)。
2. 用浏览器打开。

就这样，手机也能用。

## 为什么不需要 key

有五家服务官方允许不登录使用。nokey 只是一个网页，从你的浏览器直接向它们提问，中间没有我们的服务器，也没有破解。上网搜索也一样：[Parallel](https://parallel.ai) 不需要 key，它满了就换 [Exa](https://exa.ai)。在线版用 Cloudflare 统计访问量，下载的文件里没有统计。

| 服务 | 模型 | 每个网络地址的限额 |
|---|---|---|
| [Kilo Gateway](https://kilo.ai/docs/gateway/authentication) | 它的免费模型，例如 Beam 1.0、Intellect-4、Nemotron 3.5 Super、Particle-1 | 每小时有上限，Kilo 没有公布数字；在多人共用的地址上，我们约 40 次就到了 |
| [OVHcloud AI Endpoints](https://docs.ovhcloud.com/en/guides/public-cloud/ai-machine-learning/ai-endpoints-capabilities) | Qwen3.8 27B，能看图 | 每分钟 2 次，每次最多 1000 字符 |
| [Pollinations](https://pollinations.ai) | `openai-fast`（旧版文本接口，路由到 Nemotron 3.5 Lightning 30B） | 每网络每 45 秒 1 次 |
| [JarvisClaw](https://jarvisclaw.ai/en/free-llm-api) | 只有一个入口，由它自己选开源模型，常常是小模型；别家都满了，自动才会用它 | 每分钟有上限，没有公布数字 |
| [LLM7.io](https://llm7.io) | `default` 与 `fast` 匿名别名；作为兜底池，别家都满了才会用它 | 每日少量匿名 token 配额 |

**不会产生任何费用**：没有填 key 或绑卡的地方，付费模型不会显示；免费模型一旦变成收费，就会从列表里消失。

**免费的代价**：这些服务可能会保存你的内容并用于训练。Kilo 说明，它的免费 Auto 可能转给会记录问答、用来改进服务的提供方；Beam 免费，是因为它的开发商可以使用你发的内容。JarvisClaw 说不保存内容，但没有写明背后是哪家公司。搜索的词和读取的网址会发给 Parallel 或 Exa。请不要发送隐私信息。

也可以连接自己的、不需要 key 的服务，例如 Ollama、LM Studio，前提是它允许浏览器访问。

以上为 2026 年 12 月的限额。发现过时，或者知道其他官方允许免 key 使用的服务，请提 issue。

## 功能

- **工具**：搜索网页、读网页、运行 JavaScript、查你的文件。模型会先说要做什么，每一步你都看得到，一个按钮就能关掉。
- **文件**：放进表格或长文本，模型在你的浏览器里用全部内容计算，还能生成新文件给你。它读到的那几行会发给模型的服务商。
- **一行强模型**：点一个就用它，聊到一半也能换。**自动**会用当前能答的最好的那个；满了、挂了或 20 秒没反应，就换下一个接着答。
- **对比**：最多四个模型并排回答，各自记住自己的上下文。
- **运行**：模型写的网页和小游戏直接在对话里运行，隔离的框架碰不到你的对话。
- 公式、看图（需要支持图片的模型）、显示思考过程、停止、编辑、重新生成。
- 对话保存在你的浏览器里，可以存成文件、在别处载入，或导出为 Markdown。
- 中文和英文，浅色和深色。

<div align="center"><img src="docs/compare-zh.png" width="900" alt="两个免费模型并排回答同一个问题"></div>
<br>
<div align="center"><img src="docs/run.png" width="900" alt="免费模型写的贪吃蛇，直接在对话里运行"></div>

## 一条命令，在自己电脑上用

macOS 或 Linux，装有 Node.js 22 以上：

```sh
npx github:Vist233/nokey                  # 免费接口，加上这个网页本身：http://localhost:4141
npx github:Vist233/nokey claude           # 用免费模型启动 Claude Code
npx github:Vist233/nokey opencode         # 用免费模型启动 OpenCode
npx github:Vist233/nokey 程序 ...          # 任何读取 OPENAI_BASE_URL 或 ANTHROPIC_BASE_URL 的程序
```

| 用途 | 地址 | 模型 | key |
|---|---|---|---|
| OpenAI 格式的工具 | `http://localhost:4141/v1` | `auto`，或 `/v1/models` 里的名字 | 随便填 |
| Anthropic 格式的工具 | `http://localhost:4141` | `auto` | 随便填 |

```sh
curl http://localhost:4141/v1/chat/completions -H "Content-Type: application/json" \
  -d '{"model": "auto", "messages": [{"role": "user", "content": "你好"}]}'
```

只有你电脑上的程序能访问它。同样不用注册、不用 key。**不改你的任何设置**：不经过 nokey 启动的工具和以前一样。一个模型满了就换下一个，结束时会告诉你是哪些模型干的活。

- **工具会把你的代码发给这些免费服务，它们可能保存并用于训练。** 私密的项目不要用。
- 额度不大，而编程工具问得很勤：修一个小错误用了 6 次。适合小任务和试用，撑不住一整天的工作。
- Claude Code 可能会显示一个价格，那是它对不认识的模型的估算，没有人会收费。用别家模型跑 Claude Code，Anthropic 不提供支持。
- Claude Code 运行命令前会先问你。它的自动模式靠模型判断命令是否安全，免费模型做不好这件事，所以 nokey 启动时不用自动模式。
- 这里多两家免 key 服务：[BlockRun](https://blockrun.ai/docs) 和 [OpenCode Zen](https://opencode.ai/docs/zen/)（免费模型池），它们都不接受网页直接访问。
- **可选的本地免费 Key 池（额度更大，同样免信用卡）**：有不少平台只需邮箱、GitHub 或手机号登录就能拿到永久免费 Key（OpenRouter `:free`、Groq、Google AI Studio、NVIDIA NIM、Vaaya、CLoD、Runcrate、魔搭 ModelScope、硅基流动免费模型、智谱 Flash）。运行 `npx github:Vist233/nokey keys` 查看完整列表与申请地址，用 `nokey keys set <id> <key>` 保存到本机 `~/.nokey/keys.json`（权限 `0600`）或直接设置对应环境变量即可。Key 只留在你电脑上，网页版不会碰它。
- 只会 OpenAI Responses 格式的工具（例如 Codex）暂时接不上。

## 放一份自己的

- **自己电脑上**：下载的文件，或上面那条命令。
- **网上**：仓库本身就是做好的静态网站，不用构建。Fork 之后打开 GitHub Pages（Settings → Pages → `main` 分支），或者[放到 Vercel](https://vercel.com/new/clone?repository-url=https://github.com/Vist233/nokey)、[放到 Netlify](https://app.netlify.com/start/deploy?repository=https://github.com/Vist233/nokey)。没有 key 要填，访客用的是他们自己的额度。

## 说明

- 一次回答最多用八轮工具；不能替你登录网站，关掉网页就停。
- 免费模型够用，但不是最强的，有时会忙。通常几秒回答，偶尔要一分钟。
- 对话以明文保存在浏览器里。有些浏览器会让所有从本地打开的 HTML 文件共用这份存储，所以不要打开不信任的 HTML 文件；也可以把 `nokey.html` 放到自己的网址上使用。
- nokey 与这些服务没有关系，使用时请遵守它们各自的条款。

## 参与开发

```sh
npm install && npx playwright install chromium
npm test            # 生成 nokey.html，在真实浏览器里测试，也测试命令行
```

`src/` 里是原生 JavaScript，没有框架。智能体循环用的是 [Sakura](https://github.com/Vist233/Sakura) 的内核，公式由 [Temml](https://temml.org) 绘制，字体取自 [STIX Two Math](https://github.com/stipub/stixfonts)（SIL 开放字体许可证）。nokey 的大部分代码由 AI（Claude）编写。增加一个服务只需在 `src/providers.js` 加一项，条件是官方允许免 key 免费使用，并且允许浏览器直接访问。
`node test/live.mjs /tmp check` 会向真实服务提问。

MIT 许可证。
