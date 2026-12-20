package cn.qingyu.ledger;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class ExpenseClassifier {
    private ExpenseClassifier() {}

    private static String clean(String text) {
        if (text == null || text.isEmpty()) return "";
        String value = Normalizer.normalize(text.substring(0, Math.min(text.length(), 4096)),
                Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        for (Pattern exclusion : CategoryPatterns.EXCLUSIONS)
            value = exclusion.matcher(value).replaceAll(" ");
        return value.trim();
    }

    static String classify(String merchant, String message) {
        String context = clean(message);
        Matcher product = CategoryPatterns.PRODUCT.matcher(context);
        String[] fields = {product.find() ? product.group(1) : "", clean(merchant), context};
        for (CategoryPatterns[] tier : CategoryPatterns.TIERS) {
            for (String field : fields) {
                if (field.isEmpty()) continue;
                for (CategoryPatterns rule : tier)
                    if (rule.name.equals(field) || rule.pattern.matcher(field).find()) return rule.name;
            }
        }
        return "";
    }
}
