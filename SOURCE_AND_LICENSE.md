# 来源、筛选与许可证

## GitHub 资源筛选说明

GitHub 没有统一的“下载量”公开排行，因此这里以 Star 数、Fork 数、功能匹配度和可运行性共同判断受欢迎程度。检索时间为 2026-12-03。

| 项目 | 约 Star | 用途判断 |
| --- | ---: | --- |
| [moleculemmeng020425/christmas-tree](https://github.com/moleculemmeng020425/christmas-tree) | 1110 | 高保真 3D 树、照片装饰与手势，最受欢迎的高度匹配项目；视觉思路有参考价值 |
| [collidingScopes/shape-creator-tutorial](https://github.com/collidingScopes/shape-creator-tutorial) | 265 | 最受欢迎的手势控制 Three.js 教学项目之一，但主体不是圣诞树 |
| [Timo8848/gesture-Christmas_tree-3d_with_photo](https://github.com/Timo8848/gesture-Christmas_tree-3d_with_photo) | 102 | 唯一同时完整覆盖“照片上传、粒子圣诞树、握拳合拢、张手分开、捏合看照片”的无后端方案 |

最终选择 `Timo8848/gesture-Christmas_tree-3d_with_photo` 作为代码基础，因为它最贴近完整需求、MIT 许可清晰，而且无需 Node.js 或后端即可运行。这个交付版本在此基础上重做了界面、照片相框、手势开启流程、拖拽上传、移动端布局、状态反馈、本地依赖和导出画面。

## 原项目许可

原项目：`Timo8848/gesture-Christmas_tree-3d_with_photo`

```text
MIT License

Copyright (c) 2025 Pan Wang
```

完整 MIT 许可文本见项目根目录 `LICENSE`。原项目 README 保存在 `README.original.md`。

## 第三方运行库

- Three.js 0.160.0：MIT License。许可证见 `vendor/licenses/three-LICENSE.txt`。
- MediaPipe Tasks Vision 0.10.3：Apache License 2.0。说明见 `vendor/licenses/mediapipe-README.md`，许可证见 `vendor/licenses/Apache-2.0.txt`。
- MediaPipe Hand Landmarker 模型：来自 Google MediaPipe Models，随项目本地存放于 `models/hand_landmarker.task`。

## 素材说明

首次打开时挂载的 11 张小相框由程序在浏览器内用 Canvas 动态生成，不包含第三方照片。
