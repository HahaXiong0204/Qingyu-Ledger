package cn.qingyu.ledger;

import java.util.Arrays;

/** Plain JVM regression checks. All test notifications share a direction and amount. */
public final class DedupTest {
    private static int checks;

    private static Dedup notice(long offset, String source, String hint, String event, String ref,
                                String merchant, String channel) {
        return Dedup.fingerprint(1_800_000_000_000L + offset, source, hint, event, ref, merchant, channel);
    }

    private static Dedup saved(long id, Dedup f) {
        return new Dedup(id, f.time, f.source, f.wallet, f.event, f.key,
                f.ref, f.merchant, f.bank, f.card);
    }

    private static void check(String description, long expected, Dedup current, Dedup... prior) {
        long actual = current.match(Arrays.asList(prior));
        if (actual != expected) throw new AssertionError(description + " expected " + expected + ", got " + actual);
        checks++;
    }

    public static void main(String[] args) {
        String c = "招商银行信用卡 · 1234";
        Dedup first = saved(1, notice(0, "wechat", "", "wx1\na", "1234567890", "青屿咖啡", "微信支付"));
        Dedup second = saved(2, notice(1800, "wechat", "", "wx2\nb", "1234567891", "青屿咖啡", "微信支付"));
        Dedup card = saved(1, notice(3000, "bank", "wechat", "card1\na", "45670001", "", c));
        Dedup sameStore = notice(4300, "bank", "", "card2\nb", "", "青屿 咖啡", c);
        Dedup nextCard = notice(4400, "bank", "wechat", "card3\nc", "45670002", "", c);
        check("first notification", 0, first);
        check("same reference, new notification", 1,
                notice(50_000, "wechat", "", "wx3\nc", "1234567890", "", "微信支付"), first);
        check("same reference outside history", 0,
                notice(Dedup.HISTORY_MS + 1, "wechat", "", "wx3\nc", "1234567890", "", ""), first);
        check("same exact event", 1, notice(7500, "wechat", "", "wx1\na", "", "", ""), first);
        check("repeat with new reference", 0, notice(100, "wechat", "", "wx1\na", "1234567891", "", ""), first);
        check("notification updated", 1, notice(500, "wechat", "", "wx1\nb", "", "", ""), first);
        check("reused status key", 0, notice(3200, "wechat", "", "wx1\nb", "", "", ""), first);
        check("same merchant, different notification", 0, notice(300, "wechat", "", "wx4\nd", "", "青屿咖啡", ""), first);
        check("different merchants", 0, notice(150, "wechat", "", "wx1\nb", "", "青屿书店", ""), first);
        check("same wallet hint", 1, card, first);
        check("bank first", 1, first, card);
        check("normalized merchant", 1, sameStore, first);
        check("same amount only", 0, notice(1500, "bank", "", "x", "", "", c), first);
        check("same merchant outside window", 0, notice(61000, "bank", "wechat", "x", "", "青屿咖啡", c), first);
        check("different wallet", 0, notice(1500, "alipay", "", "x", "", "青屿咖啡", "支付宝"), first);
        check("wallet hint conflict", 0, notice(1500, "bank", "alipay", "x", "", "青屿咖啡", c), first);
        check("bank and SMS same card", 1, notice(5000, "sms", "", "y", "", "", "招商银行 · 1234"), card);
        check("different bank", 0, notice(5000, "sms", "", "y", "", "", "交通银行 · 1234"), card);
        check("different card", 0, notice(5000, "sms", "wechat", "y", "", "", "招商银行 · 5678"), card, first);
        check("third source with conflicting merchant", 0,
                notice(5000, "sms", "", "y", "", "青屿书店", c), card, first);
        check("no transitive duplicate", 0, second, card, first);
        check("bank notices matched one-to-one", 2, nextCard, card, second, first);
        check("closest wallet among equal candidates", 2, card, second, first);
        if (first.ref.contains("1234567890") || first.event.equals("wx1\na") || first.merchant.contains("青屿"))
            throw new AssertionError("raw identifiers retained");
        System.out.println("DedupTest: " + checks + " matching checks and fingerprint privacy passed.");
    }
}
