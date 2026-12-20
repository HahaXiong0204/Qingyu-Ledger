package cn.qingyu.ledger;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Notification fingerprints only. Manual entries never participate in matching. */
final class Dedup {
    static final long HISTORY_MS = 48 * 60 * 60 * 1000L;
    private static final Pattern CARD = Pattern.compile("(?:^|[^0-9])([0-9]{4})$");

    final long id, time;
    final String source, wallet, event, key, ref, merchant, bank, card;

    Dedup(long id, long time, String source, String wallet, String event, String key,
          String ref, String merchant, String bank, String card) {
        this.id = id;
        this.time = time;
        this.source = source;
        this.wallet = wallet;
        this.event = event;
        this.key = key;
        this.ref = ref;
        this.merchant = merchant;
        this.bank = bank;
        this.card = card;
    }

    static Dedup fingerprint(long time, String source, String walletHint, String eventKey,
                             String reference, String merchant, String channel) {
        String wallet = isWallet(source) ? source : walletHint;
        int split = eventKey.indexOf('\n');
        String key = split > 0 ? eventKey.substring(0, split) : "";
        Matcher card = CARD.matcher(channel);
        String tail = card.find() ? card.group(1) : "";
        String bank = channel.replaceAll("信用卡|借记卡|储蓄卡|银行卡|[·0-9\\s]", "");
        if (!bank.contains("银行")) bank = "";
        String name = merchant.toLowerCase(Locale.ROOT).replaceAll("[\\p{P}\\s　]", "");
        return new Dedup(0, time, source, wallet, hash(eventKey), hash(key),
                hash(reference), hash(name), hash(bank), hash(tail));
    }

    static String hash(String text) {
        if (text.isEmpty()) return "";
        try {
            byte[] bytes = MessageDigest.getInstance("SHA-256")
                    .digest(text.getBytes(StandardCharsets.UTF_8));
            StringBuilder result = new StringBuilder(64);
            for (byte b : bytes) result.append(Integer.toHexString(0x100 | (b & 255)), 1, 3);
            return result.toString();
        } catch (NoSuchAlgorithmException impossible) {
            throw new AssertionError(impossible);
        }
    }

    private static boolean isWallet(String source) {
        return source.equals("wechat") || source.equals("alipay") || source.equals("unionpay");
    }

    private static boolean same(String a, String b) {
        return !a.isEmpty() && a.equals(b);
    }

    private static boolean conflict(String a, String b) {
        return !a.isEmpty() && !b.isEmpty() && !a.equals(b);
    }

    private boolean conflictsWith(Dedup other) {
        return conflict(wallet, other.wallet) || conflict(merchant, other.merchant)
                || conflict(card, other.card) || conflict(bank, other.bank);
    }

    // Caller prefilters by direction and cents. A second payment from the same wallet
    // cannot be absorbed by a bank message already paired with a previous payment.
    long match(List<Dedup> previous) {
        Set<Long> blocked = new HashSet<>();
        long refreshed = 0;
        for (Dedup p : previous) {
            long age = Math.abs(time - p.time);
            if (age > HISTORY_MS) continue;
            if (same(ref, p.ref) && !conflict(wallet, p.wallet)) return p.id;
            if (source.equals(p.source)) {
                blocked.add(p.id);
                if (conflict(ref, p.ref)) continue;
                if (age <= 15_000 && same(event, p.event)) return p.id;
                // Replacement notifications often fill in details immediately after posting.
                if (age <= 2_000 && same(key, p.key) && !conflictsWith(p)
                        && refreshed == 0) refreshed = p.id;
            }
            if (conflictsWith(p)) blocked.add(p.id);
        }
        if (refreshed != 0) return refreshed;
        long best = 0, score = 0;
        for (Dedup p : previous) {
            long age = Math.abs(time - p.time);
            if (age > 60_000 || blocked.contains(p.id)) continue;
            if (source.equals("other") || p.source.equals("other")) continue;
            // Bank and wallet transaction numbers frequently use different namespaces.
            if (!isWallet(source) && !isWallet(p.source) && conflict(ref, p.ref)) continue;
            int evidence = (same(merchant, p.merchant) ? 4 : 0)
                    + (same(card, p.card) ? 2 : 0) + (same(wallet, p.wallet) ? 1 : 0);
            if (evidence == 0) continue;
            long rank = evidence * 60_001L - age;
            if (rank > score) {
                best = p.id;
                score = rank;
            }
        }
        return best;
    }
}
