package cn.qingyu.ledger;

import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;
import android.provider.Telephony;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONObject;
import org.json.JSONArray;
import org.json.JSONException;

final class Capture {
    static final String[] SOURCES = {"wechat","alipay","bank","sms","unionpay"};
    static final Set<String> BANK_APPS = new HashSet<>(Arrays.asList(
            "com.icbc","com.icbc.elife","com.chinamworld.main","com.chinamworld.bocmbci",
            "com.android.bankabc","cmb.pb","com.cmbchina.ccd.pluto.cmbActivity","com.psbc.mbank",
            "com.bankcomm.Bankcomm","com.bankcomm.maidanba","com.pingan.bank","com.pingan.paces.ccms",
            "com.spdbccc.app","com.spdbccc.app.android","com.spdb.mobilbank","com.cib.cibmb",
            "com.ecitic.bank.mobile","com.citiccard.mobilebank","com.cmbc.cc","cn.com.cmbc.newmbank",
            "com.cebbank.mobile.cemb","com.cgbchina.xpt","com.cgbchina.smartcredit"));
    private static final Pattern FINANCE = Pattern.compile("银行|信用卡|掌上生活|买单吧|动卡空间|发现精彩|全民生活|阳光惠生活|浦大喜奔|兴业生活|工银e生活|农信|农商|农行|建行生活|中银|邮储");
    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("settings",Context.MODE_PRIVATE);
    }
    static boolean granted(Context c) {
        ComponentName listener = new ComponentName(c, PaymentListener.class);
        // Android 8.0 (API 26) lacks the public access check introduced in 8.1.
        if (Build.VERSION.SDK_INT >= 27) try {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            if (nm != null) return nm.isNotificationListenerAccessGranted(listener);
        } catch (RuntimeException | LinkageError ignored) {}
        try {
            String allowed = Settings.Secure.getString(c.getContentResolver(),"enabled_notification_listeners");
            if (allowed != null) for (String name : allowed.split(":"))
                if (listener.equals(ComponentName.unflattenFromString(name))) return true;
        } catch (RuntimeException ignored) {}
        return false;
    }
    static boolean enabled(Context c) { return prefs(c).getBoolean("auto",false); }
    static boolean hasSource(Context c) {
        for (String source : SOURCES) if (prefs(c).getBoolean(source,true)) return true;
        return false;
    }

    // Start at the first authorised connection. Never scan notifications that predate
    // enabling the ledger, a source or an individual bank, even after process death.
    static synchronized void beginWindow(Context c) {
        if (enabled(c) && !prefs(c).contains("since"))
            prefs(c).edit().putLong("since",System.currentTimeMillis()).apply();
    }
    static synchronized void endWindow(Context c) {
        if (prefs(c).contains("since")) prefs(c).edit().remove("since").apply();
    }
    static synchronized void toggle(Context c,String key,boolean value) {
        SharedPreferences p = prefs(c);
        if (p.contains(key) && p.getBoolean(key,false) == value) return;
        SharedPreferences.Editor edit = p.edit().putBoolean(key,value);
        if ("auto".equals(key)) {
            edit.remove("since");
            if (value && PaymentListener.connected && granted(c)) edit.putLong("since",System.currentTimeMillis());
        } else if (key.startsWith("bank:") || Arrays.asList(SOURCES).contains(key)) {
            edit.putLong("since_"+key,System.currentTimeMillis());
        }
        edit.apply();
    }
    static boolean inWindow(Context c,String src,String pkg,long posted,long snapshot) {
        SharedPreferences p = prefs(c);
        long since = p.getLong("since",0);
        return since>0 && posted>=since && posted>=p.getLong("since_"+src,0)
                && posted>=p.getLong("since_bank:"+pkg,0)
                && posted<=snapshot && snapshot-posted<=24*60*60*1000L;
    }
    static boolean usePlatforms(Context c) { return enabled(c) && prefs(c).getBoolean("platforms",false); }
    static boolean prompts(Context c) { return prefs(c).getBoolean("prompt",true); }
    static boolean ask(Context c,String category) {
        return prompts(c) && (category.isEmpty() || prefs(c).getBoolean("promptAll",false));
    }
    static void observed(Context c,String source,long time,String result) {
        if (time < prefs(c).getLong("time_"+source,0)) return;
        prefs(c).edit().putLong("time_"+source,time).putString("result_"+source,result).apply();
    }
    static String source(Context c, String pkg) {
        if (pkg == null || pkg.equals(c.getPackageName())) return null;
        String wallet = WalletSource.forPackage(pkg);
        if (wallet != null) return wallet;
        if (BANK_APPS.contains(pkg)) return "bank";
        try {
            if (pkg.equals(Telephony.Sms.getDefaultSmsPackage(c))) return "sms";
        } catch (RuntimeException ignored) {}
        return null;
    }
    static boolean suggestedBank(String label) {
        return FINANCE.matcher(label).find();
    }
    // Only selected packages are read. Visible bank apps can be added from settings.
    static String resolve(Context c,String pkg) {
        SharedPreferences p = prefs(c);
        String src = source(c,pkg);
        if (src == null && p.getBoolean("bank:"+pkg,false)) src = "bank";
        return src != null && p.getBoolean(src,true) ? src : null;
    }
    static String state(Context c) {
        SharedPreferences p = prefs(c);
        try {
            JSONObject o = new JSONObject();
            try { o.put("customCategories",new JSONArray(p.getString("customCategories","[]"))); }
            catch (JSONException malformed) { o.put("customCategories",new JSONArray()); }
            JSONObject diagnostics = new JSONObject();
            for (String key : SOURCES) {
                o.put(key,p.getBoolean(key,true));
                diagnostics.put(key,new JSONObject().put("time",p.getLong("time_"+key,0))
                        .put("summary",p.getLong("summary_"+key,0))
                        .put("result",p.getString("result_"+key,"")));
            }
            o.put("diagnostics",diagnostics).put("promptAll",p.getBoolean("promptAll",false));
            o.put("platforms",p.getBoolean("platforms",false));
            boolean active=enabled(c), access=granted(c), connected=PaymentListener.connected;
            o.put("auto",active).put("prompt",prompts(c)).put("access",access)
                    .put("connected",connected).put("probe",ListenerProbe.status(c,active,access,connected))
                    .put("background",CaptureService.preferred(c)).put("running",CaptureService.active())
                    .put("restricted",CaptureService.restricted(c))
                    .put("statusVisible",Reminder.canNotify(c,CaptureService.CHANNEL))
                    .put("overlay",Reminder.canOverlay(c)).put("alerts",Reminder.canNotify(c))
                    .put("hidden",p.getBoolean("hidden",false))
                    .put("budget",p.getLong("budget",0))
                    .put("last",p.getLong("last",0));
            return o.toString();
        } catch(JSONException e) { throw new IllegalStateException(e); }
    }
}
