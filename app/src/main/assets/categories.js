'use strict';
// Single rule set for the Android listener, local bill files, pasted receipts and manual entries.
// After editing run node tools/category-rules.js. The tests check the generated Java table.
const ExpenseRules=(()=>{
  // Avoid deriving a purchase from the payment instrument, an order id or a promotion.
  const exclusions=[
    /(?:交易流水号|交易号|支付单号|交易单号|交易编号|订单编号|商户单号|订单号|流水号|尾号|卡号|编号)[: \t\n]*[a-z0-9_*-]+/gi,
    /(?:支付方式|支付渠道|付款方式|扣款方式|付款账户|支付账户|付款渠道|收付款方式)[: \t\n]*[^,;|\n。]{1,60}/gi,
    /(?:点击领取?|点此领取?|立即领取?|限时领取?|领券|广告[: ]|去领取|领取优惠|最高可得|赠送|优惠推荐|更多优惠)[^\n]*/gi,
    /(?:微信支付|支付宝|云闪付|京东支付|美团支付|财付通)?(?:立减|优惠券|抵扣券|红包抵扣|红包优惠)[^,;|\n。]*/gi,
    /(?:使用|通过|经由)(?:京东|美团)支付|(?:京东|美团)(?:支付[-*·:—]|金融|白条|金条|联名卡|信用卡|月付)|交通银行|交通信用卡/gi
  ];
  // Precise services have precedence over generic marketplace and delivery names.
  const tiers=[
    [
      ['医疗',/医疗|医院|门诊|诊所|药店|药房|药品|买药|购药|送药|大药堂|挂号|卫生院|京东健康|阿里健康|体检|牙科|口腔诊疗|医药|医保个账/],
      ['通讯',/话费|流量包|手机充值|中国移动|中国联通|中国电信|宽带|通讯缴费|通信缴费|通信充值/],
      ['居家',/水电费|水费|电费|燃气|煤气费|供电|国家电网|物业费|房租|供水|供暖|生活缴费|住房物业|家居家装/],
      ['旅行',/酒店(?!用品)|民宿|机票|火车票|高铁|航班|航空|客栈|住宿|铁路|景区|旅游|度假|^12306$|(?:向|给|商户: *|商家: *)12306(?![0-9.元])|12306购票/],
      ['交通',/交通出行|地铁|公交|公交卡|打车|网约车|出租车|停车|高速通行|过路费|加油站|加油服务|单车|骑行|乘车|充电桩|交通卡|车主服务|顺风车|代驾|专车|地铁票|车费/],
      ['学习',/学费|书店|书城|图书|购书|买书|书籍|教育|课程|培训|教材|教辅|电子书|网课|知识付费|读书会员/],
      ['娱乐',/电影|影院|视频会员|音乐会员|演唱会|剧院|游戏|健身|休闲娱乐|美团娱乐|运动户外|剧场|影城|网吧|网咖|卡拉ok|ktv|游乐园|音乐会/],
      ['其他',/共享充电宝|美团充电宝|充电宝租赁|寄件费|快递费/],
      ['人情',/发红包|红包支出|礼金|随礼|人情往来/],
      ['购物',/超市|便利店|优选|买菜|菜场|果蔬|蔬果|生鲜|水果店|小象超市|盒马|小卖部|日用百货|服饰|零售|百货|数码电器|美容美发|母婴亲子|家用电器|酒店用品|手机壳/],
      ['餐饮',/餐厅|餐饮|饭店|美食|小吃|火锅|早餐|午餐|晚餐|夜宵|米线|面馆|米饭|快餐|烤肉|烧烤|咖啡(?!机)|奶茶|茶饮|麦当劳|肯德基|星巴克|瑞幸|喜茶|蜜雪|茶百道|海底捞|面包|甜品|汉堡|披萨|蛋糕|炸鸡|麻辣烫|饭馆|食堂|小炒|达美乐|必胜客|霸王茶姬|古茗|奈雪|库迪/]
    ],
    [
      ['购物',/美团闪购|京东到家|京东秒送|多多买菜|叮咚买菜|朴朴|山姆会员店|沃尔玛|永辉|美团电商/],
      ['餐饮',/外卖|饿了么|淘宝闪购|大众点评|美团餐券/],
      ['交通',/滴滴|哈啰出行|高德地图|高德出行|青桔|曹操出行|t3出行|嘀嗒出行|快狗打车|出行服务/],
      ['旅行',/携程|飞猪|去哪儿网|同程旅行|途牛|马蜂窝/],
      ['娱乐',/猫眼|淘票票|大麦网|爱奇艺|腾讯视频|优酷|哔哩哔哩|芒果tv|网易云音乐|qq音乐/],
      ['学习',/得到app|当当网|掌阅|微信读书/]
    ],
    [
      ['购物',/京东|(?:^|[^a-z0-9])jd\.com(?=$|[^a-z0-9])|淘宝|天猫|拼多多|唯品会|苏宁易购|抖音商城|抖音电商|快手小店|得物|闲鱼|小红书商城|商城|商场|购物|水果|美宜佳|全家便利|罗森|盒马鲜生|物美集团/],
      ['餐饮',/美团|meituan|北京三快在线科技|三快科技/],
      ['居家',/物业/],
      ['交通',/出行|加油/],
      ['旅行',/旅行/],
      ['人情',/^(?:微信)?红包$/]
    ]
  ];
  function clean(text){
    let value=String(text||'').slice(0,4096).normalize('NFKC').toLowerCase();
    for(const re of exclusions)value=value.replace(re,' ');
    return value.trim();
  }
  const productLabel=/(?:商品(?:名称|说明|描述|详情)?|订单内容|服务名称|消费项目|交易说明)[: \t\n]+([^,;|\n。]{1,100})/;
  function classify(merchant,message,product=''){
    const context=clean(message);
    const detail=product?clean(product):(productLabel.exec(context)||[])[1];
    const fields=[detail,clean(merchant),context].filter(Boolean);
    for(const tier of tiers)for(const part of fields)for(const [category,re] of tier)
      if(re.test(part)||part===category)return category;
    return '';
  }
  return {classify,tiers,exclusions,productLabel};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ExpenseRules;
