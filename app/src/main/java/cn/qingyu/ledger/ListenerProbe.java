package cn.qingyu.ledger;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.service.notification.StatusBarNotification;
import java.util.UUID;

/** An explicit loopback test. Success only covers this app's Android notification. */
final class ListenerProbe {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final String CHANNEL = "listener_probe";
    private static final int ID = -2;
    private static final int TIMEOUT = 5000;
    // Kept in memory only, scoped to the current listener connection.
    private static String result = "idle";
    private static String tag;

    static synchronized String status(Context c, boolean active, boolean access, boolean connected) {
        if ("idle".equals(result)) return result;
        if (!active) return "off";
        if (!access) return "access";
        if (!connected) return "disconnected";
        if ("alerts".equals(result) && !Reminder.canNotify(c,CHANNEL)) return "alerts";
        if (tag == null && !"passed".equals(result) && !"failed".equals(result)) return "idle";
        return result;
    }

    // Called on the WebView bridge thread. Refuse overlapping tests.
    static synchronized String start(Context c) {
        if (tag != null) return "checking";
        if (!Capture.enabled(c)) return result = "off";
        if (!Capture.granted(c)) return result = "access";
        if (!PaymentListener.connected) return result = "disconnected";
        if (!Reminder.canNotify(c,CHANNEL)) return result = "alerts";
        try {
            NotificationManager manager = c.getSystemService(NotificationManager.class);
            if (manager == null) return result = "failed";
            NotificationChannel channel = new NotificationChannel(CHANNEL,"自动记账自检",NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
            Notification notification = new Notification.Builder(c, CHANNEL)
                    .setSmallIcon(R.drawable.ic_notice)
                    .setContentTitle("青屿记账 · 通知自检")
                    .setContentText("正在检查安卓通知接收，稍后自动消失")
                    .setVisibility(Notification.VISIBILITY_PRIVATE)
                    .setLocalOnly(true).setTimeoutAfter(TIMEOUT).build();
            String attempt = UUID.randomUUID().toString();
            tag = attempt;
            manager.notify(attempt,ID,notification);
            MAIN.postDelayed(() -> finish(attempt,"failed"),TIMEOUT);
            return result = "checking";
        } catch (RuntimeException | LinkageError unavailable) {
            tag = null;
            return result = "failed";
        }
    }

    // PaymentListener already checked that the package is our own.
    static void received(StatusBarNotification sbn) {
        if (sbn.getId() == ID && sbn.getTag() != null) finish(sbn.getTag(),"passed");
    }

    private static synchronized void finish(String attempt, String outcome) {
        if (!attempt.equals(tag)) return;
        tag = null;
        result = outcome;
        MAIN.post(MainActivity::refreshStatus);
    }

    static synchronized void disconnect() {
        tag = null;
        result = "idle";
    }
}
