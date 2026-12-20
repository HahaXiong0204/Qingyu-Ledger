package cn.qingyu.ledger;

import java.text.Normalizer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Stateless, offline parser for single RMB transaction notifications. */
public final class TransactionParser {
    private TransactionParser() {}

    public static final class Result {
        public final long cents;
        public final String type, category, merchant, channel, reference, walletHint;

        public Result(long cents, String type, String category, String merchant,
                      String channel, String reference) {
            this(cents, type, category, merchant, channel, reference, "");
        }

        public Result(long cents, String type, String category, String merchant,
                      String channel, String reference, String walletHint) {
            this.cents = cents;
            this.type = type;
            this.category = category;
            this.merchant = merchant;
            this.channel = channel;
            this.reference = reference;
            this.walletHint = walletHint;
        }
    }

    private static final Pattern WECHAT = Pattern.compile(
            "^(?:(?:[\\[【](?:\\d+条(?:消息)?|服务号|服务通知)[\\]】]|(?:服务号|服务通知):) *){0,2}"
            + "[\\[【]?(?:微信支付(?:服务号|\\(服务号\\))?|微信收款(?:助手|商业版)?|收款助手|微信转账助手|微信红包|收款小账本|微信商家助手|财付通)"
            + "(?=$|[ ,:¥0-9\\]】\\n]|凭证|通知|成功|收款|到账|转账)");
    private static final Pattern WECHAT_CONTAINER = Pattern.compile(
            "^(?:微信|服务号|服务通知|微信服务通知|微信 *[·-] *服务通知)?$");
    private static final Pattern BANK = Pattern.compile(
            "中国邮政储蓄银行|邮储银行|工商银行|建设银行|农业银行|交通银行|中国银行|招商银行|中信银行|"
            + "民生银行|光大银行|浦发银行|浦东发展银行|平安银行|广发银行|华夏银行|兴业银行|"
            + "浙商银行|北京银行|上海银行|宁波银行|江苏银行|南京银行|农商银行|农村商业银行|信用社|"
            + "工行|农行|建行|中行|交行|招行|邮储|广发信用卡|掌上生活");
    private static final Pattern SERVICE_NUMBER = Pattern.compile("^(?:\\+?86)?(?:95\\d{3,18}|106\\d{4,18})(?:\\D|$)");

    // Don't turn chat messages, one-time codes, marketing or a pending operation into a bill.
    private static final Pattern INVALID = Pattern.compile(
            "验证码|校验码|动态码|动态密码|一次性密码|安全码|短信口令|授权码|登录码|"
            + "失败|不成功|未成功|未完成|已取消|已撤销|已撤回|已拒绝|拒付|冲正|交易关闭|"
            + "美元|美金|日元|港元|港币|英镑|欧元|韩元|新台币|澳门币|澳元|加元|泰铢|USD|HKD|EUR|GBP|JPY|\\$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern EXCLUDE = Pattern.compile(
            "对方已(?:经)?(?:收款|领取|接收)|已被对方(?:领取|收取|接收)|收款请求|向你收款|向您收款|"
            + "请(?:您)?(?:及时|尽早|立即|按时|在.{1,12}前)(?:完成)?(?:付款|支付|还款)|"
            + "付款码(?:开通|额度|限额)|免密支付(?:开通|额度|限额)|余额提醒|额度调整|支付提醒[: ]*请|"
            + "待(?:支付|付款|确认|收款|领取|入账|到账|处理|还款|接收)|有待接收|请(?:您)?(?:尽快)?(?:支付|付款|收款|确认|领取|还款)|"
            + "未(?:支付|付款|收款|入账|到账)|尚未|正(?:在)?(?:支付|转账|退款|处理)|"
            + "(?:支付|付款|还款|转账|退款|入账|处理|审核|受理)中|已受理|申请退款|退款申请|已发起退款|预计|将在|即将|将于|预授权|"
            + "还款提醒|还款日提醒|账单提醒|本期应还|最低还款|已出账单|账单已出|应还金额|到期还款|还款计划|账单到账|"
            + "点击领|领取优惠|最高可得|红包待领|抵扣券|代金券到账|优惠券到账|退订回|消费满|支付满|满额即|有机会获得|"
            + "(?:话费|电费|水费|加油|外卖|出行|购物|缴费|支付|消费)红包");
    // A marketing suffix can itself contain an amount, a direction ("到账") and
    // category keywords. Exclude it before every field is extracted, not just amount().
    private static final Pattern OFFER = Pattern.compile(
            "(?:点击|点此|戳此|立即|马上|前往|扫码|免费|限时|还可|现在可)(?:去|可|再|免费)?(?:领|抽|抢|赢|享)"
            + "|(?:^|[,;。!?:、|\\n (【]) *(?:"
            + "(?:请|去|快来|记得|可|再|赶快|快去|还能|即可)?领(?:取)?(?= *[¥0-9]|红包|好礼|优惠)"
            + "|(?:赠送|赠你|送你|奖励你) *[¥0-9.,]+ *元[^,;\\n]{0,8}(?:红包|券)"
            + "|最高可得|有机会获得|支付满|消费满|满额即"
            + "|(?:[¥0-9.,]+ *元)?(?:话费|电费|水费|加油|外卖|出行|购物|缴费|支付|消费)(?:红包|优惠券|抵扣券|代金券)"
            + "|(?:[¥0-9.,]+ *元)?(?:红包|优惠券|抵扣券|代金券)(?:待领|可领|等你|即将|已发放))");

