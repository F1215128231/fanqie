/*
loon本地脚本：kuwo_login.js
功能：网页面板登录获取酷我账号，保存cookie_kuwo_v2
mitm: *.kuwo.cn,360.com
rewrite_local: ^https?:\/\/360\.com\/kuwo url script-analyze-echo-response kuwo_login.js
*/
const $ = new Env("酷我音乐-登录");
const ARGS = (() => {
    let args = { phone: "", ocr: "", notify: "1" };
    let input = null;
    if (typeof $argument !== "undefined") {
        input = $argument;
    } else if (typeof $environment !== "undefined" && $environment.sourcePath) {
        input = $environment.sourcePath.split(/[?#]/)[1];
    }
    if (!input) return args;
    if (typeof input === "object") {
        if (Array.isArray(input)) {
            args.phone = input[0];
            args.ocr = input[1] || "";
            args.notify = input[2] !== undefined ? input[2] : "1";
        } else {
            args.phone = input.phone || input.sj || "";
            args.ocr = input.ocr || "";
            if (input.notify !== undefined) {
                args.notify = (input.notify === true || input.notify === "true" || input.notify === "1" || input.notify === 1) ? "1" : "0";
            }
        }
        args.phone = String(args.phone || "");
        args.ocr = String(args.ocr || "");
        args.notify = String(args.notify || "1");
        return args;
    }
    let str = String(input).trim().replace(/^\[|\]$/g, "").replace(/^"|"$/g, "");

    if (str.includes("=") || str.includes("&")) {
        str.split(/&|,/).forEach(item => {
            let [k, v] = item.split("=");
            if (k && v) args[k.trim()] = decodeURIComponent(v.trim());
        });
        if (args.notify) {
            args.notify = (args.notify === "true" || args.notify === "1") ? "1" : "0";
        }
    } else if (str.includes(",")) {
        let arr = str.split(",");
        args.phone = arr[0].trim();
        args.ocr = (arr[1] || "").trim();
        if (arr[2] !== undefined) {
            args.notify = (arr[2].trim() === "true" || arr[2].trim() === "1") ? "1" : "0";
        }
    } else {
        args.phone = str;
    }
    return args;
})();

function maskSensitiveInfo(str, type = 'phone') {
    if (!str) return '';
    if (type === 'phone') {
        return str.replace(/(\d{3})\d{4}(\d{4})/, '$1****$2');
    } else if (type === 'key') {
        if (str.length <= 8) return '****';
        return str.substring(0, 4) + '****' + str.substring(str.length - 4);
    }
    return str;
}

const CONFIG = {
    PATH: "/kuwo",
    WWW: "https://www.kuwo.cn",
    API: "https://wapi.kuwo.cn",
    PH: ARGS.phone || "",
    OCR: ARGS.ocr || "",
    NOTIFY: ARGS.notify || "1",
    KEY: "cookie_kuwo_v2"
};
let notifyMsg = [];
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
    if (typeof $request !== "undefined") {
        const url = $request.url;
        if (url.indexOf(CONFIG.PATH) > -1) {
            if (url.indexOf("captcha") > -1) await h_cap();
            else if (url.indexOf("ocr") > -1) await h_ocr();
            else if (url.indexOf("sms") > -1) await h_sms();
            else if (url.indexOf("login") > -1) await h_login();
            else await render();
        } else {
            $.done({});
        }
    } else {
        $.msg("酷我登录脚本提示", "", "⚠️本脚本仅用于网页登录，不要设置定时任务，请访问 http://360.com/kuwo");
        $.done();
    }
})();

async function h_cap() {
    try {
        const ua = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' };
        const r1 = await $.http.get({ url: CONFIG.WWW, headers: ua });
        let kv = "", kn = "";
        const sc = r1.headers['set-cookie'] || r1.headers['Set-Cookie'];
        const arr = (Array.isArray(sc) ? sc : [sc]).filter(Boolean);
        for (let c of arr) {
            if (c && (c.includes('Hm_Iuvt') || c.includes('kw_token') || c.length > 20)) {
                let parts = c.split(';')[0].split('=');
                if (parts.length >= 2) { kn = parts[0]; kv = parts[1]; break; }
            }
        }
        if (!kv && arr.length > 0 && arr[0]) { let p = arr[0].split(';')[0].split('='); kn = p[0]; kv = p[1]; }
        if (!kv) return ret({ code: -1, msg: "Step1: Cookie获取失败" });
        const r2 = await $.http.get({ url: `${CONFIG.WWW}/api/common/captcha/getcode?reqId=${uuid()}&httpsStatus=1`, headers: { 'Cookie': `${kn}=${kv}`, 'Secret': sec(kv, kn), 'Referer': CONFIG.WWW, ...ua } });
        const j = JSON.parse(r2.body);
        ret({ code: j.code, msg: j.msg, data: { img: j.data?.img, token: j.data?.token, key: kn, val: kv } });
    } catch (e) { ret({ code: -1, msg: `异常: ${e.message}` }); }
}

