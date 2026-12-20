'use strict';

// Parse one explicitly pasted receipt for review. Never read the clipboard or keep the input.
const Receipt = (() => {
  const reader=typeof module!=='undefined' && module.exports ? require('./bill-reader.js') : BillReader;
  const blocked=/验证码|校验码|动态码|口令|密码|安全码|授权码|预授权|冲正|撤销|失败|取消|拒绝|拒付|关闭交易|交易关闭|未成功|未完成|尚未|请(?:确认|及时|尽快|完成)|待(?:确认|支付|付款|收款|入账|处理|还款)|未(?:支付|付款|到账|收款|入账)|收款请求|向[您你]收款|退款申请|申请退款|处理中|正在|已受理|预计|即将|(?:转账|支付|退款|入账|还款)中|应还|应付|还款提醒|美元|日元|泰铢|港[币元]|欧元|澳元|英镑|韩元|新台币|\$|USD|HKD|EUR|JPY|GBP/i;
  const offer=/(?:点击|点此|立即|限时|免费|还可|前往|扫码)(?:去|再|可)?(?:抢|领|抽|赢|享)|(?:^|[,。;!\n])\s*(?:赠送|送你|领取|最高可得|[¥\d. ]+元(?:电费|话费|缴费|购物|出行)?(?:红包|券|优惠券))/;
  const ignored=/(?:可用)?余额|额度|满减|优惠|折扣|立减|红包抵扣|手续费|节省|原价|累计|总计|合计|积分|减免|订单号|单号|尾号|卡号/;
  const actual=/(?:实付|实际支付|实际付款|实际到账|实收|实际收款|退款成功|退款到账|退回)(?:金额)?$/;
  const label=/(?:金额(?:\(元\))?|实付|实际支付|实收|已付|到账|支付成功|收款成功|支出|收入|付款成功)$/;
  function amount(text) {
    const candidates=[];
    const money=/([+-]?) *(人民币|CNY|RMB|¥)? *([+-]?) *(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))? *(元)?/gi;
    let m;
    while((m=money.exec(text))) {
      const left=text.slice(0,m.index),right=text.slice(money.lastIndex);
      if(/[.\d]$/.test(left)||/^\.\d|^,\d|^[年月日:时分秒%]/.test(right))continue;
      const prefix=left.split(/[,;。!\n]/).pop().replace(/[: ]+$/,'');
      const context=prefix||left.trim().split(/[,;。!\n]/).pop().replace(/[: ]+$/,'');
      const sign=m[1]||m[3],fraction=m[5]||'';
      const standalone=!prefix && fraction && (!right || right.startsWith('\n'));
      if(!m[2] && !m[6] && !label.test(context) && !standalone)continue;
      if(ignored.test(context) && !actual.test(context) && !/余额宝收益到账$/.test(context))continue;
      if((m[1]&&m[3]) || fraction.length>2 || /\d,$/.test(left) || /^(?:万|亿)/.test(right))return null;
      const cents=Number(m[4].replace(/,/g,''))*100+Number((fraction+'00').slice(0,2));
      if(!cents || cents>99999999999)return null;
      candidates.push({cents,sign,context,at:m.index});
    }
    if(candidates.length===1)return candidates[0];
    // Only an explicit final amount can take precedence over a different gross amount.
    const net=candidates.filter(x=>actual.test(x.context));
    if(net.length===1 && candidates.length===2 && candidates[1]===net[0] && net[0].cents<=candidates[0].cents &&
       /(?:订单金额|商品金额|交易金额|支付金额|支付成功|已向.{1,30}支付)$/.test(candidates[0].context))return net[0];
    if(candidates.length===2 && candidates[0].cents===candidates[1].cents &&
       candidates[0].sign && !candidates[1].sign && label.test(candidates[1].context))return candidates[0];
    return null;
  }
  function timestamp(text,now) {
    const date=/(?:(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?|今天|昨天)[ T\n]*(\d{1,2}):(\d{2})(?::(\d{2}))?(?!\d)/;
    const part=text.split(/(?:付款|支付|收款|退款|到账|交易|完成)时间[:\s]*/)[1]||text;
    const m=part.match(date);
    if(!m)return 0;
    const day=new Date(now);
    if(m[0].startsWith('昨天'))day.setDate(day.getDate()-1);
    const y=m[1]?+m[1]:day.getFullYear(),mon=m[2]?+m[2]-1:day.getMonth(),d=m[3]?+m[3]:day.getDate();
    const t=new Date(y,mon,d,+m[4],+m[5],+m[6]||0);
    return t.getFullYear()===y && t.getMonth()===mon && t.getDate()===d && t.getHours()===+m[4] &&
      t.getMinutes()===+m[5] && t.getSeconds()===(+m[6]||0) && t.getTime()>0?t.getTime():0;
  }
  function merchant(text,amt) {
    const explicit=text.match(/(?:商户(?:名称|全称)?|商家(?:名称|全称)?|收款方|交易对方)[:\s]+([^,;。\n]{1,60})/);
    const directed=text.match(/(?:[你您]已|已|成功)向([^,;。\n]{1,30}?)(?:付款|支付|转账)/);
    const above=amt.sign && text.slice(0,amt.at).trim().split('\n').pop();
    const name=(explicit?explicit[1]:directed?directed[1]:above||'').split(/\s+(?:商品|金额|交易|付款|支付|订单)/)[0].trim();
    if(name.length>30 || /^[=+@-]/.test(name) || /[@<>:¥*]|\d[\d -]{3,}\d|账户|账号|卡号|尾号|订单|单号|收款码|收钱码|凭证|成功|到账|详情|金额|^微信|^支付宝|^(?:收入|支出|付款|交易提醒|退款|转账)$/.test(name))return '';
    return name;
  }
  function parse(value,now=Date.now()) {
    if(typeof value!=='string'||!value.length||value.length>4096)return null;
    let text=value.normalize('NFKC').replace(/\r\n?/g,'\n').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'')
      .replace(/[−–]/g,'-').replace(/[ \t]+/g,' ').trim();
    if(blocked.test(text))return null;
    const ad=text.search(offer);
    if(ad>=0) {
      if(/支出|收入|收款成功|付款成功|支付成功|交易成功|已向|支付凭证/.test(text.slice(ad)))return null;
      text=text.slice(0,ad).trim();
    }
    if(/支付满|消费满|优惠券到账|红包待领|待领取|(?:电费|话费|购物|缴费)红包/.test(text))return null;
    const wx=/微信|零钱通|已存入零钱/.test(text),ali=/支付宝|余额宝|花呗/.test(text);
    if(wx&&ali)return null;
    const amt=amount(text);
    if(!amt)return null;
    const refund=/退款成功|已退款|退款到账|退款完成|已退还|已退回/.test(text);
    const repay=/(?:信用卡|花呗|白条|月付|借呗)?还款成功|已还款|(?:白条|月付|花呗|借呗)还款/.test(text);
    const incoming=refund || /收入|到账|收款成功|收钱成功|已(?:成功)?收款|已收钱|已存入零钱|已转入余额|向[您你]付款|领取了.{0,12}红包/.test(text);
    const outgoing=/支出|支付凭证|支付成功|付款成功|已(?:成功)?(?:付款|支付)|(?:已|成功)向[^,;。\n]{1,30}(?:付款|支付|转账)|实付/.test(text);
    if(!repay && (incoming && outgoing || incoming && amt.sign==='-' || outgoing && amt.sign==='+'))return null;
    const signed=amt.sign && /账单详情|交易详情|交易成功|交易完成|当前状态|交易时间|付款时间|支付时间/.test(text);
    if(!repay && !incoming && !outgoing && !signed)return null;
    const type=repay?'transfer':incoming || amt.sign==='+'?'income':'expense';
    const name=type==='expense'?merchant(text,amt):'';
    const category=repay?'还款':refund?'退款':reader.classify(type,text,name,'');
    return {type,cents:amt.cents,channel:wx?'微信支付':ali?'支付宝':'',merchant:name,category,time:timestamp(text,now)};
  }
  return {parse};
})();
if(typeof module!=='undefined' && module.exports)module.exports=Receipt;
