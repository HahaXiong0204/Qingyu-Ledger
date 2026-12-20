package cn.qingyu.ledger;

import java.text.Normalizer;
import java.util.LinkedHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Short-lived evidence for an existing debit. No ledger writes or notification text retained. */
final class PlatformHints {
    private PlatformHints() {}
    static final long WINDOW = 10_000L;
    private static final int LIMIT = 64;
    private static final Pattern PAID = Pattern.compile(
            "(?:支付|付款|扣款|扣费)(?:已)?成功|已(?:完成|成功)?(?:付款|支付|扣款|扣费)|支付已完成");
    private static final Pattern RMB = Pattern.compile(
            "(?:人民币|CNY|RMB|¥) *[0-9][0-9,.]{0,16}|[0-9][0-9,.]{0,16} *元", Pattern.CASE_INSENSITIVE);
    private static final Pattern EXCLUDE = Pattern.compile(
            "退款|售后|退回|退还|撤销|取消|还款|充值|提现|转账|收款|收钱|到账|入账|代付|他人|对方|买家|顾客|客户|好友|亲友|"
            + "验证|密码|口令|预授权|未支付|未付款|待付|待支付|尚未|应付|失败|多笔|合计|未扣|若已|如已|成功后|成功即可|"
            + "物流|签收|包裹|快递|运单|发货|出库|派送|配送|送达|取件|取餐|提货|骑手|备餐|已接单|"
            + "红包|优惠|代金券|领|限时|立享|再享|可享|有机会|可得|抽奖|免费|免单|返现|奖励|赠|活动|福利|促销|广告");

    static final class Match {
        final long id, cents;
        final String merchant, category;
        private Match(long id, long cents, String merchant, String category) {
            this.id=id; this.cents=cents; this.merchant=merchant; this.category=category;
        }
    }

    private static final class Slot {
        final long time;
        final Match candidate; // null blocks ambiguous or already consumed amounts
        Slot(long time, Match candidate) { this.time=time; this.candidate=candidate; }
    }
    private static final LinkedHashMap<Long,Slot> recent = new LinkedHashMap<>();

    static synchronized void clear() { recent.clear(); }
    static synchronized void expire(long now) {
        recent.values().removeIf(slot -> Math.abs(now-slot.time)>WINDOW);
    }

    static synchronized Match payment(long entryId,long cents,long now,boolean eligible) {
        if (entryId<=0 || cents<=0) return null;
        return pair(cents,now,eligible ? new Match(entryId,cents,"","") : null);
    }

    // Caller resolves the platform name from a user-enabled package allowlist.
    static synchronized Match signal(String platformName,String title,String body,long now) {
        if (platformName==null || platformName.trim().isEmpty() || platformName.length()>30
                || (title!=null && title.length()>256) || (body!=null && body.length()>2048)) return null;
        String text = Normalizer.normalize((title==null?"":title)+"\n"+(body==null?"":body),Normalizer.Form.NFKC);
        if (!PAID.matcher(text).find() || EXCLUDE.matcher(text).find()) return null;
        Matcher amount = RMB.matcher(text);
        if (!amount.find() || amount.find()) return null;
        TransactionParser.Result r = TransactionParser.parse("alipay",title,body);
        if (r==null || !"expense".equals(r.type)) return null;
        String category = ExpenseClassifier.classify(platformName,text);
        return pair(r.cents,now,category.isEmpty() ? null : new Match(0,r.cents,platformName,category));
    }

    private static Match pair(long cents,long now,Match next) {
        expire(now);
        Slot old = recent.remove(cents);
        if (old==null) {
            if (recent.size()>=LIMIT) recent.remove(recent.keySet().iterator().next());
            recent.put(cents,new Slot(now,next));
            return null;
        }
        // A second event always consumes the first, including same-side or ineligible events.
        recent.put(cents,new Slot(Math.max(old.time,now),null));
        Match prior=old.candidate;
        if (prior==null || next==null || (prior.id==0)==(next.id==0)) return null;
        Match hint=prior.id==0?prior:next;
        return new Match(prior.id==0?next.id:prior.id,cents,hint.merchant,hint.category);
    }
}