    private static final Pattern REPAY = Pattern.compile(
            "信用卡还款|还信用卡|白条还款|花呗还款|借呗还款|月付还款|还款(?:成功|入账|到账|支出|收入|扣款|人民币)|(?:已|成功|自动|主动|跨行|收到)还款|偿还信用卡");
    private static final Pattern INTERNAL = Pattern.compile(
            "本人账户间|同名账户互转|内部转账|转账给自己|转入余额宝|余额宝转入|余额宝转出|转出至本人|转入零钱通|零钱通转出|提现成功|提现到账|提现已到账");
    private static final Pattern REFUND = Pattern.compile("退款|退回|退还|退货入账|消费撤销成功");
    private static final Pattern CREDIT = Pattern.compile(
            "收入|入账|到账|到帐|进账|收款(?!人|方|助手|账户|账号|商家|银行|单位|码|商业版)|"
            + "收钱|收到(?:[ :¥0-9]|人民币|款项|来自|[^,;\\n]{1,24}的(?:转账|汇款|付款|红包))|"
            + "(?:向|给)(?:您|你)付款|转入|存入|汇入|存现|代发|工资|薪资|奖金|结息|领取了.{0,20}红包");
    private static final Pattern POSTED_CHARGE = Pattern.compile("(?:消费|扣款|支付成功|支出)[^\\n,;]{0,24}入账");
    private static final Pattern DEBIT = Pattern.compile(
            "支出|消费|付款(?!人|方|账户|账号|银行|单位|码)|扣款|转出|汇出|支取|取款|取现|缴费|扣费|代扣|扣收|"
            + "实付|扫码付|(?:快捷|扫码|网上|在线|移动|无卡)支付|支付(?:凭证|成功|金额|支出|完成|给|了|人民币|款项)|已支付|已付|转账成功|"
            + "向[^\\n,;]{1,36}?(?:支付|付款|转账)|(?:支付|转账)(?=[: ¥+\\-0-9])");
    private static final Pattern INCOMING_PENDING = Pattern.compile("(?:向|给)(?:您|你)转账|转账给(?:您|你)|发来一笔转账");
    private static final Pattern SETTLED = Pattern.compile("已收款|收款成功|已收到|到账|到帐|入账|已存入");

    // NFKC maps full-width numbers, punctuation and ￥ into their common forms.
    private static final Pattern MONEY = Pattern.compile(
            "(?<![0-9.])([+\\-−]?) *(人民币|CNY|RMB|¥)? *([+\\-−]?)"
            + "(\\d{1,3}(?:,\\d{3}){1,3}|\\d{1,12})(?:\\.(\\d{1,2}))?"
            + "(?!\\d|\\.\\d|,\\d) *(元|人民币|CNY|RMB)?", Pattern.CASE_INSENSITIVE);
    private static final Pattern LABEL = Pattern.compile(
            "(?:金额(?:\\(元\\))?|实际支付|实付|到账|支付成功|收款成功|付款成功|支出|收入)[: ]*$");
    private static final Pattern NON_TRANSACTION = Pattern.compile(
            "(?:余额(?!宝)|结余|可用|额度|限额|积分|累计|共计|合计|总计|优惠|原价|折扣|立减|减免|节省|手续费|服务费|应付|返券|满减|红包抵扣|券面值)"
            + "[^,;\\n。:0-9]{0,8}[: ]*$");
    private static final Pattern SETTLED_AMOUNT = Pattern.compile(
            "(?:实(?:际)?付(?:款)?|实(?:际)?支付|实际到账|实收|退款|退回|退还)(?:金额|款项)?[: ]*$");
    private static final Pattern REFERENCE = Pattern.compile(
            "(?:交易流水号|交易号|支付单号|交易单号|交易编号|订单编号|商户单号|订单号|流水号)[: ]*([A-Za-z0-9_-]{6,64})(?![A-Za-z0-9_-])");
    private static final Pattern TAIL = Pattern.compile(
            "(?:尾号(?:为)?|末四位|卡号末四位|卡\\(?\\*{2,}|卡\\(|账户\\()[: ]*(\\d{4})(?!\\d)");
    private static final Pattern CARD = Pattern.compile("信用卡|贷记卡|可用额度|掌上生活");