async function h_ocr() {
    try {
        const b = sbody($request);
        let img = b.image;
        if (img.includes(",")) img = img.split(",")[1];
        const r = await $.http.post({ url: "https://api.ocr.space/parse/image", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `apikey=${CONFIG.OCR || 'helloworld'}&base64Image=data:image/jpeg;base64,${encodeURIComponent(img)}&language=eng&scale=true&OCREngine=2` });
        const j = JSON.parse(r.body);
        if (j.ParsedResults?.[0]?.ParsedText) ret({ code: 200, text: j.ParsedResults[0].ParsedText.replace(/[\r\n\s]/g, "") });
        else ret({ code: -1 });
    } catch (e) { ret({ code: -1 }); }
}

async function h_sms() {
    try {
        const b = sbody($request);
        const r = await $.http.post({ url: `${CONFIG.WWW}/api/sms/mobileLoginCode?reqId=${uuid()}&httpsStatus=1`, headers: { 'Cookie': `${b.cookieKey}=${b.cookieVal}`, 'Secret': sec(b.cookieVal, b.cookieKey), 'Content-Type': 'application/json', 'Referer': CONFIG.WWW }, body: JSON.stringify({ verifyCode: b.code, verifyCodeToken: b.token, mobile: b.mobile }) });
        ret(JSON.parse(r.body));
    } catch (e) { ret({ code: -1, msg: "网络错误" }); }
}

async function h_login() {
    try {
        const b = sbody($request);
        const loginBody = { mobile: b.mobile, verifyCode: b.verifyCode, smsCode: b.smsCode, tm: b.tm };
        const reqUrl = `${CONFIG.API}/api/www/login/loginByMobile?reqId=${uuid()}&httpsStatus=1`;
        $.log(`[h_login] 请求URL: ${reqUrl}`);
        const r = await $.http.post({
            url: reqUrl,
            headers: {
                'Cookie': `${b.cookieKey}=${b.cookieVal}`,
                'Secret': sec(b.cookieVal, b.cookieKey),
                'Content-Type': 'application/json',
                'Referer': CONFIG.WWW,
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            },
            body: JSON.stringify(loginBody)
        });
        let respBody = r.body;
        if (typeof respBody === 'string' && respBody.trim().startsWith('<')) {
            return ret({ code: -1, msg: "登录接口返回HTML，请检查网络或稍后重试" });
        }
        const j = JSON.parse(respBody);
        if (j.code === 200 && j.data && j.data.cookies) {
            const c = j.data.cookies;
            const u = { userid: c.userid, sid: c.sid || c.websid };
            let old = $.getdata(CONFIG.KEY);
            let arr = [];
            let isNewUser = true;
            let isUpdated = false;
            try {
                let p = JSON.parse(old);
                if (Array.isArray(p)) arr = p;
                else if (p && typeof p === 'object') arr = [p];
            } catch (e) { }
            const existingUser = arr.find(x => x && x.userid && String(x.userid) === String(u.userid));
            if (existingUser) {
                isNewUser = false;
                if (String(existingUser.sid) !== String(u.sid)) {
                    isUpdated = true;
                }
            }
            arr = arr.filter(x => x && x.userid && String(x.userid) !== String(u.userid));
            arr.push(u);
            $.setdata(JSON.stringify(arr), CONFIG.KEY);
            notifyMsg = [];
            if (isNewUser) {
                notifyMsg.push("🎉 账号首次登录成功");
                notifyMsg.push("✅ 账号已保存，可以运行酷我任务脚本");
            } else if (isUpdated) {
                notifyMsg.push("🔄 账号sid会话已更新保存");
            } else {
                notifyMsg.push("✅ 账号重新登录成功，会话未变化");
            }
        }
        return ret({ code: j.code, msg: j.msg, logs: notifyMsg });
    } catch (e) {
        return ret({ code: -1, msg: e.message });
    }
}

