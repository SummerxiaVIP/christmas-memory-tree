# 与你，共此圣诞

一棵可以放入自己的照片、通过手势合拢和分开的 3D 粒子圣诞树。项目是纯前端网页，照片只在当前浏览器中处理，不会上传。

## 在线打开

直接访问：

<https://summerxiavip.github.io/christmas-memory-tree/>

电脑和手机浏览器均可打开。点击“开启手势识别”时需要允许摄像头权限。

## 直接开始

1. 保持整个 `圣诞照片树` 文件夹完整。
2. 双击 `启动.bat`。
3. 浏览器打开后，点击右上角“加入照片”。
4. 点击左侧“开启手势识别”，并允许摄像头权限。

不要直接双击 `index.html`。项目使用 ES Modules，而且摄像头需要 `localhost` 安全上下文，必须通过本地服务器打开。

如果电脑没有 Python，也可以在文件夹中运行任意静态服务器，例如：

```bash
python -m http.server 8000
```

然后访问 `http://127.0.0.1:8000/`。

## 操作

| 操作 | 效果 |
| --- | --- |
| 握拳 | 星光与照片合拢成圣诞树 |
| 张开手掌 | 圣诞树散成记忆星云 |
| 拇指和食指捏合 | 随机靠近一张照片 |
| 点击“合拢 / 分开” | 没有摄像头时手动切换形态 |
| `T` / `S` | 键盘切换合拢 / 分开 |
| 拖动 / 滚轮 | 旋转视角 / 缩放 |
| `H` | 隐藏界面，方便截图或录屏 |
| `D` | 显示手势识别调试数值 |

## 照片与隐私

- 支持 PNG、JPEG、WebP、AVIF 等在浏览器可解码的图片。
- 最多同时挂载 36 张照片。
- 大图会在浏览器内自动降采样，避免占用过多显存。
- 所有照片处理都在本机浏览器里完成，没有后端、没有上传接口。

## 可调整参数

主要视觉和手势设置集中在 `js/config.js`：

- `quality`：粒子、金尘和飘雪数量。
- `particles.treeHeight` / `treeRadius`：树的尺寸。
- `photos.maxCount`：照片数量上限。
- `gestures`：握拳、张手、捏合识别阈值。

如果手势太容易或太难触发，优先调整：

- `fistExtensionRatio`：越小，握拳判定越严格。
- `openExtensionRatio`：越大，张手判定越严格。
- `pinchRatio`：越小，捏合判定越严格。

## 兼容性

- 推荐最新版 Chrome 或 Edge。
- 手势功能需要摄像头，并需要浏览器允许摄像头权限。
- Three.js、MediaPipe WASM 和手势模型都已随项目本地打包；启动后不依赖 CDN。
- 如果摄像头不可用，按钮、键盘和鼠标操作仍然完整可用。

## 来源

本版本基于以下 MIT 开源项目的交互与粒子系统进行二次设计和适配：

[Timo8848/gesture-Christmas_tree-3d_with_photo](https://github.com/Timo8848/gesture-Christmas_tree-3d_with_photo)

资源筛选过程、第三方许可证与原始版权声明见 [SOURCE_AND_LICENSE.md](SOURCE_AND_LICENSE.md) 和 [LICENSE](LICENSE)。
