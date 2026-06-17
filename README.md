# 摸鱼阅读 (Moyu Reader)

一款 Windows 桌面端透明阅读器，基于 Electron + WebView 实现。支持微信读书网页版，进入阅读页后自动将背景透明化，只保留文字浮于桌面之上。适合在办公室安全"摸鱼"使用。

## 核心功能

- **微信读书网页版** — 内置 WebView 直接访问 weread.qq.com，完整支持登录、书架、阅读
- **智能透明** — 仅在进入阅读页时触发透明：背景/图片/滚动条全部透明，**只保留文字**
- **鼠标移出隐藏** — 鼠标离开窗口自动隐藏（opacity 降至 4%），移入恢复
- **窗口透明度** — 无极调节窗口整体透明度（10%-100%）
- **文本透明度** — 单独控制阅读页文字的透明度
- **配置管理** — 保存/切换多套配置（窗口透明度、文本透明度等）
- **顶栏按钮** — 置顶（图钉图标）、隐藏到后台（减号图标）、设置、退出
- **系统托盘** — 右键菜单控制显示/隐藏/置顶/退出
- **窗口拖拽** — 顶栏区域可拖动，位置和大小自动记忆

## 技术栈

- **Electron** — 桌面壳（透明窗口、无边框、系统托盘）
- **原生 WebView** — 加载微信读书
- **CSS 注入** — 阅读页自动注入透明样式
- **electron-builder** — 打包为 Windows .exe

## 快速开始

```bash
# 安装依赖（国内建议设置镜像）
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install

# 启动
npm start

# 打包免安装版
npm run build:portable
```

## 项目结构

```
moyu-reader/
├── main.js              # Electron 主进程
├── preload.js           # IPC 安全桥梁
├── renderer/
│   ├── index.html       # 顶栏 + WebView + 设置面板
│   ├── style.css        # 全部样式
│   └── renderer.js      # 阅读页检测 + CSS 注入 + 配置管理
├── inject/
│   └── weread.css       # CSS 注入参考
├── assets/
│   └── icon.png         # 应用图标（世界树）
└── electron-builder.yml # 打包配置
```

## 许可证

MIT
