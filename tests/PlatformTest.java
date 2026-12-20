package cn.qingyu.ledger;

import java.util.ArrayList;
import java.util.List;

/** Synthetic transaction alerts. No installed shopping apps or device access needed. */
public final class PlatformTest {
    private static final List<String> failures = new ArrayList<>();
    private static int checks;

    private static void check(String source, String title, String body, long cents, String type, String category) {
        checks++;
        TransactionParser.Result r = TransactionParser.parse(source, title, body);
        if (r != null && cents == r.cents && type.equals(r.type) && category.equals(r.category)) return;
        failures.add(body + " expected " + type + "/" + category + "/" + cents + ", got "
                + (r == null ? "null" : r.type + "/" + r.category + "/" + r.cents));
    }

    public static void main(String[] args) {
        String[][] merchants = {
            {"美团", "餐饮"}, {"京东", "购物"}, {"京东外卖", "餐饮"}, {"美团酒店", "旅行"},
            {"美团打车", "交通"}, {"京东健康", "医疗"}, {"美团买药", "医疗"}, {"美团优选", "购物"},
            {"小象超市", "购物"}, {"京东话费充值", "通讯"}, {"京东图书", "学习"}, {"滴滴出行", "交通"}
        };
        for (String[] pair : merchants) {
            check("wechat", "微信支付", "你已向" + pair[0] + "支付18.50元", 1850, "expense", pair[1]);
            check("alipay", "交易提醒", "支付成功，实付18.50元，收款方：" + pair[0], 1850, "expense", pair[1]);
        }
        check("wechat", "微信支付凭证", "金额：¥56.00\n商户名称：美团\n商品：酒店住宿",
                5600, "expense", "旅行");
        check("alipay", "支付宝", "已向京东付款22.80元，商品说明：外卖午餐",
                2280, "expense", "餐饮");
        check("bank", "信用卡消费提醒", "尾号1122信用卡消费人民币25元，商户：微信支付-美团买药，可用额度6000元",
                2500, "expense", "医疗");
        check("sms", "95588", "您尾号1234卡消费人民币88.80元，交易对方：支付宝-京东图书。",
                8880, "expense", "学习");
        check("alipay", "交易提醒", "已向京东支付18元，点击领3元电费红包。",
                1800, "expense", "购物");
        check("alipay", "交易提醒", "你有一笔0.01元的支出，点击领3元电费红包。",
                1, "expense", "");
        check("wechat", "微信支付", "支付成功，金额8.50元，订单号：202610123060008",
                850, "expense", "");
        check("wechat", "微信支付", "支付成功，金额：￥12306.00", 1230600, "expense", "");
        check("alipay", "交易提醒", "你已向12306支付128.00元",12800,"expense","旅行");
        check("bank", "交通银行", "消费15.00元，支付方式：京东支付",1500,"expense","");
        check("bank", "工商银行", "通过美团支付消费24元，商户：京东购书",2400,"expense","学习");
        check("alipay","交易提醒","美团月付还款成功12.30元",1230,"transfer","还款");
        check("alipay", "交易提醒", "支出12.30元", 1230, "expense", "");
        check("wechat", "微信支付", "美团外卖退款到账18.50元", 1850, "income", "退款");
        check("alipay", "支付宝", "京东信用卡还款成功，金额300.00元", 30000, "transfer", "还款");
        if (!failures.isEmpty()) throw new AssertionError(String.join("\n", failures));
        System.out.println("Platform notification checks passed: " + checks);
    }
}
