// 百度贴吧获取 Cookie (开关开启时访问 tieba.baidu.com 自动抓取)
const cookieVal = ($request.headers['Cookie'] || $request.headers['cookie'] || '')
if (cookieVal.indexOf('BDUSS') > 0) {
  const ok = $persistentStore.write(cookieVal, 'chavy_cookie_tieba')
  $notification.post('百度贴吧签到', ok ? '获取 Cookie 成功' : '获取 Cookie 失败', ok ? '可以关掉插件里的获取 Cookie 开关了' : '保存失败, 请重试')
} else {
  $notification.post('百度贴吧签到', '获取 Cookie 失败', '请确保在已登录状态下访问贴吧')
}
$done({})
