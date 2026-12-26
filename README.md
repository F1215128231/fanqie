# Loon 插件仓库

## 酷我音乐签到（kuwo/）

远程订阅插件：网页面板登录 + 定时任务。

在 Loon 插件页添加订阅：

```
https://raw.githubusercontent.com/F1215128231/kuwo-loon/main/kuwo/kuwo.plugin
```

使用：

1. 安装插件后，在浏览器打开 http://360.com/kuwo 登录酷我账号（需开启 MITM 并信任证书）。
2. 任务脚本按插件参数里的 cron 频率自动运行（默认每小时整点），23 点发送当日汇总。
3. 参数：手机号（预填）、OCR Key、每次通知开关、任务频率，均可在插件设置里改。

账号 cookie 保存在 Loon 本地，不经过本仓库。

## 本机开发服务回环（loopback/）

为本机开发工具提供 LocalDevVPN 的 IPv4 回环机制：将发往 10.7.0.1 的数据包收进 TUN 并反射回本机，不走代理。需要 Loon 3.5.3（Build 1007）以上。

在 Loon 插件页添加订阅：

```
https://raw.githubusercontent.com/F1215128231/kuwo-loon/main/loopback/LocalDeviceLoopback.plugin
```

启用后将开发工具的目标地址设置为 10.7.0.1。