    private static final String WALLET = "(?:财付通|微信支付|支付宝(?:\\(中国\\)网络技术有限公司)?|云闪付|银联在线支付)";
    private static final Pattern[] MERCHANT = {
            Pattern.compile("(?:商户(?:全称|名称)?|商家(?:名称)?|交易对方|对方户名|交易地点|消费地点|收款方|收款人|付款方|付款人)[: ]+([^,;。\\n|]{1,36})"),
            Pattern.compile("(?:向|在)([^,;。\\n|]{1,36}?)(?:成功)?(?:支付|付款|消费|转账|刷卡)"),
            Pattern.compile(WALLET + "[-—*:· ]+([^,;。\\n|]{1,36}?)(?:消费|支付|支出|扣款|交易|转账|[,;。\\n|]|$)"),
            Pattern.compile("(?:付款给|支付给|转账给|元给|来自)[: ]*([^,;。\\n|]{1,36})"),
            Pattern.compile("收到(?:来自)?([^,;。\\n|]{1,26}?)的(?:转账|款项|付款|红包)")
    };
    private static final Pattern MERCHANT_PREFIX = Pattern.compile("^(?:" + WALLET + "|特约)[-—*:· ]*");
    private static final Pattern MERCHANT_END = Pattern.compile(
            "(?:\\s*(?:支付金额|付款金额|收款金额|交易金额|订单号|交易号|交易时间|商品说明|商品名称|商品:|付款方式|支付方式|人民币|¥|[: ]?\\d+(?:\\.\\d+)?元)).*$");
    private static final Pattern UNSAFE_MERCHANT = Pattern.compile(
            "\\d{7}|://|尾号|余额|账户|卡号|^\\d|收款码|收钱码|到账|入账|收款助手|"
            + "(?:收款|付款|支付|转账|交易)(?:凭证|成功|通知|提醒)|"
            + "^(?:你|您|我|对方|商家|个人|他人|收款方|银行卡|零钱|信用卡|中国银联|微信|交易|支付|消费|转账|收款|成功|已成功|[你您]?有一笔)$");


    /** Returns null when the sender, amount or transaction state is ambiguous. */
    public static Result parse(String source, String title, String text) {
        if (source == null || (title != null && title.length() > 256)
                || (text != null && text.length() > 2048)) return null;
        String heading = normalize(title);
        String body = normalize(text);
        if (!trusted(source, heading, body)) return null;
        String message = (heading + "\n" + body).trim();
        if (INVALID.matcher(message).find()) return null;
        Matcher offer = OFFER.matcher(message);
        if (offer.find()) message = message.substring(0, offer.start()).trim();
        if (EXCLUDE.matcher(message).find()) return null;
        if (INCOMING_PENDING.matcher(message).find() && !SETTLED.matcher(message).find()) return null;

        long cents = amount(message);
        if (cents <= 0) return null;
        String type;
        String category;
        String merchant = merchant(message);
        // Remove service labels before looking for verbs (e.g. 微信支付 is not proof of a debit).
        String event = message.replace("微信支付凭证", "支付完成").replace("微信支付成功", "支付成功")
                .replaceAll("微信支付(?= *[¥0-9]|人民币)", "支付").replace("微信支付", "")
                .replace("支付宝", "").replace("微信收款助手", "").replace("收款助手", "").replace("微信收款商业版", "");
        if (REPAY.matcher(event).find()) {
            type = "transfer";
            category = "还款";
        } else if (INTERNAL.matcher(event).find()) {
            type = "transfer";
            category = "转账";
        } else if (REFUND.matcher(event).find()) {
            type = "income";
            category = "退款";
        } else if (CREDIT.matcher(event).find() && !POSTED_CHARGE.matcher(event).find()) {
            type = "income";
            category = incomeCategory(event);
            if (category.isEmpty() && source.equals("wechat")
                    && contains(message, "收款助手", "微信收款商业版", "微信支付收款")) category = "收款";
        } else if (DEBIT.matcher(event).find()) {
            type = "expense";
            category = ExpenseClassifier.classify(merchant, event);
        } else {
            return null;
        }
        String hint = walletHint(source, message);
        return new Result(cents, type, category, merchant, channel(source, message, hint),
                first(REFERENCE, message), hint);
    }

    private static String normalize(String input) {
        if (input == null) return "";
        return Normalizer.normalize(input, Normalizer.Form.NFKC)
                .replaceAll("[\\u200b-\\u200f\\ufeff]", "")
                .replaceAll("[ \\t]+", " ").replace('\r', '\n').trim();
    }

