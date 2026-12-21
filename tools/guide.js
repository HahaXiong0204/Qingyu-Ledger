'use strict';
// Generate the self-contained guide from emulator screenshots of synthetic transactions.
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const output=path.join(root,'dist');
const capture=(name,caption)=>{
 const bytes=fs.readFileSync(path.join(root,'docs','screenshots',name+'.png'));
 return '<figure><img src="data:image/png;base64,'+bytes.toString('base64')+'" alt="'+caption+'" loading="lazy"><figcaption>'+caption+'</figcaption></figure>';
};
function gallery(items){return '<div class="gallery">'+items.map(pair=>capture(...pair)).join('')+'</div>'}
const html=`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>青屿记账 1.6.0 · 使用指南</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f8f7;color:#173c35;font:16px/1.76 system-ui,"Microsoft YaHei",sans-serif}
main{max-width:1010px;margin:auto;padding:38px 5%}header{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:14px}
h1,h2,p{margin:0}h1{font-size:30px;letter-spacing:1px}h2{font-size:21px;margin:25px 0 8px}a{color:#087966;text-underline-offset:3px}
header a{background:#087f6b;color:white;text-decoration:none;padding:11px 23px;border-radius:25px;font-weight:650}
.note{margin:16px 0 20px;padding:13px 18px;border-radius:13px;background:#e2f5ed;color:#224e40}
.gallery{display:grid;grid-template-columns:repeat(3,1fr);gap:22px;margin:20px auto 24px}figure{margin:0}img{display:block;width:100%;border:4px solid #fff;border-radius:22px;box-shadow:0 5px 15px #2356450d}
figcaption{text-align:center;font-size:14px;color:#4b6c64;padding-top:9px}p{margin:8px 0}b{color:#086c5e}small,footer{font-size:14px;color:#57736c}
footer{border-top:1px solid #d7e6e1;padding-top:15px;margin-top:18px}details{padding:13px 0;border-top:1px solid #d7e6e1}summary{font-weight:600;color:#087565;cursor:pointer}
@media(max-width:640px){main{padding:18px 17px}h1{font-size:25px}.gallery{display:flex;overflow-x:auto;gap:15px;scroll-snap-type:x mandatory}.gallery figure{width:68vw;flex:none;scroll-snap-align:start}header a{font-size:14px;padding:8px 14px}}
</style>
<main><header><div><h1>青屿记账 1.6.0</h1><small>明细　·　记一笔　·　总结</small></div><a href="Qingyu-1.6.0.apk" download>下载安卓安装包</a></header>
<div class="note"><b>保留原账本</b>　请直接覆盖安装，切勿先卸载。安装后点首页右上角的齿轮进入设置。</div>
<h2>从通知栏记一笔</h2>
<p>下拉通知栏，点青屿的常驻通知即可填写金额。展开通知，也可以直接点<b>待确认</b>或<b>看明细</b>。手机只显示一行时，直接点通知正文就能记账。没看到通知时，先按下方说明开启自动记账、后台常驻和通知权限。</p>
<h2>添加自己的分类</h2>
<p>在<b>记一笔</b>里选支出、收入或转账，点分类末尾的<b>＋ 添加</b>。输入名称，选一个图标，再点「添加并选用」。之前填好的金额和备注仍在，核对后点「保存账单」。</p>
${gallery([['reboot160','通知栏的三个快捷操作'],['selected160','输入名称，选择图标'],['filled160','新分类已选中，金额仍在']])}
<p>在<b>设置 → 分类管理</b>可分别管理不同类型的分类。移除后，原有账单和报表保留原来的分类名称。自定义分类可用于编辑账单和批量确认，不会自动改变商户识别规则。</p>
${gallery([['manage160','管理自定义分类'],['batch160b','批量确认时选择分类'],['report160','在月报中查看分类合计']])}
<h2>先让青屿在后台记账</h2>
<p>打开<b>设置 → 开启自动记账 → 去系统开启</b>，允许青屿读取通知，再回到设置。已经看到「后台运行中」就不用重复授权。</p>
<p>「后台常驻」默认开启。锁屏后容易漏记时，点<b>后台运行 → 打开应用信息</b>，在电池设置里允许后台运行。如果有自启动选项，也请允许青屿自启动。</p>
${gallery([['setup150','① 在设置里开启自动记账'],['prefs160','② 确认显示「后台运行中」'],['background150','③ 锁屏后漏记时检查电池设置']])}
<h2>漏记了，从哪里查？</h2>
<p>点<b>设置 → 排查漏记 → 发送自检通知</b>。无需付款。自检通过仅代表青屿收到了自己的通知。看下方微信、支付宝最近的时间和处理结果，判断支付时有没有新通知送达。</p>
<p>断开后，青屿尝试自动重连，检查开启后、最近 24 小时还在通知栏的交易并去重补记。补记沿用原通知时间，不会连续弹窗。不确定用途时，到「明细 → 待确认」补分类。强行停止后，请重新打开青屿。</p>
<p><b>鸿蒙 7</b>　如果支付时通知栏里没有交易提醒，或者系统没有把原生支付通知转给安卓应用，后台常驻也拿不到交易内容。可用下方的导入或粘贴方式补记。</p>
${gallery([['diagnostics150','查各来源最近送达的通知'],['sources150','按需选择支付来源'],['reminders150','默认只提醒未分类的交易']])}
<h2>把原来的账本导入青屿</h2>
<p>打开<b>设置 → 导入账单 → 选择账单文件</b>，选择原来的 XLSX 或 CSV 文件。支持微信、支付宝个人对账单，以及包含「账单日期、分类筛选、记账分类、收支类型、备注、金额」六列的历史账本。</p>
<p>历史账本保留日期和备注。标题显示青屿的分类，原记账分类在下一行。例如「早午晚餐」归到餐饮。按原表的收入、支出统计，标为支出的转账和还款也计入支出。0 元记录会跳过。</p>
<p>先检查合计和「疑似重复」，再点<b>确认补记</b>。已导入的相同记录自动跳过。下图是模拟数据。</p>
${gallery([['ledgerPick','选择原文件'],['ledgerPreview','核对后再补记'],['ledgerNone','重复选择同一份文件']])}
<h2>付款后自动分类</h2>
<p>开启通知记账后，青屿根据商户和商品自动分类。只有平台名时，<b>美团默认算餐饮，京东默认算购物</b>。有具体用途时，美团打车算交通，买药算医疗，京东外卖算餐饮。点开明细可以改分类。</p>
<p>默认只有用途不明的交易才会弹窗。导入账单和粘贴识别也会自动填好分类，核对后再保存。</p>
<p>如果支付通知常常只有金额，可打开<b>设置 → 记账来源 → 辅助分类</b>。默认关闭。开启后，青屿会在本机匹配相隔 10 秒内、同额的平台付款成功通知，给缺少商户的未分类支出补上用途。平台通知不会单独生成账单。</p>
${gallery([['catInitial','只看到平台名时使用默认分类'],['catComplete','有具体用途时按用途分类'],['sources150','可选的辅助分类']])}
<h2>收不到通知时怎么记？</h2>
<p><b>单笔</b>　复制一笔微信或支付宝账单详情，点<b>记一笔 → 粘贴识别</b>。若无法复制，可在支持的华为手机上用<a href="https://consumer.huawei.com/cn/support/content/zh-cn16075081/">图库提取文字</a>。请核对金额、账户和时间，再点保存。没有识别到时间时会填入当前时间。</p>
<p><b>多笔</b>　导出微信或支付宝个人对账文件，在本机解压。点<b>设置 → 导入账单</b>选择 XLSX 或 CSV 文件，核对后补记。已导入的记录会跳过，疑似重复的记录默认不选。请特别核对退款、转账和同额交易。</p>
${gallery([['liteFinalHome','首页右上角是设置'],['liteEntry','只填金额也能保存'],['liteConfirm','检查粘贴识别结果后保存']])}
<details><summary>弹窗和待确认</summary>
<p>打开「设置 → 账单提醒」，选择「仅待确认」「每笔交易」或「关闭提醒」。关闭提醒后仍然记账。应用外显示弹窗需要悬浮窗权限，点「测试提醒」可检查。有些支付页面会隐藏弹窗，可返回青屿确认。</p>
<p>待确认的交易已经入账。在首页点「待确认」可逐笔补分类。点「批量确认」后可勾选或全选同类收支，再选择一个分类并确认。</p>
<p>在「明细」中左滑一笔账单，点「删除」再点「确认删除」。删除后收支统计会同步更新。</p>
${gallery([['reminders150','提醒设置'],['liteClassify','确认用途'],['liteFinalMonth','周、月、年和周年总结']])}</details>
<details><summary>查看总结和导出</summary><p>在「总结」可看周报、月报、年报和记账周年。周年从第一笔收入或支出开始。点日期切换周期，点趋势或分类查看明细。<a href="收支总结体验.html">试用示例报告</a></p>
<p>可在设置中导出明文 CSV 供查阅，暂不支持从此 CSV 恢复。请保管好文件。<a href="青屿离线账本.html">浏览器离线版</a>和安卓应用各自保存数据，不会同步，浏览器不读取通知。</p></details>
<footer>截图使用模拟账单，部分界面来自早期版本。安卓应用在本机处理，不联网。仅在主动点「粘贴识别」时读取剪贴板文字。<a href="https://consumer.huawei.com/cn/support/content/zh-cn15773780/">华为微信通知排查</a></footer></main></html>`;
for(const [,file] of html.matchAll(/href="([^"]+)"/g))if(!file.startsWith('https:')&&!fs.existsSync(path.join(output,file)))throw new Error('Missing '+file);
fs.writeFileSync(path.join(output,'使用指南.html'),html);
console.log('Guide generated. Local links checked.');
