package cn.qingyu.ledger;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Build;
import android.os.Bundle;
import org.json.JSONArray;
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
            checkPendingBatch(db,now,id);
            checkRecovery(db,paid,now,id);
            result.putString("checks","PASS - platform classification, pending batch, rollback, delete and notification recovery");
            finish(Activity.RESULT_OK,result);
        } catch(Throwable ex) {
            result.putString("error",ex.toString());
            finish(Activity.RESULT_CANCELED,result);
        }
    }

    private void checkRecovery(LedgerDb db,TransactionParser.Result paid,long now,long id) throws Exception {
        int before=db.all().length();
        if (db.record(paid,"wechat","QA-"+now,now,true)!=-1 || db.all().length()!=before)
            throw new AssertionError("Existing payment replayed");
        if (!db.delete(id) || db.record(paid,"wechat","QA-"+now,now,true)!=-1 ||
                db.all().length()!=before-1) throw new AssertionError("Deleted payment restored");
        long missed=now-3600000;
        long recovered=db.record(paid,"wechat","missed-"+now,missed,true);
        if (recovered<=0 || db.find(recovered).getLong("time")!=missed ||
                db.record(paid,"wechat","missed-"+now,missed,true)!=-1 || db.all().length()!=before)
            throw new AssertionError("Missed payment must be recovered once at the original time");
    }

    private void checkPendingBatch(LedgerDb db,long time,long classifiedId) throws Exception {
        JSONObject pending = new JSONObject().put("type","expense").put("cents",3700)
                .put("time",time).put("channel","现金").put("merchant","示例商户").put("note","测试备注");
        long first=db.save(pending);
        long second=db.save(pending);
        long income=db.save(new JSONObject(pending.toString()).put("type","income"));
        JSONObject original=db.find(first);
        try {
            db.confirmPending(new JSONArray().put(first).put(-1),"expense","交通");
            throw new AssertionError("Invalid id was accepted");
        } catch (IllegalArgumentException expected) {
            if (!original.toString().equals(db.find(first).toString()))
                throw new AssertionError("Batch did not roll back");
        }
        JSONArray selection=new JSONArray().put(first).put(second).put(first).put(income).put(classifiedId);
        if (db.confirmPending(selection,"expense","交通").size()!=2
                || !original.put("category","交通").toString().equals(db.find(first).toString())
                || !"交通".equals(db.find(second).getString("category"))
                || !"".equals(db.find(income).getString("category"))
                || !"餐饮".equals(db.find(classifiedId).getString("category"))
                || !db.confirmPending(selection,"expense","购物").isEmpty())
            throw new AssertionError("Batch changed an unrelated field or entry");
        if (!db.delete(second) || db.find(second)!=null || db.delete(second))
            throw new AssertionError("Delete did not remove only the selected entry");
    }
}
