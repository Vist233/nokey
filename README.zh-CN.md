<div align="center">

# nokey

**一个 50 KB 的 HTML 文件，免费用 AI 聊天。**<br>
不用注册，不用 API key，不用安装。打开文件就能问。

[English](README.md) | 简体中文

<img src="docs/compare-zh.png" width="900" alt="三个免费模型并排回答同一个问题">
</div>

## 开始

1. 下载 [`nokey.html`](https://github.com/Vist233/nokey/releases/latest/download/nokey.html)。
2. 用浏览器打开。

就这样，手机也能用。

## 为什么不需要 key

[Kilo Gateway](https://kilo.ai/docs/gateway/authentication) 官方允许不登录使用免费模型，按 IP 限量（每小时约 200 次）。nokey 只是一个网页，从你的浏览器直接向它提问，
中间没有我们的服务器，也没有破解。

**免费的代价**：这些服务可能会保存你的内容并用于训练，请不要发送隐私信息。

## 填入自己的免费 key，用更多模型

在“免费服务”里粘贴一次即可。以下都是官方免费额度，不需要绑卡：

| 服务 | 免费模型举例 | 限额 |
|---|---|---|
| Kilo Gateway | Nemotron 3.5 Super VL、Flint 1.1、Particle-1 | 每小时约 200 次，**不用 key** |
| [ModelScope 魔搭](https://modelscope.cn/my/myaccesstoken) | DeepSeek V4.1、GLM-5.2、Qwen3.8 | 每天 2000 次，需要手机号 |
| [SiliconFlow 硅基流动](https://cloud.siliconflow.cn/account/ak) | Qwen3 8B、GLM-Z1 9B | 需要手机号 |
| [Google AI Studio](https://aistudio.google.com/apikey) | Gemini Flash、Gemma 4 | 按模型限额，在 AI Studio 查看 |
| [Groq](https://console.groq.com/keys) | GPT-OSS 120B、Qwen3.8 27B（速度很快） | 每分钟 30 次，每天 1000 次 |
| [OpenRouter](https://openrouter.ai/settings/keys) | GLM-5.3、Nemotron 3 Ultra、Gemma 4 | 每分钟 20 次，每天 50 次 |
| [Cohere](https://dashboard.cohere.com/api-keys) | Command A | 每分钟 20 次，每月 1000 次 |

也可以连接自己的服务：Ollama、LM Studio，或任何兼容 OpenAI 格式、允许浏览器访问的地址。

免费额度经常变化。以上为 2026 年 12 月的情况，多数来自 [awesome-free-ai-apis](https://github.com/RitOnchain/awesome-free-ai-apis)（CC BY 4.0）。发现过时请提 issue。

## 功能

- **自动**：选一个免费模型；满了、挂了或 20 秒没反应，就换下一个。
- **对比**：最多四个模型并排回答，各自记住自己的上下文。
- **运行**：模型写的网页和小游戏直接在对话里运行，隔离的框架碰不到你的对话和 key。
- 看图（需要支持图片的模型）、读文本文件、显示思考过程、停止、编辑、重新生成。
- 对话保存在你的浏览器里，可以存成文件、在别处载入，或导出为 Markdown。
- 中文和英文，浅色和深色。

<div align="center"><img src="docs/run.png" width="900" alt="免费模型写的贪吃蛇，直接在对话里运行"></div>

## 说明

- 免费模型够用，但不是最强的，有时会忙。通常几秒回答，偶尔要一分钟。
- key 以明文保存在浏览器里，只发给对应的服务。有些浏览器会让所有从本地打开的 HTML 文件共用这份存储，所以不要打开不信任的 HTML 文件；也可以把 `nokey.html` 放到自己的网址上使用。
- nokey 与这些服务没有关系，使用时请遵守它们各自的条款。

## 参与开发

```sh
npm install && npx playwright install chromium
npm test            # 生成 nokey.html，并在真实浏览器里测试
```

`src/` 里是原生 JavaScript，没有框架。增加一个服务只需在 `src/providers.js` 加一项，条件是有官方免费额度，并且允许浏览器直接访问。

MIT 许可证。
