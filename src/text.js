import { settings } from "./store.js";
const words = {
  tools: ["Web + code", "联网 + 代码"], toolsText: ["Searches the web, reads pages, works on your files, runs code and makes files. What is searched goes to Parallel or Exa.", "搜索网页、读网页、处理你的文件、运行代码、生成文件。搜索的内容会发给 Parallel 或 Exa。"],
  newChat: ["New question", "新问题"], services: ["Free services", "免费服务"], settings: ["Settings", "设置"], deploy: ["Run locally ↗", "本地部署 ↗"], deployUrl: ["https://github.com/Vist233/nokey#one-command-for-your-own-computer", "https://github.com/Vist233/nokey/blob/main/README.zh-CN.md#%E4%B8%80%E6%9D%A1%E5%91%BD%E4%BB%A4%E5%9C%A8%E8%87%AA%E5%B7%B1%E7%94%B5%E8%84%91%E4%B8%8A%E7%94%A8"], hello: ["Just ask.", "直接问。"], more: ["And then?", "接着问"],
  privacy: ["Free, no account. The services may keep and train on what you send: nothing private.", "免费，不用注册。服务方可能保存内容并用于训练，别发隐私。"],
  message: ["Question", "问题"], send: ["Send", "发送"], stop: ["Stop", "停止"], attach: ["Attach a picture or text file", "添加图片或文本文件"], auto: ["Auto", "自动"],
  autoText: ["the best free model that answers now", "当前能用的最好的免费模型"], compare: ["Compare", "对比"], compareText: ["Up to four models answer side by side", "最多四个模型并排回答"],
  thinking: ["Thinking", "思考中"], thought: ["Thoughts", "思考过程"], copy: ["Copy", "复制"], copied: ["Copied", "已复制"], again: ["Again", "重新生成"], edit: ["Edit", "编辑"], run: ["Run", "运行"], code: ["Code", "代码"],
  busy: ["was busy, took the next one", "忙，已换下一个"], noModel: ["No free model answers right now. Try again in a minute.", "当前没有可用的免费模型。请一分钟后再试。"], tooLong: ["The question is too long for the free models that see pictures. Shorten it.", "问题太长，现在能看图的免费模型都放不下，请缩短一些。"], noSight: ["None of the available models can see pictures. Try again in a minute.", "现在可用的模型都不能看图，请一分钟后再试。"],
  models: ["Models", "模型"], work: ["model", "个模型"], works: ["models", "个模型"], checking: ["Checking…", "检查中…"],
  custom: ["Your own server (Ollama, LM Studio)", "自己的服务（Ollama、LM Studio）"], address: ["Address of your own server", "自己服务的地址"], save: ["Save", "保存"],
  system: ["Instructions for every chat", "所有对话都遵循的要求"], systemHint: ["For example: answer briefly.", "例如：回答简短一些。"], look: ["Look", "外观"], likeSystem: ["Like the system", "跟随系统"], light: ["Light", "浅色"], dark: ["Dark", "深色"], language: ["Language", "语言"],
  backup: ["Backup", "备份"], exportAll: ["Save all chats to a file", "把全部对话存成文件"], importAll: ["Load chats from a file", "从文件载入对话"], notBackup: ["This is not a nokey backup.", "这不是 nokey 的备份文件。"], close: ["Close", "关闭"], remove: ["Delete", "删除"], removeAsk: ["Delete this chat?", "删除这个对话？"], cancel: ["Cancel", "取消"], download: ["Save as Markdown", "存为 Markdown"],
  notStored: ["This browser cannot keep chats here (private window, or storage is full). They are gone when you close the page.", "这个浏览器不让保存对话（隐私窗口，或存储已满），关闭页面后对话会消失。"],
  tooBig: ["is larger than", "超过了"], notText: ["is not a picture or a text file", "不是图片或文本文件"], menu: ["Asked before", "问过的"], stopped: ["stopped", "已停止"], cutOff: ["The answer reached the length limit of the model.", "回答达到了模型的长度上限。"], sees: ["sees pictures", "能看图"],
};
const TOOLS = { web_search: ["Searched the web", "搜索网页"], read_page: ["Read a page", "读网页"], run_code: ["Ran code", "运行代码"], search_files: ["Searched your files", "查找文件"] };
export const toolName = (name) => TOOLS[name]?.[chinese() ? 1 : 0] ?? name;
const chinese = () => (settings.language || navigator.language).startsWith("zh");
export const t = (key) => words[key][chinese() ? 1 : 0];
export const pick = (pair) => pair[chinese() ? 1 : 0];
export const languageCode = () => (chinese() ? "zh" : "en");
