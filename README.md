# browsEye

按表单脚本执行的本地视觉自动化引擎。使用独立 Chrome 会话、截图、OpenCV 和键盘输入。目标页不读 DOM，不调用模型，不按坐标点击。可通过命令行、网页测试台或桌面端操作，无需 API Key。

适配新组件请先阅读 [Agent UI 识别调试手册](docs/agent-ui-debug.md)。

## 本地可视化测试台

安装下文 Python 和 Naive UI 依赖后，在项目根目录运行 `.venv/bin/python -m browseye.lab`，打开 [本地测试台](http://127.0.0.1:4317)。启动时自动运行一次常规选择。可切换远程搜索与采购申请场景并点击「运行测试」，点击右侧步骤、拖动进度条或点击「回放」查看稳定帧。测试台按预期状态判断是否通过，同名拒选等场景应主动停止。测试仅在本机运行，只保留最近一次会话的观察帧，Ctrl+C 停止。

## 采购申请测试

从 [Naive UI 表单脚本](examples/naive/application.yaml) 开始。使用本机 Chrome 执行，只有脚本登记的本地 application-demo 入口可以使用本阶段的原生能力。示例无外部上传，不会提交采购申请。

1. 主窗口用可见标签和聚焦按钮文字确认「供应商」入口，再登记 popup 事件并按 Enter。
2. 核对窗口来源和子页标记，在新窗口通过 Naive UI 的 RemoteSelect 选择公司。失焦校验后确认「确认回填」按钮有可见焦点。
3. 按 Enter 后回到原窗口，重新校验页面标记和回填文字。取消或结果不一致时停止，不进入附件字段。
4. 视觉核对「合同附件」按钮。先监听文件选择请求，再按 Enter。通过 FileChooser 交付 [contract.txt](examples/naive/attachments/contract.txt)，测试页读取内容并模拟回执。
5. 核对附件名称、状态边框和明确的上传成功提示，再复查供应商和附件字段。SUCCESS 仅表示上述可见条件满足。

安装下文 Python 和 Naive UI 示例依赖后运行。

```sh
.venv/bin/python -m browseye --plan examples/naive/application.yaml --case application --record runs/purchase-demo
.venv/bin/python -m browseye.replay runs/purchase-demo
.venv/bin/python -m unittest discover -s tests -p test_application.py -v
```

| 场景 | 预期结果 | 禁止发生的操作 |
| --- | --- | --- |
| application | SUCCESS | 向远程站点提交数据 |
| popup-cancel | VALUE_MISMATCH | 空回填后继续交付附件 |
| wrong-return | VALUE_MISMATCH | 接受错误供应商 |
| upload-reject | VALIDATION_FAILED | 把文件交付当作校验通过 |
| no-receipt | UNRECOGNIZED | 只根据文件名、成功色判定业务完成 |
| no-chooser | TIMEOUT | 盲发系统按键或重复点击 |

当前只支持一级子窗口与单文件。附件数据使用演示目录内的普通文件名，禁止目录穿越、绝对路径、符号链接和缺失文件。原生事件用于路由，网页字段仍通过视觉判断。离线回放重算已记录的字段观察，无法验证原生事件或重放操作副作用。变更交互逻辑后要重新运行浏览器集成测试。

## Electron 桌面入口

桌面端默认打开虚拟浏览器首页。输入 HTTP 或 HTTPS 地址并回车，Electron 的 WebContentsView 直接渲染网页。普通域名默认使用 HTTPS，本机 localhost 和 127.0.0.1 默认使用 HTTP。按 Command+L 或 Ctrl+L 聚焦地址栏，工具栏支持前进、后退、刷新和返回首页。

浏览器使用内存会话，退出后不保存登录状态。当前支持单页浏览，普通新窗口链接在当前页打开，下载和额外设备权限默认关闭。右上角「测试台」按需启动独立的 Python 服务，点击「返回浏览器」恢复原页面。测试台的脚本仍在独立 Chrome 中执行，尚未直接驱动地址栏所打开的页面。当前为源码运行方式，尚未打包为独立安装程序。

手动浏览仅需要 Node.js 22.12 以上版本和桌面依赖。测试台和完整测试另需 Python 虚拟环境、Chrome 与 Naive UI 依赖。首次启动需要下载 Electron 二进制文件。

```sh
npm ci --prefix desktop --registry=https://registry.npmjs.org
npm start --prefix desktop
# 单独运行桌面集成测试，检查跳转、历史、隔离、测试台回放及页面保留
npm test --prefix desktop
```

## 快速验证

本机已配置 .venv。新环境建议 Python 3.12、Google Chrome 和中文字体。在项目根目录运行。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m browseye
```

默认使用 [表单脚本](examples/form.yaml) 与 [示例数据](examples/data.yaml)，启动无头浏览器，在本地模拟异步搜索页查找「杭州研发中心」，跳过带后缀的选项，按 Enter 确认、Tab 失焦、等待校验并复查。成功打印 SUCCESS 并退出，不提交表单。失败返回非零退出码。

```sh
# Agent 获取技能、可用风格和协议
.venv/bin/python -m browseye --catalog
# 仅检查脚本和数据
.venv/bin/python -m browseye --check --plan examples/form.yaml --data examples/data.yaml
# 模拟第一次为空，再用短关键词搜索
.venv/bin/python -m browseye --case retry
# 预期返回 VALIDATION_FAILED
.venv/bin/python -m browseye --case reject
# 仅在演示页录制，目录必须是新目录，请使用虚构数据
.venv/bin/python -m browseye --record runs/sample
.venv/bin/python -m browseye.replay runs/sample
# 首次运行完整测试前，安装两套演示页面的本地组件依赖
npm ci --prefix examples/naive --ignore-scripts --registry=https://registry.npmjs.org
npm ci --prefix examples/element --ignore-scripts --registry=https://registry.npmjs.org
# 运行浏览器集成测试和协议检查
.venv/bin/python -m unittest discover -s tests -v
```

## 架构与扩展

- [设计文档](docs/design.md) 描述长期设计。[实际协议](docs/schema.yaml) 限定当前支持的子集。未知字段、坐标参数、未注册的技能、错误依赖和提交请求会被拒绝。
- [内核](browseye/kernel.py) 分离目标页和字形参考页，仅在独立参考页渲染文字。通过键盘按键和文本插入输入数据。采集稳定帧时对比画面变化。
- [视觉引擎](browseye/vision.py) 按风格提取边框和焦点，识别上方字段标签及邻近面板。逐扫描行估计背景，通过水平投影和高亮颜色分割候选行，比较完整字形及最弱局部重合度。
- [技能](browseye/skills.py) 提供 TextInput、RemoteSelect、WindowSelect 和 FileUpload。扩展技能时同步更新注册表、协议和测试。搜索词可以改变，匹配目标始终不变。仅明确空结果或遍历无匹配时尝试下一关键词。
- [执行器](browseye/engine.py) 校验数据、按声明顺序执行、失焦后验证并复查全部字段。初始焦点须由页面提供，Tab 须能到达下一个字段。字段必须能在同一视口复查。
- [风格](profiles/) 可通过 extends 继承。示例两种主题分别定义字体、边框、高亮、等待时间和状态色。新页面应先采集脱敏样本并校准，特别是焦点、标签、错误和成功信号。
- [轨迹](browseye/trace.py) 默认仅驻留内存。演示录制包含真实像素和目标字形，保存在忽略提交的 runs 目录。[回放](browseye/replay.py) 离线重算已有观察，不推演未知动作。

## 验证范围

测试页面使用定时器模拟搜索响应，包含近似字、同名、默认高亮、深浅主题、延迟、空列表、重试、失焦拒绝、清空和多字段依赖。当前识别器要求明确的状态色、可见完整标签和不滚动的单行选项列表。截图稳定不能证明服务端响应的先后顺序。仅在已验证键盘行为的测试页面运行，网页自身的 Enter 行为可能触发提交。

尚未覆盖虚拟滚动、树形多选、真实业务系统主题、自动学习和脚本生成。旧原型存放于 legacy，独立于 Python 执行路径。

## Naive UI 远程搜索验证

[Naive UI 示例](examples/naive/index.html) 使用 Vue 3 和 Naive UI 2.42.0 的 NSelect，开启 filterable 和 remote。下拉、焦点、搜索事件、键盘选项切换和确认均由组件处理。页面本地模拟异步返回、空状态文案和失焦后的业务校验，文件可离线打开。

从项目根目录运行以下命令。只测试 Naive UI 时无需安装 Element Plus。

```sh
npm ci --prefix examples/naive --ignore-scripts --registry=https://registry.npmjs.org
.venv/bin/python -m browseye --plan examples/naive/form.yaml
.venv/bin/python -m browseye --plan examples/naive/form.yaml --case slow --width 740 --record runs/naive-sample
.venv/bin/python -m browseye.replay runs/naive-sample
.venv/bin/python -m unittest discover -s tests -p test_naive.py -v
```

[表单脚本](examples/naive/form.yaml) 沿用 RemoteSelect 技能。[Naive UI 配置](profiles/naive.yaml) 使用 closedFocus 和 focus 区分展开前后的可见焦点样式。openKey 指定先按方向键展开，确认出现独立下拉面板后再输入。第一行可能已经处于活动状态，输入后先检查高亮再决定下一步。面板和输入框均为白色，检测时排除与输入框重叠的区域。

| --case 参数 | 场景 | 预期 |
| --- | --- | --- |
| normal | 前两项有额外后缀，第三项完整匹配 | SUCCESS |
| first | 第一项直接匹配，只在展开时按一次下方向键 | SUCCESS |
| duplicate | 存在完全同名项，不能按回车 | UNRECOGNIZED |
| empty | 两次搜索均为空，不能按回车 | EMPTY_RESULT |
| retry | 第一次为空，短关键词搜索后仍按完整名称核对 | SUCCESS |
| slow | 结果延迟返回，等待动画和候选项稳定 | SUCCESS |
| reject | 回车后有完整回显，但失焦后显示校验失败 | VALIDATION_FAILED |

当前配置以浅色主题、灰色页面背景、白色浮层和可同时显示全部候选的短列表为前提。尚未验证长列表虚拟滚动、深色 Naive UI 主题或生产接口。

## Element Plus 远程搜索验证

[第二套演示](examples/element/index.html) 使用 Vue 3 和 Element Plus 2.9.11 的实际 el-select，启用 filterable 和 remote。组件自身负责防抖、弹层、选中和键盘交互。候选数据、加载延迟以及失焦后展示的校验提示由测试页面模拟。依赖锁定在 examples/element/package-lock.json，安装后可离线运行。

单独验证 Element Plus 可执行以下命令。

```sh
npm ci --prefix examples/element --ignore-scripts --registry=https://registry.npmjs.org
.venv/bin/python -m browseye --plan examples/element/form.yaml --record runs/element-sample
.venv/bin/python -m browseye.replay runs/element-sample
.venv/bin/python -m unittest discover -s tests -v
```

录制目录须为新目录。替换第一条演示命令中的录制参数为下表的场景参数，可逐项检查状态。标记为拒绝、无法识别和无结果的场景按预期返回非零退出码。

| 场景参数 | 期望结果 | 关注点 |
| --- | --- | --- |
| 默认 | SUCCESS | 跳过两个带后缀的选项，确认第三项，识别失焦后的成功文字 |
| --case slow | SUCCESS | 加载时保留等待状态，结果出现后再遍历 |
| --case empty | EMPTY_RESULT | 完整查询和短词均为空，不按方向键或回车 |
| --case duplicate | UNRECOGNIZED | 两个全等标签，不执行确认 |
| --case reject | VALIDATION_FAILED | 已选值保留，但失焦后出现拒绝提示 |

[适配配置](profiles/element.yaml) 将普通标签、选项和校验反馈的字形与弹层空状态、加载状态的字形分开。textLevel 表示文字灰度，搭配当前扫描行的背景灰度确定二值化阈值。细圆角边框先膨胀以连接断点，再扣除膨胀余量寻找相邻标签。状态模板由独立参考页渲染，录制时随配置保存，离线回放无需加载组件。

本配置针对演示页的语言、字号、颜色、标签位置和提示文字校准。页面加载后需已聚焦，失焦后成功提示应紧邻字段下方。更换站点时应重新验证这些条件，尤其是单个搜索词返回的候选能否全部同时显示。尚未覆盖隐藏在滚动区域内的同名项。
