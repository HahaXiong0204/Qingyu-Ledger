package cn.qingyu.ledger;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Build;
import android.os.Bundle;
import org.json.JSONObject;

/** Only run on a disposable Android emulator after installing and launching the app. */
public final class CheckCategory extends Instrumentation {
    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        start();
    }

    @Override public void onStart() {
        Bundle result=new Bundle();
        try {
            if(!"ranchu".equals(Build.HARDWARE) || !Build.PRODUCT.startsWith("sdk"))
                throw new IllegalStateException("Requires an Android Studio emulator");
            LedgerDb db=LedgerDb.get(getTargetContext());
            int before=db.all().length();
            long now=System.currentTimeMillis();
            PlatformHints.clear();
            TransactionParser.Result paid=TransactionParser.parse("wechat","微信支付","支付成功，金额16.27元");
            long id=db.record(paid,"wechat","QA-"+now,now);
            if (id<=0)throw new AssertionError("Use a fresh emulator");
            PlatformHints.payment(id,paid.cents,now,true);
            PlatformHints.Match m=PlatformHints.signal(WalletSource.platformForPackage("com.jingdong.app.mall"),
                    "外卖订单","支付成功16.27元",now+700);
            if (m==null || !db.fillPlatform(m) || db.fillPlatform(m))throw new AssertionError("First match only");
            JSONObject hit=db.find(id);
            if(!"餐饮".equals(hit.getString("category")) || !"京东".equals(hit.getString("merchant"))
                    || !"微信支付".equals(hit.getString("channel")) || db.all().length()!=before+1)
                throw new AssertionError("Changed ledger fields");
            TransactionParser.Result other=TransactionParser.parse("alipay","交易提醒","支出人民币24.97元");
            PlatformHints.signal("美团","美团打车","支付成功24.97元",now+1000);
            long otherId=db.record(other,"alipay","QA2-"+now,now+1600);
            PlatformHints.Match late=PlatformHints.payment(otherId,other.cents,now+1600,true);
            if(late==null || !"交通".equals(late.category))throw new AssertionError("Reverse ordering");
            JSONObject edited=db.find(otherId).put("category","学习");
            db.save(edited);
            if(db.fillPlatform(late) || !"学习".equals(db.find(otherId).getString("category"))
                    || db.all().length()!=before+2)throw new AssertionError("Edited entry overwritten");
            result.putString("checks","PASS - classify, preserve channel and edits, no double entry");
            finish(Activity.RESULT_OK,result);
        } catch(Throwable ex) {
            result.putString("error",ex.toString());
            finish(Activity.RESULT_CANCELED,result);
        }
    }
}
