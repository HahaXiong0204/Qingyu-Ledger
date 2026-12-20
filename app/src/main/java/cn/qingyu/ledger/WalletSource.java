package cn.qingyu.ledger;

/** Routes only notifications actually delivered to the Android listener.
 * HarmonyOS bundle names: Huawei document icons_designguide_scope_thirdicons-0000002771946006.
 * A mapping cannot subscribe to native HarmonyOS notifications.
 */
final class WalletSource {
    private WalletSource() {}
    static String forPackage(String pkg) {
        if (pkg == null) return null;
        switch (pkg) {
            case "com.tencent.mm":
            case "com.tencent.wechat": return "wechat";
            case "com.eg.android.AlipayGphone":
            case "com.alipay.mobile.client": return "alipay";
            case "com.unionpay": return "unionpay";
            default: return null;
        }
    }

    // Only eligible for matching against a real payment, never an independent ledger source.
    static String platformForPackage(String pkg) {
        if (pkg == null) return null;
        switch (pkg) {
            case "com.sankuai.meituan":
            case "com.sankuai.hmeituan": return "美团";
            case "com.sankuai.meituan.takeoutnew": return "美团外卖";
            case "com.jingdong.app.mall":
            case "com.jd.hm.mall": return "京东";
            case "com.taobao.taobao":
            case "com.taobao.taobao4hmos": return "淘宝";
            case "com.xunmeng.pinduoduo":
            case "com.xunmeng.pinduoduo.hos": return "拼多多";
            case "me.ele": return "淘宝闪购";
            case "com.sdu.didi.psnger":
            case "com.sdu.didi.hmos.psnger": return "滴滴出行";
            case "ctrip.android.view":
            case "com.ctrip.harmonynext": return "携程";
            default: return null;
        }
    }
}
