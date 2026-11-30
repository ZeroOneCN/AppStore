# 应用仓库 Android 客户端

个人自建应用仓库的 Flutter 客户端，参考小米应用商店（miuistore）的结构组织界面、按 Apple 设计规范（getdesign.md/apple）落地视觉：底部五标签（推荐 / 排行 / 分类 / 更新 / 我的），推荐页提供焦点轮播、精品推荐与热门榜单，另有独立搜索页、分区与分类浏览；同时支持断点续传下载、SHA-256 校验、安装引导与更新检测。

默认连接云端 `https://apps.01iot.top`，可在「我的」页改为其他自建服务地址，或用 `--dart-define=APPSTORE_BASE_URL=...` 覆盖。

## 发布签名

`android/key.properties` 与 `android/app/appstore-release.jks` 随仓库提交，release 构建固定使用该证书，任意机器产出的安装包签名一致，支持覆盖升级。若仓库改为公开，请撤销该放行并改用 CI 机密注入。

## 页面结构

| 页面 | 内容 |
|---|---|
| 推荐 | 搜索入口、分区切换、焦点轮播、快捷入口、精品推荐、热门榜单、最近更新 |
| 排行 | 热门下载 / 最新上架 / 全部应用三个榜单，前三名金银铜配色 |
| 分类 | 分区列表与分类宫格，点击进入分类应用列表并支持排序 |
| 更新 | 商店自身与仓库内已安装应用的更新检测、全部更新 |
| 我的 | 更新入口、服务端地址、安装权限与版本信息 |

## 运行

```bash
flutter pub get
flutter run --dart-define=APPSTORE_BASE_URL=http://10.0.2.2:3000
```

Android 模拟器访问宿主机使用 `10.0.2.2`；真机调试时在「我的」页填写局域网地址（如 `http://192.168.1.10:3000`）。

## 校验

```bash
flutter analyze
flutter test
flutter build apk --debug
```
