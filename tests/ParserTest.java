package cn.qingyu.ledger;

import java.util.ArrayList;
import java.util.List;

/** Offline fixtures, no personal data. Run with java cn.qingyu.ledger.ParserTest. */
public final class ParserTest {
    private static int checks;
    private static final List<String> failures = new ArrayList<>();

    private static void check(String source, String title, String body, long cents, String type,
                              String category, String merchant, String channel, String hint, String reference) {
        checks++;
        TransactionParser.Result r = TransactionParser.parse(source, title, body);
        if (r != null && r.cents == cents && type.equals(r.type) && category.equals(r.category)
                && merchant.equals(r.merchant) && channel.equals(r.channel) && hint.equals(r.walletHint)
                && reference.equals(r.reference)) return;
        failures.add(title + " | " + body + " -> " + describe(r));
    }

    private static String describe(TransactionParser.Result r) {
        return r == null ? "null" : String.join(", ", String.valueOf(r.cents), r.type, r.category,
                r.merchant, r.channel, r.walletHint, r.reference);
    }

    private static void reject(String source, String title, String... bodies) {
        for (String body : bodies) {
            checks++;
            TransactionParser.Result r = TransactionParser.parse(source, title, body);
            if (r != null) failures.add("Unexpected: " + title + " | " + body + " -> " + describe(r));
        }
    }

