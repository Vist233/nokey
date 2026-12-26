<div align="center">

# nokey

**Free AI in one HTML file. It searches the web, reads pages, runs code and works on your files.**<br>
No account. No API key. No install. Open the file and ask.<br>
Or <a href="#one-command-for-your-own-computer">one command</a> gives Claude Code, OpenCode and your own programs a free local endpoint.

English | [简体中文](README.zh-CN.md)

<img src="docs/ask-en.png" width="900" alt="A question, what the model did to answer it, and the answer with its sources">
</div>

## Start

**[Use it online](https://nokey.zhangyvjing.com/)**, or keep it as a file:

1. Download [`nokey.html`](https://github.com/Vist233/nokey/releases/latest/download/nokey.html).
2. Open it in your browser.

That is all. It works on a phone, too.

## Why this works without a key

Five services officially answer without an account. nokey is a page that asks them directly from your browser. There is no server of ours in between, and no trick. Web search works the same way: [Parallel](https://parallel.ai) and, when it is full, [Exa](https://exa.ai) answer without a key. The online page counts visits with Cloudflare Web Analytics; the downloaded file has no counter.

| Service | Models | Limit for each internet address |
|---|---|---|
| [Kilo Gateway](https://kilo.ai/docs/gateway/authentication) | its free models, for example Beam 1.0, Intellect-4, Nemotron 3.5 Super, Particle-1 | a number for each hour that Kilo does not name; on a shared address we reached it after about 40 |
| [OVHcloud AI Endpoints](https://docs.ovhcloud.com/en/guides/public-cloud/ai-machine-learning/ai-endpoints-capabilities) | Qwen3.8 27B, which also sees pictures | 2 requests a minute, 1,000 characters each |
| [Pollinations](https://pollinations.ai) | `openai-fast` (Nemotron 3.5 Lightning 30B via its legacy text endpoint) | 1 reply every 45 seconds per network |
| [JarvisClaw](https://jarvisclaw.ai/en/free-llm-api) | one entry that picks an open model itself, often a small one; Auto asks it only when the others are full | a number for each minute that it does not name |
| [LLM7.io](https://llm7.io) | `default` and `fast` anonymous aliases; kept in reserve when the others are full | small daily anonymous token allowance |

**It cannot cost you anything.** There is no place to enter a key or a card, and paid models are not shown. When a free model becomes paid, it disappears from the list.

**The price of free:** these services may keep what you write and train on it. Kilo says that its free Auto may use providers that log questions and answers to improve their services; Beam is free because its maker may use what you send. JarvisClaw says it does not store texts, but does not name the company behind it. What is searched and which pages are read goes to Parallel or Exa. Do not send anything private.

You can also connect a server of your own that needs no key, such as Ollama or LM Studio, if it allows calls from a browser.

Limits as of December 2026. Something out of date, or do you know another service that officially answers without a key? Please open an issue.

## What it does

- **Tools:** search the web, read a page, run JavaScript, look into your files. The model says what it is going to do, and you see each step. One button switches them off.
- **Files:** attach a table or a long text. The model calculates with all of it in your browser and can give you a new file. The lines it reads go to the service of the model.
- **One row of strong models.** Press one to use it, also in the middle of a chat. **Auto** takes the best one that answers: when it is full, down or silent for 20 seconds, the next one goes on.
- **Compare** up to four models side by side. Each remembers its own conversation.
- **Run** web pages and games that a model writes, right in the chat, in a frame that cannot reach your chats.
- Formulas, pictures (for models that can see), thoughts of reasoning models, stop, edit, ask again.
- Chats are kept in your browser. Save them to a file, load them elsewhere, or export one as Markdown.
- English and Chinese, light and dark.

<div align="center"><img src="docs/compare-en.png" width="900" alt="Two free models answer the same question side by side"></div>
<br>
<div align="center"><img src="docs/run.png" width="900" alt="A snake game written by a free model, running inside the chat"></div>

## One command, for your own computer

With Node.js 22 or newer, on macOS or Linux:

```sh
npx github:Vist233/nokey                  # a free endpoint, and the page itself, at http://localhost:4141
npx github:Vist233/nokey claude           # starts Claude Code with free models
npx github:Vist233/nokey opencode         # starts OpenCode with free models
npx github:Vist233/nokey PROGRAM ...      # any program that reads OPENAI_BASE_URL or ANTHROPIC_BASE_URL
```

| For | Address | Model | Key |
|---|---|---|---|
| tools in the OpenAI format | `http://localhost:4141/v1` | `auto`, or a name from `/v1/models` | any word |
| tools in the Anthropic format | `http://localhost:4141` | `auto` | any word |

```sh
curl http://localhost:4141/v1/chat/completions -H "Content-Type: application/json" \
  -d '{"model": "auto", "messages": [{"role": "user", "content": "Hello"}]}'
```

Only programs on your computer can reach it. No account and no key here either. **Your settings are not changed:** a tool that you start without nokey works as before. When a model is full, the next one answers; at the end you see which models did the work.

- **The tool sends your code to these free services, which may keep it and train on it.** Do not use it for anything private.
- The allowance is small, and an agent asks often: a small repair took 6 questions. For a small task or a try, not for a day of work.
- Claude Code may show a price. It is an estimate for a model it does not know; nobody sends a bill. Anthropic does not support Claude Code with models of others.
- Claude Code asks you before it runs a command. Its automatic mode lets the model judge what is safe; a free model is not good enough for that, so nokey starts it without.
- Two more keyless services answer here: [BlockRun](https://blockrun.ai/docs) and [OpenCode Zen](https://opencode.ai/docs/zen/) (its rotating free pool); both refuse calls from web pages.
- **Optional local free-key pool (more quota, still no credit card):** many providers offer permanent free tiers if you sign up with email, GitHub, or phone (OpenRouter `:free`, Groq, Google AI Studio, NVIDIA NIM, Vaaya, CLoD, Runcrate, ModelScope, SiliconFlow free models, Z AI Flash). Run `npx github:Vist233/nokey keys` to see the list and signup links, then `nokey keys set <id> <key>` (saved locally in `~/.nokey/keys.json` with `0600` permissions) or export the matching env var. Keys stay on your computer and are never touched by the browser page.
- Tools that speak only the Responses format of OpenAI, such as Codex, do not work with it yet.

## A copy of your own

- **On your computer:** the file, or the command above.
- **On the web:** the repository is a finished static site, nothing has to be built. Fork it and switch on GitHub Pages (Settings, Pages, branch `main`), or
  [put it on Vercel](https://vercel.com/new/clone?repository-url=https://github.com/Vist233/nokey) or [on Netlify](https://app.netlify.com/start/deploy?repository=https://github.com/Vist233/nokey). There is no key to set, and visitors use their own allowance.

## Good to know

- An answer can use tools in at most eight rounds. It cannot log in anywhere, and it stops when you close the page.
- Free models are good, not the best, and sometimes busy. Expect answers in seconds, now and then in a minute.
- Chats are stored unencrypted in your browser. Some browsers share this storage between all HTML files opened from your disk,
  so do not open HTML files you do not trust. If you prefer, host `nokey.html` on your own address.
- nokey is not connected with any of these services. Their terms apply.

## Work on it

```sh
npm install && npx playwright install chromium
npm test            # builds nokey.html and tests it in a real browser; tests the command line too
```

Plain JavaScript in `src/`, no framework. The agent loop is the kernel of [Sakura](https://github.com/Vist233/Sakura), formulas are drawn by [Temml](https://temml.org) with a part of the font [STIX Two Math](https://github.com/stipub/stixfonts) (SIL Open Font License). Most of nokey was written by an AI, Claude. Another service is one entry in `src/providers.js`; it has to answer officially without a key, for free, and allow calls from a browser.
`node test/live.mjs /tmp check` asks the real services.

MIT licence.