    private static boolean trusted(String source, String heading, String body) {
        switch (source) {
            case "wechat":
                return WECHAT.matcher(heading).find() || (WECHAT_CONTAINER.matcher(heading).matches()
                        && WECHAT.matcher(body).find());
            case "sms":
                if (heading.matches("^(?:\\+?86)?1[3-9]\\d{9}.*")) return false;
                if (heading.matches("^(?:\\+?86)?106\\d+.*") && !BANK.matcher(body).find()
                        && !body.contains("银行】") && !body.contains("尾号")) return false;
                if (SERVICE_NUMBER.matcher(heading).find() || BANK.matcher(heading).find()
                        || heading.contains("银行") || heading.contains("信用卡")) return true;
                return (heading.isEmpty() || heading.equals("短信") || heading.equals("信息"))
                        && (BANK.matcher(body).find() || body.contains("银行】"));
            case "alipay":
            case "bank":
            case "unionpay":
                return true;
            case "other":
                return WECHAT.matcher(heading).find() || BANK.matcher(heading).find()
                        || heading.contains("银行") || heading.startsWith("支付宝")
                        || heading.startsWith("云闪付") || heading.startsWith("信用卡");
            default:
                return false;
        }
    }

    private static long amount(String message) {
        Matcher money = MONEY.matcher(message);
        long selected = 0;
        int rank = 0;
        boolean ambiguous = false;
        while (money.find()) {
            String before = message.substring(Math.max(0, money.start() - 24), money.start()).trim();
            if (money.group(2) == null && money.group(6) == null) {
                if (!LABEL.matcher(before).find()) continue;
                // A date directly after "支付成功" is not an unlabelled amount.
                if (money.end() < message.length() && "-/:年月日时分笔人".indexOf(message.charAt(money.end())) >= 0) continue;
            }
            if (money.group(2) == null && money.start() > 1 && message.charAt(money.start() - 1) == ','
                    && Character.isDigit(message.charAt(money.start() - 2))) continue;
            if (NON_TRANSACTION.matcher(before).find()) continue;
            String integer = money.group(4).replace(",", "");
            if (integer.length() > 9) return 0;
            String fraction = money.group(5);
            long value = Long.parseLong(integer) * 100 +
                    (fraction == null ? 0 : Integer.parseInt((fraction + "0").substring(0, 2)));
            int priority = SETTLED_AMOUNT.matcher(before).find() ? 2 : 1;
            if (priority > rank) {
                selected = value;
                rank = priority;
                ambiguous = false;
            } else if (priority == rank && selected != value) {
                ambiguous = true;
            }
        }
        return ambiguous ? 0 : selected;
    }

    private static String incomeCategory(String message) {
        if (contains(message, "工资", "薪资", "薪酬", "代发薪")) return "工资";
        if (contains(message, "奖金", "年终奖")) return "奖金";
        if (contains(message, "利息", "结息", "理财收益", "基金收益", "余额宝收益", "分红")) return "理财";
        if (message.contains("红包")) return "红包";
        if (contains(message, "收款成功", "收款到账", "成功收款", "微信收款", "二维码收款", "收钱码", "收款码")) return "收款";
        return "";
    }


    private static String merchant(String message) {
        for (Pattern pattern : MERCHANT) {
            Matcher match = pattern.matcher(message);
            while (match.find()) {
                String raw = MERCHANT_PREFIX.matcher(match.group(1).trim()).replaceFirst("");
                String value = MERCHANT_END.matcher(raw).replaceFirst("").trim();
                if (!value.isEmpty() && value.length() <= 30 && !UNSAFE_MERCHANT.matcher(value).find()) return value;
            }
        }
        return "";
    }

    private static String walletHint(String source, String message) {
        if (source.equals("wechat") || source.equals("alipay") || source.equals("unionpay")) return source;
        if (contains(message, "微信", "财付通", "腾讯支付")) return "wechat";
        if (message.contains("支付宝")) return "alipay";
        if (message.contains("云闪付")) return "unionpay";
        return "";
    }

    private static String channel(String source, String message, String hint) {
        if (!source.equals("bank") && !source.equals("sms")) {
            if (hint.equals("wechat")) return "微信支付";
            if (hint.equals("alipay")) return "支付宝";
            if (hint.equals("unionpay")) return "云闪付";
        }
        Matcher bank = BANK.matcher(message);
        String name = bank.find() ? bank.group() : "";
        if (name.equals("掌上生活")) name = "招商银行";
        if (CARD.matcher(message).find() && !name.endsWith("信用卡")) name += "信用卡";
        if (name.isEmpty()) name = "银行卡";
        String tail = first(TAIL, message);
        return tail.isEmpty() ? name : name + " · " + tail;
    }

    private static boolean contains(String message, String... keywords) {
        for (String keyword : keywords) if (message.contains(keyword)) return true;
        return false;
    }

    private static String first(Pattern pattern, String message) {
        Matcher match = pattern.matcher(message);
        return match.find() ? match.group(1) : "";
    }
}
