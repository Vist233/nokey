<div align="center">

# nokey

**Free AI chat in one 50 KB HTML file.**<br>
No account. No API key. No install. Open the file and ask.

English | [简体中文](README.zh-CN.md)

<img src="docs/compare-en.png" width="900" alt="Three free models answer the same question side by side">
</div>

## Start

**[Use it online](https://nokey.zhangyvjing.com/)**, or keep it as a file:

1. Download [`nokey.html`](https://github.com/Vist233/nokey/releases/latest/download/nokey.html).
2. Open it in your browser.

That is all. It works on a phone, too.

## Why this works without a key

Two services officially answer without an account. nokey is a page that asks them directly from your browser. There is no server of ours in between, and no trick. The online page counts visits with Cloudflare Web Analytics; the downloaded file has no counter.

| Service | Models | Limit for each internet address |
|---|---|---|
| [Kilo Gateway](https://kilo.ai/docs/gateway/authentication) | its free models, about a dozen, for example Solar Mini 4.5, Nemotron 3.5 Super VL, Particle-1, Flint 1.1 | a number for each hour that Kilo does not name; on a shared address we reached it after about 40 |
| [OVHcloud AI Endpoints](https://docs.ovhcloud.com/en/guides/public-cloud/ai-machine-learning/ai-endpoints-capabilities) | Qwen3.8 27B, which also sees pictures | 2 requests a minute, 1,000 characters each |

**It cannot cost you anything.** There is no place to enter a key or a card, and paid models are not shown. When a free model becomes paid, it disappears from the list.

**The price of free:** these services may keep what you write and train on it. Do not send anything private.

You can also connect a server of your own that needs no key, such as Ollama or LM Studio, if it allows calls from a browser.

Limits as of December 2026. Something out of date, or do you know another service that officially answers without a key? Please open an issue.

## What it does

- **Auto** picks a free model. When it is full, down or silent for 20 seconds, the next one answers.
- **Compare** up to four models side by side. Each remembers its own conversation.
- **Run** web pages and games that a model writes, right in the chat, in a frame that cannot reach your chats.
- Pictures (for models that can see), text files, thoughts of reasoning models, stop, edit, ask again.
- Chats are kept in your browser. Save them to a file, load them elsewhere, or export one as Markdown.
- English and Chinese, light and dark.

<div align="center"><img src="docs/run.png" width="900" alt="A snake game written by a free model, running inside the chat"></div>

## Good to know

- Free models are good, not the best, and sometimes busy. Expect answers in seconds, now and then in a minute.
- Chats are stored unencrypted in your browser. Some browsers share this storage between all HTML files opened from your disk,
  so do not open HTML files you do not trust. If you prefer, host `nokey.html` on your own address.
- nokey is not connected with any of these services. Their terms apply.

## Work on it

```sh
npm install && npx playwright install chromium
npm test            # builds nokey.html and tests it in a real browser
```

Plain JavaScript in `src/`, no framework. Another service is one entry in `src/providers.js`; it has to answer officially without a key, for free, and allow calls from a browser.
`node test/live.mjs /tmp check` asks the real services.

MIT licence.
