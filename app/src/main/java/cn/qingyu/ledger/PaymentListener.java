package cn.qingyu.ledger;

import android.app.Notification;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import org.json.JSONObject;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

public final class PaymentListener extends NotificationListenerService {
    static volatile boolean connected;
    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor();
    private static final Pattern NON_PURCHASE = Pattern.compile("转账|提现|取现|取款|还款|红包支出|汇出|转出");
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override public void onListenerConnected() {
        connected = true;
        CaptureService.listenerChanged(this);
        MainActivity.update(0);
        if (!Capture.enabled(this) || !Capture.granted(this)) return;
        boolean reconnect = Capture.prefs(this).contains("since");
        Capture.beginWindow(this);
        if (!reconnect) return;
        // Read one snapshot only after binding. Process oldest first so the newest
        // result wins. A snapshot never triggers a burst of old pop-ups.
        long snapshot = System.currentTimeMillis();
        try {
            StatusBarNotification[] visible = getActiveNotifications();
            if (visible == null) return;
            java.util.Arrays.sort(visible,java.util.Comparator.comparingLong(StatusBarNotification::getPostTime));
            for (StatusBarNotification sbn : visible) enqueue(sbn,snapshot);
        } catch (RuntimeException | LinkageError unavailable) {
            // Some compatibility layers only deliver live events.
        }
    }
    @Override public void onListenerDisconnected() {
        connected = false;
        PlatformHints.clear();
        ListenerProbe.disconnect();
        MainActivity.update(0);
        CaptureService.listenerChanged(this);
    }
    @Override public void onDestroy() {
        connected = false;
        PlatformHints.clear();
        ListenerProbe.disconnect();
        CaptureService.listenerChanged(this);
        MainActivity.refreshStatus();
        super.onDestroy();
    }

    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        enqueue(sbn,0);
    }

    private void enqueue(StatusBarNotification sbn,long snapshot) {
        if (sbn == null || !Capture.enabled(this)) return;
        boolean replay = snapshot > 0;
        if (getPackageName().equals(sbn.getPackageName())) {
            if (!replay) ListenerProbe.received(sbn);
            return;
        }
        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_ONGOING_EVENT) != 0) return;
        WORKER.execute(() -> {
            String src = null;
            try {
                String platform = WalletSource.platformForPackage(sbn.getPackageName());
                if (platform != null) {
                    if (!replay && Capture.usePlatforms(this) && (n.flags & Notification.FLAG_GROUP_SUMMARY)==0)
                        platformSignal(platform,n.extras,sbn.getPostTime());
                    return;
                }
                src = Capture.resolve(this,sbn.getPackageName());
                if (src == null || !Capture.enabled(this)) return;
                long now = sbn.getPostTime();
                if (replay && (!connected || !Capture.inWindow(this,src,sbn.getPackageName(),now,snapshot)
                        || !Capture.granted(this))) return;
                if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) {
                    if (replay) return;
                    // Child notifications are handled individually to avoid replaying old payments.
                    Capture.prefs(this).edit().putLong("summary_"+src,now).apply();
                    main.post(MainActivity::refreshStatus);
                    return;
                }
                Bundle b = n.extras;
                String title = b.getCharSequence(Notification.EXTRA_TITLE,"").toString();
                String body = b.getCharSequence(Notification.EXTRA_BIG_TEXT,"").toString();
                if (body.trim().isEmpty()) body = b.getCharSequence(Notification.EXTRA_TEXT,"").toString();
                // MessagingStyle can use a generic conversation summary as EXTRA_TEXT.
                // Use the last incoming message only, never replay the conversation.
                if ((src.equals("sms") || src.equals("wechat")) && b.containsKey(Notification.EXTRA_MESSAGES)) {
                    android.os.Parcelable[] items = b.getParcelableArray(Notification.EXTRA_MESSAGES);
                    if (items != null && items.length > 0 && items[items.length-1] instanceof Bundle) {
                        Bundle last = (Bundle)items[items.length-1];
                        String sender = last.getCharSequence("sender","").toString();
                        String content = last.getCharSequence("text","").toString();
                        if (!content.isEmpty()) body = content;
                        if (!sender.isEmpty() && (src.equals("sms") || title.isEmpty()
                                || title.equals("微信") || title.equals("服务通知"))) title = sender;
                    }
                }
                // Inbox-style summaries can contain old transactions. Never replay the list.
                if (body.trim().isEmpty()) {
                    CharSequence[] lines = b.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
                    if (lines != null && lines.length == 1) body = lines[0].toString();
                }
                TransactionParser.Result r = TransactionParser.parse(src,title,body);
                if (!Capture.enabled(this)) return;
                if (r == null) {
                    if (replay) return;
                    String status = body.trim().isEmpty() || body.matches(".*(收到一条消息|发来一条消息|内容已隐藏|隐藏了内容).*")
                            ? "hidden" : "ignored";
                    Capture.observed(this,src,now,status);
                    main.post(MainActivity::refreshStatus);
                    return;
                }
                String key = sbn.getKey()+"\n"+Dedup.hash(title+"\n"+body);
                long id = LedgerDb.get(this).record(r,src,key,now,replay);
                if (id < 0) return;
                if (id>0 && now>Capture.prefs(this).getLong("last",0))
                    Capture.prefs(this).edit().putLong("last",now).apply();
                if (replay) {
                    if (id>0) Capture.observed(this,src,now,r.category.isEmpty()?"recoveredPending":"recovered");
                    main.post(() -> {
                        Reminder.reconcile(this);
                        MainActivity.update(0);
                    });
                    return;
                }
                boolean waitForHint=false, classified=!r.category.isEmpty();
                if(id>0 && "expense".equals(r.type) && Capture.usePlatforms(this)) {
                    boolean eligible=!classified && r.merchant.isEmpty() &&
                            !NON_PURCHASE.matcher(title+body).find();
                    PlatformHints.Match m=PlatformHints.payment(id,r.cents,now,eligible);
                    scheduleExpiry();
                    if(m!=null && Capture.usePlatforms(this) && LedgerDb.get(this).fillPlatform(m))
                        classified=true;
                    waitForHint=eligible && !classified;
                }
                Capture.observed(this,src,now,id==0?"duplicate":classified?"saved":"pending");
                // Save immediately. Only defer the prompt for an anonymous debit when opted in.
                if (waitForHint) {
                    main.post(() -> MainActivity.update(0));
                    if (Capture.prompts(this))
                        main.postDelayed(() -> present(id),PlatformHints.WINDOW);
                } else main.post(() -> present(id));
            } catch (RuntimeException e) {
                if(src!=null) Capture.observed(this,src,sbn.getPostTime(),"error");
                // A malformed notification must not stop processing subsequent payments.
                android.util.Log.w("Qingyu", "无法处理通知 ("+e.getClass().getSimpleName()+")");
            }
        });
    }

    private void scheduleExpiry() {
        main.postDelayed(() -> PlatformHints.expire(System.currentTimeMillis()),PlatformHints.WINDOW+100);
    }

    private void platformSignal(String platform, Bundle b,long now) {
        String title=b.getCharSequence(Notification.EXTRA_TITLE,"").toString();
        String body=b.getCharSequence(Notification.EXTRA_BIG_TEXT,"").toString();
        if(body.trim().isEmpty())body=b.getCharSequence(Notification.EXTRA_TEXT,"").toString();
        PlatformHints.Match m=PlatformHints.signal(platform,title,body,now);
        scheduleExpiry();
        if(m==null || !Capture.usePlatforms(this))return;
        LedgerDb db=LedgerDb.get(this);
        if (!db.fillPlatform(m)) return;
        JSONObject row=db.find(m.id);
        if (row!=null) {
            String source=row.optString("source");
            long time=row.optLong("time");
            if (Capture.prefs(this).getLong("time_"+source,0)==time)
                Capture.observed(this,source,time,"saved");
        }
        main.post(() -> {
            Reminder.reconcile(this);
            MainActivity.update(0);
        });
    }

    private void present(long id) {
        if (id==0) Reminder.reconcile(this);
        JSONObject row=id>0?LedgerDb.get(this).find(id):null;
        boolean ask=row!=null && Capture.enabled(this) && Capture.ask(this,row.optString("category"));
        boolean categorized=ask && !row.optString("category").isEmpty();
        boolean visible=MainActivity.update(ask && !categorized?id:0);
        if (visible && categorized)
            android.widget.Toast.makeText(this,"已入账 · "+row.optString("category"),android.widget.Toast.LENGTH_SHORT).show();
        if (ask && !visible) Reminder.show(getApplicationContext(),id);
    }
}
