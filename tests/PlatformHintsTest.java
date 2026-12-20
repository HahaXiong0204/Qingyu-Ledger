package cn.qingyu.ledger;

public final class PlatformHintsTest {
    private static int checks;

    private static void expect(boolean ok,String reason) {
        checks++;
        if (!ok) throw new AssertionError(reason);
    }

    private static void matched(PlatformHints.Match m,long id,String merchant,String category) {
        expect(m!=null && m.id==id && m.cents==1290 && merchant.equals(m.merchant)
                && category.equals(m.category),merchant+" / "+category+" / "+id);
    }

    private static PlatformHints.Match jd(long now) {
        return PlatformHints.signal("京东","支付成功","您的订单已支付12.90元",now);
    }

    public static void main(String[] args) {
        PlatformHints.clear();
        expect(jd(1000)==null,"platform signal alone");
        matched(PlatformHints.payment(1,1290,11000,true),1,"京东","购物");
        expect(jd(11001)==null && PlatformHints.payment(2,1290,11002,true)==null,"single use");
        expect(PlatformHints.payment(3,1290,22000,true)==null,"payment alone");
        matched(PlatformHints.signal("美团","打车","车费付款成功 ￥12.90",22500),3,"美团","交通");
        PlatformHints.clear();
        PlatformHints.signal("京东","外卖订单","支付成功12.90元",5000);
        expect(PlatformHints.payment(4,1289,5050,true)==null,"exact cents");
        matched(PlatformHints.payment(5,1290,5060,true),5,"京东","餐饮");
        PlatformHints.clear();
        PlatformHints.payment(6,1290,2000,true);
        expect(jd(12001)==null,"expired payment");
        expect(PlatformHints.payment(7,1290,22002,true)==null,"expired signal");
        PlatformHints.clear();
        PlatformHints.payment(8,1290,4000,true);
        PlatformHints.payment(9,1290,4001,true);
        expect(jd(4200)==null,"ambiguous payments");
        PlatformHints.clear();
        jd(5000);
        PlatformHints.signal("美团","支付成功","金额12.90元",5100);
        expect(PlatformHints.payment(10,1290,5200,true)==null,"competing signals");
        PlatformHints.clear();
        jd(6000);
        expect(PlatformHints.payment(11,1290,6100,false)==null,"existing category");
        expect(PlatformHints.payment(12,1290,6101,true)==null,"do not recycle unmatched signal");
        PlatformHints.clear();
        PlatformHints.payment(13,1290,6100,false);
        expect(jd(6500)==null,"ineligible payment first");
        PlatformHints.clear();
        jd(7000);
        PlatformHints.clear();
        expect(PlatformHints.payment(14,1290,7200,true)==null,"disabled and re-enabled");

        for (String text:new String[]{
                "下单成功，订单金额12.90元","交易成功12.90元","待付款12.90元","商家已接单，支付成功12.90元",
                "京东订单支付成功，物流编号123456，实付12.90元","支付成功12.90元，去领取优惠券",
                "支付成功12.90元，点击领3元电费红包","退款成功12.90元","支付成功12.90元，已退回",
                "支付成功12.90元，验证码123456","支付成功12.90元，其他金额20元","信用卡还款支付成功12.90元",
                "支付成功12.90元，支付成功12.90元","支付成功后赠12.90元","支付成功可领12.90元","如已支付12.90元请忽略",
                "他人代付支付成功12.90元","对方已支付12.90元","话费充值支付成功12.90元","未支付成功12.90元",
                "支付成功12.90美元","支付成功12.90","支付成功","余额12.90元"}) {
            PlatformHints.clear();
            PlatformHints.payment(15,1290,10000,true);
            expect(PlatformHints.signal("京东","订单提醒",text,10100)==null,text);
        }
        PlatformHints.clear();
        System.out.println("Platform hint checks passed: "+checks);
    }
}
