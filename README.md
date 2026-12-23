<div align="center">

# nokey

**Free AI chat in one 50 KB HTML file.**<br>
No account. No API key. No install. Open the file and ask.

English | [简体中文](README.zh-CN.md)

<img src="docs/compare-en.png" width="900" alt="Three free models answer the same question side by side">
</div>

## Start

1. Download [`nokey.html`](https://github.com/Vist233/nokey/releases/latest/download/nokey.html).
2. Open it in your browser.

That is all. It works on a phone, too.

## Why this works without a key

[Kilo Gateway](https://kilo.ai/docs/gateway/authentication) officially answers requests for free models without an account, up to a limit for each IP address
(about 200 an hour). nokey is a page that asks it directly from your browser. There is no server of ours in between, and no trick.

**The price of free:** these services may keep what you write and train on it. Do not send anything private.

## More models with your own free keys

Paste a key once under *Free services*. All of these are official free offers that need no payment card:

| Service | Free models, for example | Limit |
|---|---|---|
| Kilo Gateway | Nemotron 3.5 Super VL, Flint 1.1, Particle-1 | about 200 requests an hour, **no key** |
| [Google AI Studio](https://aistudio.google.com/apikey) | Gemini Flash, Gemma 4 | per model, shown in AI Studio |
| [Groq](https://console.groq.com/keys) | GPT-OSS 120B, Qwen3.8 27B (very fast) | 30 a minute, 1,000 a day |
| [OpenRouter](https://openrouter.ai/settings/keys) | GLM-5.3, Nemotron 3 Ultra, Gemma 4 | 20 a minute, 50 a day |
| [Cohere](https://dashboard.cohere.com/api-keys) | Command A | 20 a minute, 1,000 a month |
| [ModelScope](https://modelscope.cn/my/myaccesstoken) | DeepSeek V4.1, GLM-5.2, Qwen3.8 | 2,000 a day, needs a phone number |
| [SiliconFlow](https://cloud.siliconflow.cn/account/ak) | Qwen3 8B, GLM-Z1 9B | needs a phone number |

Or connect your own server: Ollama, LM Studio, or anything else with an OpenAI-compatible address that allows calls from a browser.

Free offers change often. Limits as of December 2026, mostly from [awesome-free-ai-apis](https://github.com/RitOnchain/awesome-free-ai-apis) (CC BY 4.0). Something out of date?
Please open an issue.

## What it does

- **Auto** picks a free model. When it is full, down or silent for 20 seconds, the next one answers.
- **Compare** up to four models side by side. Each remembers its own conversation.
- **Run** web pages and games that a model writes, right in the chat, in a frame that cannot reach your chats or keys.
- Pictures (for models that can see), text files, thoughts of reasoning models, stop, edit, ask again.
- Chats are kept in your browser. Save them to a file, load them elsewhere, or export one as Markdown.
- English and Chinese, light and dark.

<div align="center"><img src="docs/run.png" width="900" alt="A snake game written by a free model, running inside the chat"></div>

## Good to know

- Free models are good, not the best, and sometimes busy. Expect answers in seconds, now and then in a minute.
- Keys are stored unencrypted in your browser and sent only to their own service. Some browsers share this storage between all HTML files opened from your disk,
  so do not open HTML files you do not trust. If you prefer, host `nokey.html` on your own address.
- nokey is not connected with any of these services. Their terms apply.

## Work on it

```sh
npm install && npx playwright install chromium
npm test            # builds nokey.html and tests it in a real browser
```

Plain JavaScript in `src/`, no framework. Another service is one entry in `src/providers.js`; it has to have an official free offer and allow calls from a browser.

MIT licence.
