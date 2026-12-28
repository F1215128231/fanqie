// 捕获酷我 App 请求中的设备标识 appUid/q36，存本地供兑换脚本使用
try {
    const url = $request.url || "";
    const get = (k) => {
        const m = url.match(new RegExp("[?&]" + k + "=([^&]+)"));
        return m ? decodeURIComponent(m[1]) : "";
    };
    const appUid = get("appUid");
    const q36 = get("q36");
    if (appUid && q36) {
        const val = JSON.stringify({ appUid, q36 });
        if ($persistentStore.read("kuwo_device_id") !== val) {
            $persistentStore.write(val, "kuwo_device_id");
            $notification.post("酷我音乐", "设备标识已捕获", "之后自动兑换会带上设备标识");
        }
    }
} catch (e) {}
$done({});
