/*
loon本地脚本 kuwo_task2.js
修复：汇总今日获得金币计算错误，同一天多次运行不会重复累加收益
task_local定时运行，不需要mitm，不需要rewrite
argument支持 notify=1 每次通知 notify=0 关闭每次通知，仅23点汇总
*/
const $ = new Env("酷我音乐-任务");
const ARGS = (() => {
    let args = { notify: "1" };
    let input = $argument || "";
    if (!input) return args;
    if (typeof input === "object") {
        args.notify = input.notify !== undefined ? ((input.notify === true || input.notify === "true" || input.notify === "1") ? "1" : "0") : "1";
        if (input.mode) args.mode = String(input.mode);
        if (input.exchange_success_notify !== undefined || input.exchange_fail_notify !== undefined) { args.mode = "exchange"; args.successNotify = (input.exchange_success_notify === true || input.exchange_success_notify === "true" || input.exchange_success_notify === "1") ? "1" : "0"; args.failNotify = (input.exchange_fail_notify === true || input.exchange_fail_notify === "true" || input.exchange_fail_notify === "1") ? "1" : "0"; }
    } else {
        let str = String(input).trim();
        if (str.includes("=")) {
            str.split(/&|,/).forEach(item => {
                let [k, v] = item.split("=");
                if(k&&v) args[k.trim()] = decodeURIComponent(v.trim());
            })
            args.notify = (args.notify === "true" || args.notify === "1") ? "1" : "0";
        }
    }
    return args;
})();
// 获取北京时间 YYYY‑MM‑DD
function getLocalDateStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
const BUSINESS_CONSTANTS = {
    MIN_SCORE_FOR_CONVERT: 50000,
    SURPRISE_MAX_RUN_COUNT: 6,
    VIDEO_TASK_COUNT: 5,
    LOTTERY_VIDEO_COUNT: 3,
    LAST_RUN_HOUR: 23,
    SCORE_TO_YUAN_RATIO: 10000
};
const isLastRun = (() => {
    const now = new Date();
    const hour = now.getHours();
    return hour === BUSINESS_CONSTANTS.LAST_RUN_HOUR;
})();
const STATS_KEY = "kuwo_daily_stats";
const DAY_BASE_SCORE_PREFIX = "kuwo_daybase_";
// 获取每日统计容器
function getDailyStats() {
    const today = getLocalDateStr();
    let stats = {};
    try { stats = JSON.parse($.getdata(STATS_KEY) || "{}"); } catch (e) { stats = {}; }
    if (stats.date !== today) {
        stats = { date: today, runCount: 0, accounts: {} };
    }
    return stats;
}
function saveDailyStats(stats) {
    $.setdata(JSON.stringify(stats), STATS_KEY);
}
// 获取账号当日零点基准积分；日期切换自动重置
function getDayBaseScore(accountId) {
    const today = getLocalDateStr();
    const storeKey = DAY_BASE_SCORE_PREFIX + accountId;
    let raw = $.getdata(storeKey);
    if (!raw) return null;
    try {
        const obj = JSON.parse(raw);
        // 日期不一样，基准失效返回null
        if (obj.date !== today) return null;
        return Number(obj.score);
    } catch (e) {
        return null;
    }
}
// 设置账号当日基准积分
function setDayBaseScore(accountId, scoreVal) {
    const today = getLocalDateStr();
    const storeKey = DAY_BASE_SCORE_PREFIX + accountId;
    $.setdata(JSON.stringify({ date: today, score: scoreVal }), storeKey);
}
const CONFIG = {
    KEY: "cookie_kuwo_v2",
    NOTIFY: ARGS.notify || "1"
};
const kw_headers = {
    'Origin': `https://h5app.kuwo.cn`,
    'Host': `integralapi.kuwo.cn`,
    'User-Agent': `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KWMusic/12.2.8.0 DeviceModel/iPhone18,2 NetType/WWAN kuwopage`,
    'Referer': `https://h5app.kuwo.cn/apps/earning-sign/goods_detail.html?id=161&exchangeType=svip`,
    'Accept-Language': `zh-CN,zh-Hans;q=0.9`
};
let notifyMsg = [];
let surpriseState = new Map();
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
    await runCron();
    $.done();
})();
async function runCron() {
    $.log("酷我音乐");
    let rawData = $.getdata(CONFIG.KEY);
    if (!rawData) {
        if (CONFIG.NOTIFY === "1" || isLastRun) {
            $.msg("酷我音乐任务", "", "❌未检测到账号，请先运行登录脚本 http://360.com/kuwo");
        }
        return;
    }
    let accountArr = [];
    try {
        let p = JSON.parse(rawData);
        if (Array.isArray(p)) accountArr = p;
        else if (p && typeof p === 'object') accountArr = [p];
    } catch (e) {
        accountArr = rawData.split(/[&]/).filter(x => x.includes('@'));
    }
    accountArr = accountArr.filter(x => {
        if (typeof x === 'string') return x.includes('@');
        return x && x.userid;
    });
    
    if (ARGS.mode === "exchange") {
        for (let i = 0; i < accountArr.length; i++) {
            let ID = accountArr[i];
            if (typeof ID === 'object') ID = `${ID.userid}@${ID.sid || ID.websid}`;
            if (!ID.includes('@')) continue;
            const nickname = await getNickname(ID);
            const displayName = nickname || `用户${i + 1}`;
            const asset = await getAsset(ID, true);
            const score = asset?.data?.remainScore ?? 0;
            $.log(`当前金币 ${score}`);
            if (score >= BUSINESS_CONSTANTS.MIN_SCORE_FOR_CONVERT) {
                const res = await Convert(ID);
                if (res.ok) {
                    const after = await getAsset(ID, true);
                    const remain = after?.data?.remainScore ?? (score - 49999);
                    let expire = "";
                    try {
                        const [uid, sid] = ID.split('@');
                        let h = JSON.parse(JSON.stringify(kw_headers)); h["Host"] = "vip1.kuwo.cn";
                        const resp = await $.http.get({ url: `http://vip1.kuwo.cn/vip/v2/user/vip?op=ui&uid=${uid}&sid=${sid}&signver=new`, headers: h });
                        const vip = JSON.parse(resp.body).data || {};
                        let t = Number(vip.svipExpire || 0);
                        if (t) { if (t < 1e12) t *= 1000; const d = new Date(t); expire = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
                    } catch (e) { }
                    if (ARGS.successNotify !== "0") $.msg("酷我音乐", "🎉兑换成功", `已兑换7天超级会员 · 剩余金币${remain}${expire ? `\n会员到期${expire}` : ""}`);
                } else {
                    if (ARGS.failNotify === "1") $.msg("酷我音乐", "兑换失败", `${res.reason} · 当前金币${score}`);
                }
            } else {
                $.log("兑换结果 金币不足");
                if (ARGS.failNotify === "1") $.msg("酷我音乐", "兑换失败", `金币不足 · 当前金币${score}，还差${BUSINESS_CONSTANTS.MIN_SCORE_FOR_CONVERT - score}`);
            }
        }
        return;
    }
    let dailyStats = getDailyStats();
    dailyStats.runCount++;
    for (let i = 0; i < accountArr.length; i++) {
        let ID = accountArr[i];
        if (typeof ID === 'object') ID = `${ID.userid}@${ID.sid || ID.websid}`;
        if (!ID.includes('@')) continue;
        if (!dailyStats.accounts[ID]) {
            dailyStats.accounts[ID] = { name: "", goldEarned: 0, taskCount: 0, dayFinalScore: 0 };
        }
        try {
            const nickname = await getNickname(ID);
            const displayName = nickname || `用户${i + 1}`;
            dailyStats.accounts[ID].name = displayName;
            notifyMsg = [`👤账号:${displayName}`];
            $.log(`🚀[${displayName}]开始执行任务`);
            if (nickname == null) {
                notifyMsg.push("⚠️Cookie可能失效，请重新登录");
            } else {
                await executeTasks(ID, displayName, dailyStats);
            }
            if (CONFIG.NOTIFY === "1") {
                $.msg("酷我音乐",  "", notifyMsg.join("\n"));
            }
        } catch (err) {
            $.log(`❌账号${i + 1}异常:${err.message}`);
            if (CONFIG.NOTIFY === "1") $.msg("酷我音乐", `账号${i + 1}执行异常`, err.message);
        }
        if (i < accountArr.length - 1) await sleep(3000);
    }
    saveDailyStats(dailyStats);
    //========修复：23点无论notify是0还是1都发送汇总========
    if (isLastRun) {
        sendDailySummary(dailyStats);
    }
}
//========修复：使用acc.dayFinalScore，修复afterScore未定义========
function sendDailySummary(stats) {
    let summary = [`📊今日汇总(${stats.date})`];
    summary.push(`🔄运行次数:${stats.runCount}`);
    summary.push(`───────────`);
    let totalGold = 0;
    for (let id in stats.accounts) {
        const acc = stats.accounts[id];
        summary.push(`👤${acc.name}`);
        summary.push(`   💰今日获得:${acc.goldEarned}金币`);
        summary.push(`   💎当前金币:${acc.dayFinalScore}金币`);
        totalGold += acc.goldEarned;
    }
    summary.push(`───────────`);
    summary.push(`💎全部账号今日总计:${totalGold}金币`);
    $.msg("酷我音乐", "📈每日汇总", summary.join("\n"));
}
async function executeTasks(ID, displayName, dailyStats) {
    $.log(`  -【前置】执行前读取资产`);
    let taskSuccessCount = 0;
    const beforeAsset = await getAsset(ID, true);
    let beforeScore = beforeAsset?.data?.remainScore ?? 0;
    $.log(`    >执行前积分 = ${beforeScore}`);
    // 今日基准不存在，就把本次beforeScore作为当日零点基准
    let dayBase = getDayBaseScore(ID);
    if (dayBase === null) {
        dayBase = beforeScore;
        setDayBaseScore(ID, dayBase);
        $.log(`    >设置当日基准积分:${dayBase}`);
    } else {
        $.log(`    >读取当日基准积分:${dayBase}`);
    }
    await VipExtime(ID);
    try {
        if (beforeScore >= BUSINESS_CONSTANTS.MIN_SCORE_FOR_CONVERT) {
            const convertSuccess = await Convert(ID);
            if (convertSuccess.ok) taskSuccessCount++;
        }
    } catch (e) { $.log(`  -兑换异常:${e.message}`); }
    if (await Clockin(ID)) taskSuccessCount++;
    taskSuccessCount += await box(ID);
    if (await BoxTask(ID)) taskSuccessCount++;
    if (await novel(ID)) taskSuccessCount++;
    if (await mobile(ID)) taskSuccessCount++;
    taskSuccessCount += await Listen(ID);
    taskSuccessCount += await Earning(ID);
    if (await collect(ID)) taskSuccessCount++;
    if (await loterry_free(ID)) taskSuccessCount++;
    if (await new_sign(ID)) taskSuccessCount++;
    if (await sign(ID)) taskSuccessCount++;
    for (let i = 0; i < BUSINESS_CONSTANTS.VIDEO_TASK_COUNT; i++) {
        if (await video(ID)) taskSuccessCount++;
        if (i % 2 === 0) await sleep(500);
    }
    for (let k = 0; k < BUSINESS_CONSTANTS.LOTTERY_VIDEO_COUNT; k++) {
        if (await loterry_video(ID)) taskSuccessCount++;
    }
    try {
        let executedTasks = JSON.parse($.getval('executedTasks') || '{}');
        const today = getLocalDateStr();
        if (!executedTasks[today]) executedTasks[today] = { morning: [], evening: [] };
        if (!executedTasks[today].morning.includes(ID)) executedTasks[today].morning.push(ID);
        $.setval(JSON.stringify(executedTasks), 'executedTasks');
    } catch (e) { $.log(`保存执行记录失败:${e.message}`); }
    taskSuccessCount += await surprise(ID);
    await sleep(2500);
    const afterAsset = await getAsset(ID, true);
    let afterScore = afterAsset?.data?.remainScore ?? 0;
    $.log(`    >执行后积分 = ${afterScore}`);
    // 单次运行的增量（仅本次脚本跑完新增）
    const runGain = Math.max(0, afterScore - beforeScore);
    $.log(`    >本次运行新增 = ${runGain}`);
    // 【修复核心】当日总收益 = 当前积分 − 当日零点基准，不再多次叠加runGain
    const dayTotalGain = Math.max(0, afterScore - dayBase);
    $.log(`    >账号今日累计收益 = ${dayTotalGain}`);
    // 更新统计：taskCount累加执行成功次数；goldEarned直接赋值当日总收益，不再+=叠加
    if (dailyStats && dailyStats.accounts[ID]) {
        dailyStats.accounts[ID].goldEarned = dayTotalGain;
        dailyStats.accounts[ID].taskCount += taskSuccessCount;
        dailyStats.accounts[ID].dayFinalScore = afterScore;
    }
    notifyMsg.push(`💰积分:${afterScore}(¥${(afterScore / BUSINESS_CONSTANTS.SCORE_TO_YUAN_RATIO).toFixed(2)})`);
    if (runGain > 0) {
        notifyMsg.push(`📈本次:+${runGain}金币`);
    } else {
        notifyMsg.push(`📈本次:+0金币（当前时段任务已全部完成 ）`);
    }
}
async function getNickname(ID) {
    let [uid] = ID.split('@');
    try {
        let res = await $.http.get({
            url: `https://integralapi.kuwo.cn/api/v1/online/sign/v1/music/userBase?loginUid=${uid}`,
            headers: kw_headers
        });
        let body = res.body;
        if (typeof body === 'string') body = JSON.parse(body);
        return body.data.nickname;
    } catch (e) { return null; }
}
async function getAsset(ID, silent = false) {
    const [uid, sid] = ID.split('@');
    try {
        const resp = await $.http.get({
            url: `https://integralapi.kuwo.cn/api/v1/online/sign/v1/earningSignIn/earningUserSignList?loginUid=${uid}&loginSid=${sid}`,
            headers: kw_headers
        });
        const obj = JSON.parse(resp.body);
        if (obj.code === 200 && obj.success) {
            const score = obj.data.remainScore || 0;
            if (!silent) notifyMsg.push(`💰积分:${score}(¥${(score / BUSINESS_CONSTANTS.SCORE_TO_YUAN_RATIO).toFixed(2)})`);
        }
        return obj;
    } catch (e) {
        $.log(`解析资产失败${e.message}`);
        return null;
    }
}
async function VipExtime(ID) {
    const [uid, sid] = ID.split('@');
    let h = JSON.parse(JSON.stringify(kw_headers)); h["Host"] = "vip1.kuwo.cn";
    try {
        const resp = await $.http.get({ url: `http://vip1.kuwo.cn/vip/v2/user/vip?op=ui&uid=${uid}&sid=${sid}&signver=new`, headers: h });
        const obj = JSON.parse(resp.body);
        if (obj.meta?.code !== 200) return;
        const vip = obj.data || {};
        let t = Number(vip.vipLuxuryExpire || vip.vipmExpire || vip.vipExpire || 0);
        if (!t) { notifyMsg.push('🔴未开通会员'); }
        else { if (t < 1e12) t *= 1000; const d = new Date(t); notifyMsg.push(`🎟️会员到期:${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`); }
    } catch (e) { }
}
const doTask = async (ID, path, q, name) => {
    const [uid, sid] = ID.split('@');
    let success = false;
    try {
        const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/v1/earningSignIn/${path}?loginUid=${uid}&loginSid=${sid}&&${q}`, headers: kw_headers });
        const o = JSON.parse(resp.body);
        if (o.code === 200 && o.success) {
            const d = o.data.description;
            if (d === "成功" || d === "今天已完成任务") {
                success = true;
                $.log(`    >${name}:${d}`);
            }
        }
    } catch (e) { $.log(`${name}解析失败${e.message}`); }
    return success;
};
async function novel(ID) { return await doTask(ID, 'everydaymusic/doListen', 'from=novel&goldNum=18', '每日小说'); }
async function mobile(ID) { return await doTask(ID, 'everydaymusic/doListen', 'from=mobile&goldNum=18', '每日听歌'); }
async function collect(ID) { return await doTask(ID, 'everydaymusic/doListen', 'from=collect&goldNum=18', '每日收藏'); }
async function video(ID) { return await doTask(ID, 'everydaymusic/doListen', 'from=videoadver&goldNum=58', '创意视频'); }
async function sign(ID) { return await doTask(ID, 'everydaymusic/doListen', 'from=sign&extraGoldNum=110', '每日签到'); }
async function new_sign(ID) {
    const [uid, sid] = ID.split('@');
    try {
        const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/v1/earningSignIn/newUserSignList?loginUid=${uid}&loginSid=${sid}`, headers: kw_headers });
        const o = JSON.parse(resp.body);
        if (o.data.isSign) { return true; $.log(`    >新签到:已签`); }
    } catch (e) { $.log(`新签到解析失败${e.message}`); }
    return false;
}
async function Clockin(ID) {
    const [uid, sid] = ID.split('@');
    try {
        const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/v1/earningSignIn/newDoListen?loginUid=${uid}&loginSid=${sid}&from=clock&goldNum=59`, headers: kw_headers });
        const o = JSON.parse(resp.body);
        if (o.code === 200) {
            
            return true;
        }
    } catch (e) { $.log(`打卡解析失败${e.message}`); }
    return false;
}
async function Listen(ID) {
    const [uid, sid] = ID.split('@');
    let list = [];
    let successCount = 0;
    try {
        const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/v1/earningSignIn/newUserSignList?loginUid=${uid}&loginSid=${sid}`, headers: kw_headers });
        const o = JSON.parse(resp.body);
        if (o.code === 200) {
            const t = o.data.dataList.find(x => x.taskType === "listen");
            if (t && t.listenList) {
                list = t.listenList.filter(x => x.timetraStatus != "0").map(x => ({ gold: x.goldNum, time: x.time, unit: x.unit }));
            }
        }
    } catch (e) { $.log(`听歌列表解析失败${e.message}`); }
    for (let t of list) {
        try {
            const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/v1/earningSignIn/newDoListen?loginUid=${uid}&loginSid=${sid}&from=listen&goldNum=${t.gold}&listenTime=${t.time}&unit=${t.unit}`, headers: kw_headers });
            const o = JSON.parse(resp.body);
            if (o.code === 200) { successCount++; $.log(`    >听歌(${t.time}):${o.data.description}`); }
        } catch (e) { $.log(`听歌解析失败${e.message}`); }
    }
    return successCount;
}
async function Earning(ID) {
    const [uid, sid] = ID.split('@');
    let successCount = 0;
    for (let id of [1, 2, 3]) {
        try {
            const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/v1/earningSignIn/newDoListen?loginUid=${uid}&loginSid=${sid}&from=coinAccumulationTask&taskId=${id}`, headers: kw_headers });
            const o = JSON.parse(resp.body);
            if (o.code === 200 && o.data.obtain !== 0) { successCount++; $.log(`    >累计奖励${id}:${o.data.description}`); }
        } catch (e) { $.log(`累计奖励解析失败${e.message}`); }
    }
    return successCount;
}
async function loterry_free(ID) {
    const [uid, sid] = ID.split('@');
    try {
        const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/loterry/getLucky?loginUid=${uid}&loginSid=${sid}&type=free`, headers: kw_headers });
        const o = JSON.parse(resp.body);
        if (o.code === 200) { $.log(`    >免费抽奖:${o.data.loterryname || 'OK'}`); return true; }
    } catch (e) { $.log(`免费抽奖解析失败${e.message}`); }
    return false;
}
async function loterry_video(ID) {
    const [uid, sid] = ID.split('@');
    try {
        const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/loterry/getLucky?loginUid=${uid}&loginSid=${sid}&type=video`, headers: kw_headers });
        const o = JSON.parse(resp.body);
        if (o.code === 200) { $.log(`    >视频抽奖:${o.data.loterryname || 'OK'}`); return true; }
    } catch (e) { $.log(`视频抽奖解析失败${e.message}`); }
    return false;
}
async function surprise(ID) {
    const [uid, sid] = ID.split('@');
    let st = surpriseState.get(ID) || { runCount: 0 };
    if (st.runCount >= BUSINESS_CONSTANTS.SURPRISE_MAX_RUN_COUNT) return 0;
    let successCount = 0;
    const gn = Math.random() < 0.3 ? 68 : 70;
    try {
        const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/v1/earningSignIn/newDoListen?loginUid=${uid}&loginSid=${sid}&from=surprise&goldNum=${gn}&surpriseType=1`, headers: kw_headers });
        const o = JSON.parse(resp.body);
        if (o.code === 200 && o.success) { successCount++; st.runCount++; surpriseState.set(ID, st); $.log(`    >惊喜任务:${o.data.description}`); }
    } catch (e) { $.log(`惊喜任务解析失败${e.message}`); }
    return successCount;
}
async function box(ID) {
    const [uid, sid] = ID.split('@');
    const times = ["00-08", "08-10", "10-12", "12-14", "14-16", "16-18", "18-20", "20-24"];
    let successCount = 0;
    for (let t of times) {
        const rand = 30;
        try {
            const r1 = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/new/boxRenew?loginUid=${uid}&loginSid=${sid}&action=new&time=${t}&goldNum=${rand}`, headers: kw_headers });
            if (JSON.parse(r1.body).code === 200) { successCount++; $.log(`    >新宝箱(${t})成功`); }
        } catch (e) { $.log(`新宝箱解析失败${e.message}`); }
        try {
            const r2 = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/new/boxRenew?loginUid=${uid}&loginSid=${sid}&action=old&time=${t}&goldNum=${rand}`, headers: kw_headers });
            if (JSON.parse(r2.body).code === 200) { successCount++; $.log(`    >补宝箱(${t})成功`); }
        } catch (e) { $.log(`补宝箱解析失败${e.message}`); }
    }
    return successCount;
}
async function BoxTask(ID) {
    const [uid, sid] = ID.split('@');
    try {
        const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/new/newBoxList?loginUid=${uid}&loginSid=${sid}&from=sign&extraGoldNum=110`, headers: kw_headers });
        const d = JSON.parse(resp.body);
        if (d.code === 200 && d.data.goldNum > 0) {
            const r = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/new/newBoxFinish?loginUid=${uid}&loginSid=${sid}&action=new&goldNum=${d.data.goldNum}`, headers: kw_headers });
            const o = JSON.parse(r.body);
            if (o.code === 200) { $.log(`    >活动宝箱获得${d.data.goldNum}`); return true; }
        }
    } catch (e) { $.log(`活动宝箱解析失败${e.message}`); }
    return false;
}
async function Convert(ID) {
    const [uid, sid] = ID.split('@');
    let dev = {};
    try { dev = JSON.parse($.getdata("kuwo_device_id") || "{}"); } catch (e) {}
    const devQ = (dev.appUid && dev.q36) ? `&appUid=${dev.appUid}&q36=${dev.q36}` : "";
    try {
        const resp = await $.http.get({ url: `https://integralapi.kuwo.cn/api/v1/online/sign/getExchangeAward?loginUid=${uid}&loginSid=${sid}${devQ}&platform=ios&source=kwplayer_ip_12.2.8.0_TJ.ipa&version=12.2.8.0&quotaId=161&exchangeType=svip&apiv=9`, headers: kw_headers });
        const o = JSON.parse(resp.body);
        const desc = o.data?.description || o.msg || "";
        $.log(`兑换结果 ${(desc.includes("成功") && !desc.includes("失败")) ? "成功" : "当日库存不足"}`);
        if (o.code === 200 && desc.includes("成功") && !desc.includes("失败")) return { ok: true };
        return { ok: false, reason: "当日库存不足" };
    } catch (e) { $.log(`兑换解析失败${e.message}`); }
    return { ok: false, reason: "当日库存不足" };
}
function Env(name) {
    const isLoon = typeof $loon !== "undefined", isSurge = typeof $httpClient !== "undefined" && !isLoon, isQX = typeof $task !== "undefined";
    const http = { get: o => send(o, 'GET'), post: o => send(o, 'POST') };
    const send = (o, m) => new Promise((r, j) => {
        const opt = isQX ? o : { url: o.url, headers: o.headers, body: o.body };
        if(isQX){ opt.method=m; $task.fetch(opt).then(res=>{res.body=res.body;r(res)}).catch(j); }
        else { const c = m === 'POST' ? $httpClient.post : $httpClient.get; c(opt,(e,res,b)=>{if(e)j(e);else{res.body=b;r(res)}}); }
    });
    const setdata = (v,k)=>{ if(isQX) return $prefs.setValueForKey(v,k); return $persistentStore.write(v,k); };
    const getdata = k=>{ if(isQX) return $prefs.valueForKey(k); return $persistentStore.read(k); };
    const setval = setdata;
    const getval = getdata;
    const msg = (t,s,m)=>{ if(isSurge||isLoon)$notification.post(t,s,m); if(isQX)$notify(t,s,m); };
    const log = console.log;
    const done = v=>{ isQX?$done(v):$done(v); };
    return { name,isLoon,isSurge,isQX,http,setdata,getdata,setval,getval,msg,log,done };
}