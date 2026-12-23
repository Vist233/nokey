import { settings } from "./store.js";
const words = {
  newChat: ["New chat", "新对话"], services: ["Free services", "免费服务"], settings: ["Settings", "设置"], hello: ["Ask anything. No account, no key.", "直接问，不用注册，不用 key。"],
  start: ["You are using free models through Kilo Gateway, without an account.", "现在通过 Kilo Gateway 匿名使用免费模型。"],
  addKeys: ["Add your own free keys for more and better models", "填入自己的免费 key，用上更多更好的模型"],
  privacy: ["Free services may keep what you write and train on it. Do not send anything private.", "免费服务可能会保存你的内容并用于训练，请不要发送隐私信息。"],
  message: ["Message", "输入消息"], send: ["Send", "发送"], stop: ["Stop", "停止"], attach: ["Attach a picture or text file", "添加图片或文本文件"], auto: ["Auto", "自动"],
  autoText: ["the best free model that answers now", "当前能用的最好的免费模型"], compare: ["Compare", "对比"], one: ["One model", "单个模型"], addModel: ["Add model", "添加模型"], removeModel: ["Remove this model", "移除这个模型"],
  thinking: ["Thinking", "思考中"], thought: ["Thoughts", "思考过程"], copy: ["Copy", "复制"], copied: ["Copied", "已复制"], again: ["Again", "重新生成"], edit: ["Edit", "编辑"], run: ["Run", "运行"], code: ["Code", "代码"],
  busy: ["was busy, took the next one", "忙，已换下一个"], noModel: ["No free model answers right now. Try again in a minute, or add a free key.", "当前没有可用的免费模型。请一分钟后再试，或填入一个免费 key。"], noSight: ["None of the available models can see pictures. Add a Google AI Studio key.", "可用的模型都不能看图。请填入 Google AI Studio 的 key。"],
  servicesText: ["Each key is free. It stays in this browser and goes only to its own service.", "这些 key 都可以免费申请，只保存在这个浏览器里，只发给对应的服务。"], getKey: ["Get a free key", "免费获取 key"], noKeyNeeded: ["No key needed", "不需要 key"], paste: ["Paste the key", "粘贴 key"], works: ["models ready", "个模型可用"], checking: ["Checking…", "检查中…"],
  custom: ["Your own server", "自己的服务"], customText: ["Anything that speaks the OpenAI format and allows calls from a browser, for example Ollama or LM Studio.", "任何兼容 OpenAI 格式、允许浏览器访问的服务，例如 Ollama、LM Studio。"], address: ["Address, for example http://localhost:11434/v1", "地址，例如 http://localhost:11434/v1"], optionalKey: ["Key, if it needs one", "key（可不填）"], save: ["Save", "保存"],
  system: ["Instructions for every chat", "所有对话都遵循的要求"], systemHint: ["For example: answer briefly.", "例如：回答简短一些。"], look: ["Look", "外观"], likeSystem: ["Like the system", "跟随系统"], light: ["Light", "浅色"], dark: ["Dark", "深色"], language: ["Language", "语言"],
  backup: ["Backup", "备份"], exportAll: ["Save all chats to a file", "把全部对话存成文件"], importAll: ["Load chats from a file", "从文件载入对话"], notBackup: ["This is not a nokey backup.", "这不是 nokey 的备份文件。"], close: ["Close", "关闭"], remove: ["Delete", "删除"], removeAsk: ["Delete this chat?", "删除这个对话？"], cancel: ["Cancel", "取消"], download: ["Save as Markdown", "存为 Markdown"],
  tooBig: ["is larger than", "超过了"], notText: ["is not a picture or a text file", "不是图片或文本文件"], menu: ["Chats", "对话列表"], find: ["Find a model", "查找模型"], stopped: ["stopped", "已停止"], cutOff: ["The answer reached the length limit of the model.", "回答达到了模型的长度上限。"], sees: ["sees pictures", "能看图"],
};
const chinese = () => (settings.language || navigator.language).startsWith("zh");
export const t = (key) => words[key][chinese() ? 1 : 0];
export const pick = (pair) => pair[chinese() ? 1 : 0];
export const languageCode = () => (chinese() ? "zh" : "en");
export const examples = () => chinese()
  ? ["用一个 HTML 文件写一个能玩的贪吃蛇", "把这句话翻译成地道的英文：这事儿不急，你先忙", "用小学生能懂的话解释为什么天是蓝的", "帮我列一份周末露营清单"]
  : ["Write a playable snake game in one HTML file", "Explain why the sky is blue to a ten-year-old", "Make this sound friendlier: “Send me the file today.”", "Plan a cheap weekend trip with a packing list"];
