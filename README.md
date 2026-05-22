# 观鸟记录转eBird - Chrome/Edge 插件

## 功能

将中国观鸟记录中心 (birdreport.cn) 的定点记数据一键转换为 eBird 上传 CSV 格式。

## 安装方法

### Chrome 浏览器
1. 打开 `chrome://extensions/`
2. 开启右上角「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择 `birdreport-to-ebird` 文件夹

### Edge 浏览器
1. 打开 `edge://extensions/`
2. 开启左下角「开发人员模式」
3. 点击「加载扩展」
4. 选择 `birdreport-to-ebird` 文件夹

## 使用方法

1. 打开中国观鸟记录中心的**定点记详情页**（如 `https://www.birdreport.cn/home/activity/...`）
2. 点击浏览器工具栏中的插件图标 🐦
3. 点击「从当前页面提取数据」按钮
4. 检查并编辑提取的数据（观测信息、鸟种数量等）
5. 点击「下载 eBird CSV」生成 CSV 文件
6. 在 eBird 网站上传该 CSV 文件

## 注意事项

- 如果提取失败，请**刷新页面**后重试
- 鸟种数量默认为 1，请根据实际情况修改
- 省份缩写会根据地点名称自动推断，请核实
- 生成的 CSV 包含 BOM 头，确保中文在 eBird 中正确显示

## 文件结构

```
birdreport-to-ebird/
├── manifest.json        # 插件配置 (Manifest V3)
├── content/
│   └── content.js       # 内容脚本 - 页面数据提取
├── popup/
│   ├── popup.html       # 弹出界面
│   ├── popup.css        # 样式
│   └── popup.js         # 交互逻辑 & CSV 生成
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```
