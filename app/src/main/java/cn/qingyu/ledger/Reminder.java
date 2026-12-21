package cn.qingyu.ledger;

import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.*;
import android.widget.*;
import android.service.notification.StatusBarNotification;
import org.json.JSONObject;
import java.util.Locale;
import java.util.Set;

/** An entry is already persisted before a reminder is considered. Called on the main thread. */
final class Reminder {
    static final String CHANNEL = "uncategorized";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static View popup;
    private static long showing;
    static boolean canNotify(Context c) {
        return canNotify(c,CHANNEL);
    }
    static boolean canNotify(Context c,String channel) {
        try {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            if (nm == null || !nm.areNotificationsEnabled()) return false;
            NotificationChannel ch = nm.getNotificationChannel(channel);
            return ch == null || ch.getImportance() > 0;
        } catch (RuntimeException | LinkageError ignored) { return false; }
    }
    static boolean canOverlay(Context c) {
        try { return Settings.canDrawOverlays(c); }
        catch (RuntimeException | LinkageError ignored) { return false; }
    }
    static void show(Context c,long id) {
        if (!Capture.prompts(c) || !Capture.enabled(c)) return;
        JSONObject row = LedgerDb.get(c).find(id);
        if (row == null || !Capture.ask(c,row.optString("category"))) return;
        if(row.optString("category").isEmpty()) {
            // A payment screen can suppress overlay windows even after addView succeeds.
            Capture.prefs(c).edit().putLong("reviewOnReturn",id).apply();
        }
        present(c,id,row,false,true);
    }
    static void test(Context c) {
        boolean overlay=canOverlay(c);
        boolean notifications=canNotify(c);
        if (!overlay && !notifications) {
            Toast.makeText(c,"请先允许悬浮窗或通知提醒，再测试",Toast.LENGTH_LONG).show();
            return;
        }
        present(c,-1,null,true,!overlay);
    }
    private static void present(Context c,long id,JSONObject row,boolean test,boolean notify) {
        boolean uncategorized = !test && row.optString("category").isEmpty();
        Intent open = new Intent(c,MainActivity.class).putExtra("edit",id)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (notify && canNotify(c)) try {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel(CHANNEL,"账单提醒",NotificationManager.IMPORTANCE_HIGH));
            Notification n = new Notification.Builder(c,CHANNEL)
                    .setSmallIcon(R.drawable.ic_notice).setColor(0xff087c68)
                    .setContentTitle(test?"青屿记账 · 提醒测试":uncategorized?"有一笔账单需要确认用途":"已自动记入一笔账单")
                    .setContentText(test?"这是测试通知，没有写入账本":uncategorized?"已记入账本，点此选择分类":"点此核对分类和金额").setAutoCancel(true)
                    .setTimeoutAfter(test?30000:0)
                    .setVisibility(Notification.VISIBILITY_PRIVATE)
                    .setContentIntent(PendingIntent.getActivity(c,(int)id,open,
                            PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT)).build();
            nm.notify((int)id,n);
            if (test) Toast.makeText(c,"已发送测试通知，请下拉通知栏查看",Toast.LENGTH_SHORT).show();
        } catch (RuntimeException | LinkageError e) {
            if(test) Toast.makeText(c,"未能发送测试通知，请检查系统设置",Toast.LENGTH_LONG).show();
        }
        if (!canOverlay(c)) return;
        try {
            KeyguardManager lock = c.getSystemService(KeyguardManager.class);
            PowerManager power = c.getSystemService(PowerManager.class);
            if (lock == null || power == null || lock.isKeyguardLocked() || !power.isInteractive()) return;
        } catch (RuntimeException ignored) { return; }
        hide();
        LinearLayout box = new LinearLayout(c);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(c,20);
        box.setPadding(pad,pad,pad,pad);
        box.setBackground(surface(c,0xffffffff));
        box.setElevation(dp(c,12));
        box.addView(label(c,test?"青屿记账    ·    悬浮窗测试":uncategorized?"青屿记账    ·    待确认":"青屿记账    ·    已入账",13,0xff087c68));
        String amt = test || Capture.prefs(c).getBoolean("hidden",false) ? "****" :
                String.format(Locale.CHINA,"¥%,.2f",row.optLong("cents")/100.0);
        String type = test?"":"income".equals(row.optString("type"))?"收入":"transfer".equals(row.optString("type"))?"转账":"支出";
        TextView title = label(c,test?"悬浮窗可以显示，测试不会记账":type+" "+amt+(uncategorized?" · 请选择用途":" · "+row.optString("category")),18,0xff173d36);
        title.setPadding(0,dp(c,10),0,dp(c,17));
        box.addView(title);
        LinearLayout actions = new LinearLayout(c);
        TextView later = label(c,"稍后处理",15,0xff4f635e);
        TextView choose = label(c,test?"知道了":uncategorized?"选择分类":"查看账单",15,Color.WHITE);
        later.setGravity(Gravity.CENTER);
        choose.setGravity(Gravity.CENTER);
        choose.setBackground(surface(c,0xff087c68));
        if(!test) actions.addView(later,new LinearLayout.LayoutParams(0,dp(c,46),1));
        actions.addView(choose,new LinearLayout.LayoutParams(0,dp(c,46),1));
        box.addView(actions);
        later.setOnClickListener(v -> { acknowledged(c,id); hide(); });
        choose.setOnClickListener(v -> {
            if (!test) try { c.startActivity(open); } catch (RuntimeException ignored) {}
            hide();
        });
        int w = Math.min(dp(c,344),c.getResources().getDisplayMetrics().widthPixels-dp(c,28));
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(w,-2,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_SECURE,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP|Gravity.CENTER_HORIZONTAL;
        lp.y = dp(c,54);
        try {
            c.getSystemService(WindowManager.class).addView(box,lp);
            popup = box;
            showing = id;
            MAIN.postDelayed(() -> { if (popup == box) hide(); }, 20000);
        } catch (RuntimeException ignored) {
            if(test) Toast.makeText(c,"系统未能显示悬浮窗，请检查权限",Toast.LENGTH_LONG).show();
        }
    }
    static void acknowledged(Context c,long id) {
        if (id==0 || Capture.prefs(c).getLong("reviewOnReturn",0)==id)
            Capture.prefs(c).edit().remove("reviewOnReturn").apply();
    }
    static void hide() {
        if (popup == null) return;
        try { popup.getContext().getSystemService(WindowManager.class).removeViewImmediate(popup); }
        catch (RuntimeException ignored) {}
        popup = null;
        showing = 0;
    }
    static void clear(Context c,long id) {
        acknowledged(c,id);
        if (id == showing || id == 0) hide();
        try {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            if (nm == null) return;
            if (id > 0) nm.cancel((int)id);
            else for (StatusBarNotification n : nm.getActiveNotifications()) {
                if (CHANNEL.equals(n.getNotification().getChannelId())) nm.cancel(n.getId());
            }
        } catch (RuntimeException ignored) {}
    }
    static void clearConfirmed(Context c,Set<Long> ids) {
        long pending = Capture.prefs(c).getLong("reviewOnReturn",0);
        if (ids.contains(pending)) acknowledged(c,pending);
        if (ids.contains(showing)) hide();
        try {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            if (nm == null) return;
            for (StatusBarNotification n : nm.getActiveNotifications()) {
                if (CHANNEL.equals(n.getNotification().getChannelId()) && ids.contains((long)n.getId()))
                    nm.cancel(n.getId());
            }
        } catch (RuntimeException | LinkageError ignored) {}
    }
    static void reconcile(Context c) {
        if (showing > 0 && resolved(c,showing)) hide();
        try {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            if (nm == null) return;
            for (StatusBarNotification n : nm.getActiveNotifications()) {
                if (CHANNEL.equals(n.getNotification().getChannelId()) && resolved(c,n.getId())) nm.cancel(n.getId());
            }
        } catch (RuntimeException | LinkageError ignored) {}
    }
    private static boolean resolved(Context c,long id) {
        JSONObject row = LedgerDb.get(c).find(id);
        return row == null || !Capture.ask(c,row.optString("category"));
    }
    private static int dp(Context c,int n) { return Math.round(n*c.getResources().getDisplayMetrics().density); }
    private static GradientDrawable surface(Context c,int color) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(c,16));
        return d;
    }
    private static TextView label(Context c,String text,int size,int color) {
        TextView v = new TextView(c);
        v.setTextColor(color);
        v.setTextSize(size);
        v.setText(text);
        return v;
    }
}
