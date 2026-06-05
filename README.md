# 秒聘 - AI 招聘助手

一个基于 AI 的智能招聘助手，通过引导式对话收集招聘需求，智能生成匹配的候选人简历。

## 功能

- **引导式需求采集**：通过对话逐步收集岗位、城市、薪资、经验、技能等招聘需求
- **AI 智能生成候选人**：根据招聘需求实时生成高度匹配的候选人简历
- **候选人管理**：查看候选人详情、发送邀约

## 技术栈

- 前端：原生 HTML + CSS + JavaScript
- 后端：Node.js
- AI：DeepSeek V3（通过硅基流动 API）

## 快速开始

1. 克隆仓库
2. 在 `server.js` 中配置你的 API Key（硅基流动或 OpenAI 兼容接口）
3. 启动服务：

```bash
node server.js
```

4. 打开浏览器访问 `http://localhost:3456`

## 配置

在 `server.js` 中修改以下配置：

```js
const API_KEY = '你的 API Key';
const API_BASE = 'https://api.siliconflow.cn/v1'; // API 地址
const PORT = 3456; // 服务端口
```
