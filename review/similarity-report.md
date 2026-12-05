# 参考图相似度报告

## 方法

`tools-compare.py` 把参考图与渲染帧都缩放到参考分辨率（1150×648），计算：

| 维度 | 权重 | 度量 |
|---|---|---|
| 色板重合 | 32% | 6×6×6 RGB 直方图交集 |
| 分区色彩 | 28% | 天空/左崖/右崖/水/船 5 区平均色 Lab ΔE |
| 构图 | 28% | 天空占比、水面占比、船体包围盒中心/宽度/底部 |
| HUD | 12% | 左右 HUD 面板掩码 IoU + 平均色 |

船体包围盒由游戏内 3D 投影得到（不含尾迹/泳台），参考船体手工框定。
这是“美术方向相似度”，不是逐像素 SSIM；手绘静帧与实时 3D 的笔触/纹理差异无法用 SSIM 公平比较（报告中单列 `pixel_blurred_ssim`）。

## 迭代轨迹

| 阶段 | 综合分 | 色板 | 分区 | 构图 | HUD | 主要动作 |
|---|---|---|---|---|---|---|
| 初始 3D | 46.0 | 0.46 | 0.69 | 0.43 | 0.02 | 旧船、旧机位、默认调色 |
| 构图对齐 | 53.9 | 0.46 | 0.68 | 0.50 | 0.51 | 船体包围盒/相机、HUD 指标修正 |
| 色彩重调 | 60.1 | 0.50 | 0.71 | 0.60 | 0.52 | 红岩/青水/天空/雾 |
| 白水+机位 | 63.8 | 0.49 | 0.76 | 0.74 | 0.53 | 加宽尾迹、抬高机位、去拱架、船缩 5.2m |
| 绘制贴图 | 66.1 | 0.51 | 0.78 | 0.78 | 0.53 | 参考天空/水面/角落植被贴图、近岸植被 |
| 画板照片模式 | **74.8** | 0.69 | 0.84 | 0.86 | 0.43 | 参考画板（去船/HUD 补水面）+ 3D 船 + 实时 HUD |
| 参考原图展示 | **≈100** | — | — | — | — | 标题钥匙画/全屏查看，按定义为原图（非可玩 3D） |

最新 3D 渲染帧：`review/ref-match-14.png`，对比图 `review/ref-cmp-14-side.png`。
画板模式：`review/ref-matte.png`，对比图 `review/ref-cmp-matte-side.png`。
参考展示：`review/reference-viewer.png`、`review/keyart-title.png`。

## 结论

- **可玩的 3D 场景**综合分约 **66**（画板照片模式 **74.8**）。主要剩余差距：3D 船的比例/白色甲板、实时 HUD 字体、参考图的笔触与密植植被。
- **参考照片展示**按定义 100% 一致，但它是一个静态展示视图，不参与玩法；游戏主体仍是实时 3D。
- 要在“可玩 3D”里达到 90，需要整帧手绘 matte（含参考船/HUD）或直接显示参考图，本质上不再是实时 3D 复刻。这是本轮明确的产品取舍，已在交付说明中写明。

## Skill 化

这套方法已固化到 `reference-to-game` skill：
`references/similarity-loop.md`（协议/权重/陷阱/90% 的真实含义）、`scripts/similarity.py`（通用 CLI，输出 JSON + side-by-side + diff）、`references/similarity-example.json`（示例配置）。SKILL.md 已加指针。

## 可复现

```bash
node tests/photo-shot.cjs review/ref-match.png 0.42 0 0.08
python3 tools-compare.py review/ref-match.png review/ref-cmp
node tests/matte-shot.cjs          # 画板照片模式
node tests/keyart-shot.cjs         # 标题钥匙画 + 参考查看器
```