    public static void main(String[] args) {
        check("alipay", "交易提醒", "你有一笔0.01元的支出，点击领3元电费红包。", 1, "expense", "", "", "支付宝", "alipay", "");
        check("alipay", "交易提醒", "支付宝：个人收款码到账0.01元", 1, "income", "收款", "", "支付宝", "alipay", "");
        check("alipay", "交易提醒", "你有一笔0.01元的收入，点击领取3元电费红包。", 1, "income", "", "", "支付宝", "alipay", "");
        check("alipay", "交易提醒", "你有一笔68.55元的支出。立即领取3元话费优惠券", 6855, "expense", "", "", "支付宝", "alipay", "");
        check("alipay", "支付宝", "个人收款码到账 0.01 元，点击领3元电费红包。", 1, "income", "收款", "", "支付宝", "alipay", "");
        check("alipay", "支付宝", "已向青屿超市付款18.90元！点击领取5元电费红包。", 1890, "expense", "购物", "青屿超市", "支付宝", "alipay", "");
        check("alipay", "交易提醒", "你有一笔88.88元的支出，3元电费红包待领取。", 8888, "expense", "", "", "支付宝", "alipay", "");
        check("alipay", "交易提醒", "你有一笔88.88元的支出，3元电费红包已到账。", 8888, "expense", "", "", "支付宝", "alipay", "");
        check("alipay", "交易提醒", "支付成功，交易金额25元，优惠5元，实付20元，点此领3元电费红包。", 2000, "expense", "", "", "支付宝", "alipay", "");
        check("alipay", "交易提醒", "原订单支付金额88元，退款金额3.29元，立即领取5元优惠券。", 329, "income", "退款", "", "支付宝", "alipay", "");
        check("wechat", "微信支付服务号", "支付凭证\n金额：¥8.90\n收款方：青屿咖啡", 890, "expense", "餐饮", "青屿咖啡", "微信支付", "wechat", "");
        check("wechat", "微信支付（服务号）", "你已向青屿超市支付10元，点击领3元电费红包", 1000, "expense", "购物", "青屿超市", "微信支付", "wechat", "");
        check("wechat", "微信支付凭证", "¥0.01\n商户名称：青屿咖啡", 1, "expense", "餐饮", "青屿咖啡", "微信支付", "wechat", "");
        check("wechat", "微信支付", "【微信支付凭证】\n交易金额：￥17.00\n商户：青屿书店", 1700, "expense", "学习", "青屿书店", "微信支付", "wechat", "");
        check("wechat", "服务通知", "微信支付：你已向青屿咖啡支付9.99元", 999, "expense", "餐饮", "青屿咖啡", "微信支付", "wechat", "");
        check("wechat", "服务号", "【微信支付】支付成功，支付金额0.01元", 1, "expense", "", "", "微信支付", "wechat", "");
        check("wechat", "微信", "[服务通知]微信支付：个人收款码到账0.01元", 1, "income", "收款", "", "微信支付", "wechat", "");
        check("wechat", "微信", "微信支付：支付成功，金额0.01元", 1, "expense", "", "", "微信支付", "wechat", "");
        check("wechat", "微信", "微信支付：微信支付凭证，支付金额0.01元", 1, "expense", "", "", "微信支付", "wechat", "");
        check("wechat", "微信支付", "你已向青屿书店支付99元，赠送5元电费红包", 9900, "expense", "学习", "青屿书店", "微信支付", "wechat", "");
        check("wechat", "收款助手", "收款成功，收款金额15.13元", 1513, "income", "收款", "", "微信支付", "wechat", "");
        check("wechat", "微信收款助手", "到账 0.01 元", 1, "income", "收款", "", "微信支付", "wechat", "");
        check("wechat", "微信收款助手", "微信支付收款35.00元，今日累计收款108.29元", 3500, "income", "收款", "", "微信支付", "wechat", "");
        check("wechat", "微信收款助手", "你已收到来自个人收款码到账0.01元", 1, "income", "收款", "", "微信支付", "wechat", "");
        reject("alipay", "交易提醒", "支付成功，点击领3元电费红包", "3元电费红包已到账", "支付失败 38元，点击领3元电费红包。",
                "支付金额10元，支付金额20元，点击领3元电费红包。", "你有一笔0.01元的支出，点击领3元电费红包，验证码123456",
                "支付成功，3元电费红包待领取", "待支付9.99元，点击领3元电费红包", "你有一笔3元电费红包到账。");
        reject("wechat", "微信支付服务号", "微信支付凭证", "你有一笔支出，点击领取3元红包。", "验证码为123456，支付成功￥20.00");
        reject("wechat", "服务通知", "小张：我支付了10元", "充值成功，支付金额100元");
        reject("wechat", "小张", "微信支付凭证：已付款10元");
        check("wechat", "微信支付", "你已向瑞幸咖啡支付18.00元", 1800, "expense", "餐饮", "瑞幸咖啡", "微信支付", "wechat", "");
        check("wechat", "微信支付", "支付成功，支付金额：￥０．０１，商户名称：地铁，交易单号：20240812ABCD",
                1, "expense", "交通", "地铁", "微信支付", "wechat", "20240812ABCD");
        check("wechat", "微信支付", "微信支付凭证\n支付金额：¥18.5\n商户：美团外卖\n付款方式：建设银行信用卡",
                1850, "expense", "餐饮", "美团外卖", "微信支付", "wechat", "");
        check("wechat", "微信", "微信支付：你已向小明转账 20 元", 2000, "expense", "", "小明", "微信支付", "wechat", "");
        check("wechat", "微信收款助手", "微信收款到账 130.00 元，今日累计收款 520.00 元",
                13000, "income", "收款", "", "微信支付", "wechat", "");
        check("wechat", "微信支付", "微信支付收款成功，收款金额人民币8元，付款人：小张",
                800, "income", "收款", "小张", "微信支付", "wechat", "");
        check("wechat", "微信支付", "你收到小张的转账50元，已存入零钱", 5000, "income", "", "小张", "微信支付", "wechat", "");
        check("wechat", "微信红包", "你领取了一个红包8.88元", 888, "income", "红包", "", "微信支付", "wechat", "");
        check("wechat", "微信支付", "退款成功：原订单支付金额88元，退款金额 38.50元",
                3850, "income", "退款", "", "微信支付", "wechat", "");
        check("alipay", "支付宝", "你已成功收款88.00元", 8800, "income", "收款", "", "支付宝", "alipay", "");
        check("alipay", "支付宝", "支付宝到账100.00元", 10000, "income", "", "", "支付宝", "alipay", "");
        check("alipay", "支付宝", "你已成功付款 50.00 元给天猫超市", 5000, "expense", "购物", "天猫超市", "支付宝", "alipay", "");
        check("alipay", "支付成功", "交易金额：25.00元，收款方：京东，优惠：5元，实付：20元",
                2000, "expense", "购物", "京东", "支付宝", "alipay", "");
        check("alipay", "支付宝", "你成功向人民医院付款 200 元，订单号: AC-012345",
                20000, "expense", "医疗", "人民医院", "支付宝", "alipay", "AC-012345");
        check("alipay", "支付宝", "余额宝转出成功，实际到账 55.01 元", 5501, "transfer", "转账", "", "支付宝", "alipay", "");
        check("alipay", "支付宝", "支付成功\n商家名称: 小店\n支付金额: 19.99", 1999, "expense", "", "小店", "支付宝", "alipay", "");
        check("sms", "95588", "您尾号1234卡工资收入人民币8,600.00元，余额9,800.00元。",
                860000, "income", "工资", "", "银行卡 · 1234", "", "");
        check("sms", "信息", "【中国银行】您尾号1234的借记卡于10月20日12:34转账收入人民币 1,101.01元，活期余额1,121.01元。",
                110101, "income", "", "", "中国银行 · 1234", "", "");
        check("sms", "+8695533", "您尾号为5678的信用卡12月19日13:59消费人民币90.00元，可用额度3,010.50元。【建设银行】",
                9000, "expense", "", "", "建设银行信用卡 · 5678", "", "");
        check("sms", "95555", "【招商银行】您尾号3210信用卡快捷支付消费人民币36.80元，交易商户：财付通-麦当劳，额度人民币8000.00元。",
                3680, "expense", "餐饮", "麦当劳", "招商银行信用卡 · 3210", "wechat", "");
        check("sms", "交通银行", "您的卡(5678)支出CNY 15.90，交易对方：支付宝-滴滴出行。",
                1590, "expense", "交通", "滴滴出行", "交通银行 · 5678", "alipay", "");
        check("bank", "工商银行", "尾号 2345 储蓄卡于2026年01月10日14:32微信支付-水果店消费200元，余额300元",
                20000, "expense", "购物", "水果店", "工商银行 · 2345", "wechat", "");
        check("bank", "农业银行", "您账户(0123)于3月3日结息，收入人民币0.02元，余额15.00元。",
                2, "income", "理财", "", "农业银行 · 0123", "", "");
        check("bank", "掌上生活", "您的信用卡还款成功，金额1,234.56元", 123456, "transfer", "还款", "", "招商银行信用卡", "", "");
        check("bank", "建设银行", "您尾号1111卡成功还款人民币1,200.00元", 120000, "transfer", "还款", "", "建设银行 · 1111", "", "");
        check("bank", "中信银行", "奖金入账5000元", 500000, "income", "奖金", "", "中信银行", "", "");
        check("bank", "银行动账提醒", "支出：-￥1.2，收款人：13800000000", 120, "expense", "", "", "银行卡", "", "");
        check("unionpay", "云闪付", "你在中国移动消费30元", 3000, "expense", "通讯", "中国移动", "云闪付", "unionpay", "");
        check("other", "信用卡", "消费支出人民币800元", 80000, "expense", "", "", "信用卡", "", "");
        check("wechat", "微信支付", "微信支付凭证\n交易金额：￥17.00\n收款方：青屿书店",
                1700, "expense", "学习", "青屿书店", "微信支付", "wechat", "");
        check("wechat", "[1条]微信支付", "你已向星巴克支付32.00元", 3200, "expense", "餐饮", "星巴克", "微信支付", "wechat", "");
        check("alipay", "支付宝", "小明向你付款 80.00 元", 8000, "income", "", "", "支付宝", "alipay", "");
        check("alipay", "支付宝", "余额宝收益到账0.02元，请查收", 2, "income", "理财", "", "支付宝", "alipay", "");
        check("bank", "建设银行", "尾号1234的储蓄卡微信支付38.80元，余额200元。",
                3880, "expense", "", "", "建设银行 · 1234", "wechat", "");
        check("bank", "建设银行", "你收到消费提醒，尾号1234的储蓄卡扫码支付，金额50.00元。",
                5000, "expense", "", "", "建设银行 · 1234", "", "");
        check("bank", "掌上生活", "信用卡消费99.80元已入账", 9980, "expense", "", "", "招商银行信用卡", "", "");
        check("bank", "工商银行", "尾号1234的储蓄卡在青屿咖啡消费人民币28.50元，余额2,000.00元。",
                2850, "expense", "餐饮", "青屿咖啡", "工商银行 · 1234", "", "");

        reject("wechat", "微信支付", "支付失败 7元", "支付未成功 7元", "支付金额：0.00元", "付款金额：¥-0.00",
                "退款申请已提交，退款金额88元", "正在退款 88 元", "预计2小时后到账 9 元", "微信支付凭证",
                "小王向你转账88元", "收到一笔转账通知 20元，请确认收款", "余额100元", "支付成功，余额100元",
                "支付成功，¥18.999", "已成功支付 100 美元", "支付金额10元，支付金额20元", "消费50元已撤销",
                "支付成功，立减5元", "支付成功，可用余额80元", "支付成功，订单号：123456789012");
        reject("wechat", "同学群", "支付宝到账88.00元", "给我转账200元", "微信支付：你已付款88元");
        reject("wechat", "微信", "小王：我的工资收入1500元");
        reject("sms", "95588", "您正在支付人民币20元，验证码123456", "请您尽快还款500元", "账单已出，消费2000元",
                "您本期应还300元，最低还款30元", "预授权消费50元", "账户可用余额 50元", "交易失败，请重试支付15元。",
                "支付享立减，点击领取 30元", "您尾号1234信用卡消费动态密码 567890，金额 500元",
                "【工商银行】余额变动通知，可用余额1000.00元");
        reject("sms", "13800000000", "【招商银行】支出100元");
        reject("sms", "106123456", "话费优惠，充值到账100元");
        reject("wechat", "微信支付讨论群", "支付成功 29.90元");
        reject("wechat", "微信支付", "支付成功 2026年12月20日", "支付成功 2026-12-20",
                "支付成功 10:25:38", "消费满100元可参与抽奖", "支付满50元送礼品",
                "支付成功1000000000元", "支付成功1,23元", "支付金额：￥1,2元");
        reject("bank", "掌上生活", "账单到账！本期消费500元", "信用卡到期还款金额 890元");
        reject("other", "普通聊天", "你已向麦当劳支付25.00元");
        reject("alipay", "支付宝", "收款码优惠券到账20元", "支付金额0元", "订单待支付300元", "红包待领取8元", "支付1.2.3元", null);
        reject("bank", "交易通知", "可用额度999.00元", "操作已受理，退款20元", "消费USD 8.99", "转账处理中 300 元");
        check("wechat", "微信支付成功", "金额：¥48.00，商户：青屿餐厅",
                4800, "expense", "餐饮", "青屿餐厅", "微信支付", "wechat", "");
        check("sms", "95588", "【工商银行】您尾号1234的银行卡在青屿面包店消费人民币12.70元，余额988.10元。",
                1270, "expense", "餐饮", "青屿面包店", "工商银行 · 1234", "", "");
        check("sms", "95588", "【工商银行】您尾号1234卡快捷支付支出人民币32.80元，余额955.30元。",
                3280, "expense", "", "", "工商银行 · 1234", "", "");
        reject("wechat", "微信支付", "你转账的20元对方已收款", "小张向你收款15.00元", "收款请求：88.00元");
        reject("alipay", "支付宝", "请及时完成支付 50元", "免密支付限额100元");
        reject(null, null, "到账100.00元");
        if (!failures.isEmpty()) throw new AssertionError(failures.size() + "/" + checks + " failed:\n" + String.join("\n", failures));
        System.out.println(checks + " parser fixtures passed");
    }
}
