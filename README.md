# 酷我音乐 Loon 插件

远程订阅插件：网页面板登录 + 定时任务。

## 安装

在 Loon 插件页添加订阅：

```
https://raw.githubusercontent.com/F1215128231/kuwo-loon/main/kuwo.plugin
```

## 使用

1. 安装插件后，在浏览器打开 http://360.com/kuwo 登录酷我账号（需开启 MITM 并信任证书）。
2. 任务脚本按插件参数里的 cron 频率自动运行（默认每小时整点），23 点发送当日汇总。
3. 参数：手机号（预填）、OCR Key、每次通知开关、任务频率，均可在插件设置里改。

账号 cookie 保存在 Loon 本地，不经过本仓库。
