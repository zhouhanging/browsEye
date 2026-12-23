# browsEye

AI 识别浏览器页面，通过键鼠进行操作。

## 本地启动

需要 Node.js 20.10+、npm 和已安装的 Google Chrome。在项目目录执行以下命令。

```sh
npm ci --registry=https://registry.npmjs.org
npm start
```

打开 http://127.0.0.1:4317 ，可通过 PORT 环境变量更改端口。按 Ctrl+C 停止。
所有控制台标签共享同一个临时 Chrome 页面，退出后不保留登录状态。

先点击练习页的姓名框，在控制台下方输入名字，点「输入」再点「回车」。也可以在顶部输入网址。截图仅在操作后更新，页面异步加载时请点「刷新画面」。目前仅控制单个标签页。

## AI 配置

手动模式无需密钥。AI 模式需要支持图片的 Chat Completions 接口。在 zsh 中可这样启动，密钥输入时不回显。

```zsh
read -rs 'OPENAI_API_KEY?API Key: '
export OPENAI_API_KEY
export OPENAI_BASE_URL=https://api.openai.com/v1
export OPENAI_MODEL=gpt-4o-mini
npm start
```

填写任务，点击「识别下一步」。模型收到当前截图和任务，每次仅建议一个动作。核对动作及坐标后确认执行，重复识别直到完成。模型无历史记忆。若确认时截图发生变化（包括动画），建议会失效。不要发送含隐私或密钥的截图。仅访问可信网站，避免操作敏感账户。

## 测试

npm test 启动独立服务（14317 端口）和本地模拟模型，用真实 Chrome 验证界面操作和确认流程，不消耗模型额度。
