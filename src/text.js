import { settings } from "./store.js";
const words = {
  tools: ["Tools", "工具"], toolsText: ["Searches the web, reads pages, works on your files, runs code and makes files. What is searched goes to Parallel or Exa.", "搜索网页、读网页、处理你的文件、运行代码、生成文件。搜索的内容会发给 Parallel 或 Exa。"],
  newChat: ["New question", "新问题"], services: ["Free services", "免费服务"], settings: ["Settings", "设置"], hello: ["Just ask.", "直接问。"], more: ["And then?", "接着问"], lines: ["free models right now. Press one to use it, or let Auto choose.", "个免费模型，此刻可用。点一个就用它，不点就自动选。"],
  start: ["Free models that search the web, read pages, calculate and look into your files.", "免费模型，会上网查、读网页、算数，也能翻你的文件。"],
  privacy: ["No account, no key, no cost. Free services may keep what you write and train on it, so send nothing private.", "不用注册，不用 key，不花钱。免费服务可能保存你的内容并用于训练，别发隐私。"],
  message: ["Message", "输入消息"], send: ["Send", "发送"], stop: ["Stop", "停止"], attach: ["Attach a picture or text file", "添加图片或文本文件"], auto: ["Auto", "自动"],
  autoText: ["the best free model that answers now", "当前能用的最好的免费模型"], compare: ["Compare", "对比"], one: ["One model", "单个模型"], addModel: ["Add model", "添加模型"], removeModel: ["Remove this model", "移除这个模型"],
  thinking: ["Thinking", "思考中"], thought: ["Thoughts", "思考过程"], copy: ["Copy", "复制"], copied: ["Copied", "已复制"], again: ["Again", "重新生成"], edit: ["Edit", "编辑"], run: ["Run", "运行"], code: ["Code", "代码"],
  busy: ["was busy, took the next one", "忙，已换下一个"], noModel: ["No free model answers right now. Try again in a minute.", "当前没有可用的免费模型。请一分钟后再试。"], noSight: ["None of the available models can see pictures. Try again in a minute.", "现在可用的模型都不能看图，请一分钟后再试。"],
  servicesText: ["These services answer without an account or a key, and cost nothing. The limits count for your internet address.", "这些服务不需要账号和 key，也不收费。限额按你的网络地址计算。"], rules: ["Rules", "官方说明"], works: ["models ready", "个模型可用"], checking: ["Checking…", "检查中…"],
  custom: ["Your own server", "自己的服务"], customText: ["Anything that speaks the OpenAI format and allows calls from a browser, for example Ollama or LM Studio.", "任何兼容 OpenAI 格式、允许浏览器访问的服务，例如 Ollama、LM Studio。"], address: ["Address, for example http://localhost:11434/v1", "地址，例如 http://localhost:11434/v1"], save: ["Save", "保存"],
  system: ["Instructions for every chat", "所有对话都遵循的要求"], systemHint: ["For example: answer briefly.", "例如：回答简短一些。"], look: ["Look", "外观"], likeSystem: ["Like the system", "跟随系统"], light: ["Light", "浅色"], dark: ["Dark", "深色"], language: ["Language", "语言"],
  backup: ["Backup", "备份"], exportAll: ["Save all chats to a file", "把全部对话存成文件"], importAll: ["Load chats from a file", "从文件载入对话"], notBackup: ["This is not a nokey backup.", "这不是 nokey 的备份文件。"], close: ["Close", "关闭"], remove: ["Delete", "删除"], removeAsk: ["Delete this chat?", "删除这个对话？"], cancel: ["Cancel", "取消"], download: ["Save as Markdown", "存为 Markdown"],
  notStored: ["This browser cannot keep chats here (private window, or storage is full). They are gone when you close the page.", "这个浏览器不让保存对话（隐私窗口，或存储已满），关闭页面后对话会消失。"],
  tooBig: ["is larger than", "超过了"], notText: ["is not a picture or a text file", "不是图片或文本文件"], menu: ["Asked before", "问过的"], find: ["Find a model", "查找模型"], stopped: ["stopped", "已停止"], cutOff: ["The answer reached the length limit of the model.", "回答达到了模型的长度上限。"], sees: ["sees pictures", "能看图"],
};
const TOOLS = { web_search: ["Searched the web", "搜索网页"], read_page: ["Read a page", "读网页"], run_code: ["Ran code", "运行代码"], search_files: ["Searched your files", "查找文件"] };
export const toolName = (name) => TOOLS[name]?.[chinese() ? 1 : 0] ?? name;
const chinese = () => (settings.language || navigator.language).startsWith("zh");
export const t = (key) => words[key][chinese() ? 1 : 0];
export const pick = (pair) => pair[chinese() ? 1 : 0];
export const languageCode = () => (chinese() ? "zh" : "en");
export const examples = () => chinese()
  ? [["查", "今天人工智能领域有什么大新闻？附上来源"], ["读", "读一下 en.wikipedia.org/wiki/Luddite，用三句话讲给我听"], ["算", "每月存 3000 元，年利率 2.5%，十年后有多少？"], ["写", "用一个 HTML 文件写一个能玩的贪吃蛇"]]
  : [["Find", "What happened in AI today? Name your sources"], ["Read", "Read en.wikipedia.org/wiki/Luddite and tell me in three sentences"], ["Calculate", "I save 300 a month at 2.5% a year. How much is it after ten years?"], ["Write", "Write a playable snake game in one HTML file"]];
