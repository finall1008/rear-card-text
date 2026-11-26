# 大字看板（rear-card-text）

小米背屏卡片桥（RearCardBridge API 2）模块：

- 在设置页输入任意文案并选择/自定义字体颜色，带背屏实时预览（含左侧双摄遮挡与右侧圆角）。
- 在背屏纯黑底上以尽可能大的粗体显示文案，自动平衡换行以尽量撑满可视区域，并避开左侧摄像头与右侧圆角。
- 支持息屏常显（AOD）首帧同步快照。

## 构建与测试

```sh
node --test tests/renderer.test.mjs
node scripts/build.mjs
```

构建产物位于 `dist/rear-card-text-<version>.zip`。