async function render() {
    const ph = CONFIG.PH.replace(/(\d{3})\d{4}(\d{4})/, '$1****$2');
    let clientType = "Loon";
    let clientColor = "#ff6b6b";
    const h = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<title>酷我账号登录</title>
<style>
* { box-sizing: border-box; }
body { background: #f2f2f7; font-family: -apple-system, sans-serif; padding:15px;margin:0; }
.box{background:#fff;padding:20px;border-radius:16px;box-shadow:0 4px 12px rgba(0,0,0,0.08);}
h3{margin-top:0;margin-bottom:5px;color:#1c1c1e;}
p{font-size:13px;color:#8e8e93;margin-bottom:20px;margin-top:0;}
input{display:block;width:100%;padding:12px;margin-bottom:12px;border:1px solid #d1d1d6;border-radius:10px;font-size:16px;background:#fcfcfc;}
.row{display:flex;gap:10px;margin-bottom:12px;align-items:center;}
.row input{flex:1;width:0;margin-bottom:0;}
.cp{width:110px;flex:none;height:44px;background:#e5e5ea;border-radius:10px;cursor:pointer;display:flex;align-items:center;justify-content:center;overflow:hidden;}
#ct{font-size:12px;color:#666;text-align:center;}
img{width:100%;height:100%;object-fit:contain;display:none;background:#fff;}
button{width:100%;padding:14px;margin-top:8px;border:none;border-radius:12px;font-weight:600;font-size:16px;cursor:pointer;}
.btn-ocr{background:#e3f0ff;color:#007aff;margin-bottom:4px;}
.btn-sms{background:#007aff;color:#fff;}
.btn-login{background:#34c759;color:#fff;}
#log{margin-top:15px;font-size:12px;color:#333;background:#f2f2f7;padding:10px;border-radius:8px;white-space:pre-wrap;min-height:20px;}
</style>
</head>
<body>
<div class="box">
    <h3>酷我账号登录 <span style="font-size:11px;color:#888">Loon</span></h3>
    <p>配置: ${ph}</p>
    <input id="p" value="${CONFIG.PH}" type="tel" placeholder="手机号">
    <div class="row">
        <input id="c" placeholder="图形验证码">
        <div class="cp" id="btn_cap"><span id="ct">点加载图片</span><img id="ci"></div>
    </div>
    <button class="btn-ocr" id="btn_ocr">OCR识别</button>
    <button class="btn-sms" id="btn_sms">获取短信验证码</button>
    <div id="s2" style="display:none;border-top:1px dashed #d1d1d6;margin-top:20px;padding-top:20px;">
        <input id="s" type="tel" placeholder="短信验证码">
        <button class="btn-login" id="btn_login">登录并保存账号</button>
    </div>
    <div id="log">等待初始化</div>
</div>
<script>
(function(){
let D={t:"",k:"",v:"",tm:""};
const logEl=document.getElementById('log');
function L(text){logEl.style.display='block';logEl.innerText=">> "+text+"\\n"+logEl.innerText;}
async function loadCaptcha(){
const ct=document.getElementById('ct'),ci=document.getElementById('ci');ci.style.display='none';ct.style.display='flex';ct.innerText='加载中';
try{
let r=await fetch('${CONFIG.PATH}/captcha?t='+Date.now());
let j=await r.json();
if(j.code==200&&j.data){
D.t=j.data.token;D.k=j.data.key;D.v=j.data.val;
let src=j.data.img||"";
if(!src.startsWith("data:image"))src="data:image/png;base64,"+src;
ci.src=src;ci.onload=()=>{ci.style.display='block';ct.style.display='none';L("图片加载成功");};
ci.onerror=()=>{ct.innerText="图片损坏";L("base64错误");}
}else{ct.innerText="失败";L(j.msg||"未知")}
}catch(e){ct.innerText="重试";L(String(e));}}
async function doOcr(){
const b=document.getElementById('btn_ocr'),ci=document.getElementById('ci');b.innerText="识别中";
try{if(!ci.src||ci.style.display==='none')throw"先加载图片";
let raw=ci.src.split(',')[1];
let r=await fetch('${CONFIG.PATH}/ocr',{method:'POST',body:JSON.stringify({image:raw})});
let j=await r.json();
if(j.code==200&&j.text){document.getElementById('c').value=j.text;b.innerText="识别成功";}
else{b.innerText="识别失败";L("OCR失败");}
}catch(e){b.innerText="OCR识别";alert(e);}}
async function doSms(){
const p=document.getElementById('p').value,c=document.getElementById('c').value;
if(!p||!c)return alert("填手机号+图形验证码");
const b=document.getElementById('btn_sms');b.innerText="发送中";b.disabled=true;
try{
let r=await fetch('${CONFIG.PATH}/sms',{method:'POST',body:JSON.stringify({mobile:p,code:c,token:D.t,cookieKey:D.k,cookieVal:D.v})});
let j=await r.json();
if(j.code==200){D.tm=j.data.tm;document.getElementById('s2').style.display='block';b.innerText="已发送";L("短信发送成功");}
else{b.innerText="重试";b.disabled=false;L(j.msg);}
}catch(e){b.innerText="重试";b.disabled=false;L(String(e));}}
async function doLogin(){
const s=document.getElementById('s').value;if(!s)return alert("输入短信验证码");
const b=document.getElementById('btn_login');b.innerText="登录中";
try{
let r=await fetch('${CONFIG.PATH}/login',{method:'POST',body:JSON.stringify({mobile:document.getElementById('p').value,verifyCode:document.getElementById('c').value,smsCode:s,tm:D.tm,cookieKey:D.k,cookieVal:D.v})});
let txt=await r.text();
L("响应:"+txt.substring(0,200));
let j;try{j=JSON.parse(txt);}catch(pe){L("JSON解析失败:"+pe.message);b.innerText="解析失败";return;}
if(j.code===200){L("✅登录成功\\n"+(j.logs?j.logs.join("\\n"):""));b.innerText="账号保存完成，可以关闭页面";}
else{b.innerText="登录失败";L(j.msg);}
}catch(e){b.innerText="重试";L(String(e));}}
window.addEventListener('load',()=>{
logEl.innerText="✅初始化就绪";
document.getElementById('btn_cap').addEventListener('click',loadCaptcha);
document.getElementById('btn_ocr').addEventListener('click',doOcr);
document.getElementById('btn_sms').addEventListener('click',doSms);
document.getElementById('btn_login').addEventListener('click',doLogin);
})})();
</script>
</body></html>`;
    $.done({
        response: {
            status: 200,
            headers: { "Content-Type": "text/html;charset=utf-8" },
            body: h
        }
    });
}

function sbody(r) { try { return typeof r.body == 'object' ? r.body : JSON.parse(r.body) } catch (e) { return {} } }
function ret(d) {
    let h = { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" };
    let b = JSON.stringify(d);
    $.log(`[ret] ${b.substring(0,200)}`);
    $.done({ response: { status: 200, headers: h, body: b } });
}
function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}
function sec(t, e) {
    if (null == e || e.length <= 0) return null;
    let n = "";
    for (let i = 0; i < e.length; i++) {
        n += e.charCodeAt(i).toString();
    }
    const o = Math.floor(n.length / 5);
    const r = parseInt(n.charAt(o) + n.charAt(2 * o) + n.charAt(3 * o) + n.charAt(4 * o) + n.charAt(5 * o));
    const c = Math.ceil(e.length / 2);
    const l = Math.pow(2, 31) - 1;
    if (r < 2) return null;
    const d = Math.round(1e9 * Math.random()) % 1e8;
    n += d;
    while (n.length > 10) {
        n = (parseInt(n.substring(0, 10)) + parseInt(n.substring(10, n.length))).toString();
    }
    n = (r * n + c) % l;
    let f = "";
    let h = "";
    for (let i = 0; i < t.length; i++) {
        f = parseInt(t.charCodeAt(i) ^ Math.floor(n / l * 255));
        h += f < 16 ? "0" + f.toString(16) : f.toString(16);
    }
    let dHex = d.toString(16);
    while (dHex.length < 8) {
        dHex = "0" + dHex;
    }
    return h += dHex;
}

function Env(name) {
    const isLoon = typeof $loon !== "undefined", isSurge = typeof $httpClient !== "undefined" && !isLoon, isQX = false;
    const http = { get: o => send(o, 'GET'), post: o => send(o, 'POST') };
    const send = (o, m) => new Promise((r, j) => {
        const opt = { url: o.url, headers: o.headers, body: o.body };
        const c = m === 'POST' ? $httpClient.post : $httpClient.get;
        c(opt, (e, res, b) => { if (e) j(e); else { res.body = b; r(res) } })
    });
    const setdata = (v, k) => $persistentStore.write(v, k);
    const getdata = k => $persistentStore.read(k);
    const setval = setdata;
    const getval = getdata;
    const msg = (t, s, m) => $notification.post(t, s, m);
    const log = console.log;
    const done = v => $done(v);
    return { name, isLoon, isSurge, isQX, http, setdata, getdata, setval, getval, msg, log, done };
}
