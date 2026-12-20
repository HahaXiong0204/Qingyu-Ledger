package cn.qingyu.ledger;

public final class WalletSourceTest {
    public static void main(String[] args) {
        String[] packages={"com.tencent.mm","com.tencent.wechat","com.eg.android.AlipayGphone","com.alipay.mobile.client"};
        for(int i=0;i<packages.length;i++) {
            String pkg=packages[i],source=WalletSource.forPackage(pkg);
            boolean wx=i<2;
            if(!(wx?"wechat":"alipay").equals(source))throw new AssertionError(pkg);
            TransactionParser.Result result=TransactionParser.parse(source,wx?"微信支付":"交易提醒",
                    wx?"个人收款码到账5.20元":"你有一笔0.01元的支出，点击领3元电费红包。");
            if(result==null || result.cents!=(wx?520:1) || !(wx?"income":"expense").equals(result.type))
                throw new AssertionError("Unexpected transaction from "+pkg);
            if(WalletSource.forPackage(pkg+".other")!=null)throw new AssertionError("unexpected suffix");
        }
        if(WalletSource.forPackage(null)!=null || !"unionpay".equals(WalletSource.forPackage("com.unionpay")))
            throw new AssertionError();
        for(String p:new String[]{"com.sankuai.meituan","com.sankuai.hmeituan","com.jingdong.app.mall",
                "com.jd.hm.mall","com.taobao.taobao","com.xunmeng.pinduoduo","me.ele","com.sdu.didi.psnger","ctrip.android.view"}) {
            String platform=WalletSource.platformForPackage(p);
            if(platform==null || WalletSource.forPackage(p)!=null || WalletSource.platformForPackage(p+".other")!=null ||
                    ExpenseClassifier.classify(platform,"").isEmpty()) throw new AssertionError(p);
        }
        System.out.println("Wallet source routing and synthetic payment samples passed");
    }
}
