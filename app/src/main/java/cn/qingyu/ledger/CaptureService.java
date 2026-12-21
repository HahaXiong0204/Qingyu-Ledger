package cn.qingyu.ledger;

import android.app.*;
import android.content.*;
import android.os.*;
import android.service.notification.NotificationListenerService;

/** Visible, user-controlled connection status. Only the system-bound listener reads payments. */
public final class CaptureService extends Service {
    static final String CHANNEL = "capture_status";
    private static final int STATUS = -3;
    private static final int[] DELAYS = {3000, 10000, 30000, 120000, 300000};
    private static volatile CaptureService running;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable retry = this::checkConnection;
    private int attempts;
    private String displayed;

    static boolean active() { return running != null; }
    static boolean preferred(Context c) { return Capture.prefs(c).getBoolean("background",true); }

    static boolean restricted(Context c) {
        if (Build.VERSION.SDK_INT >= 28) try {
            return c.getSystemService(ActivityManager.class).isBackgroundRestricted();
        } catch (RuntimeException | LinkageError ignored) {}
        return false;
    }

    // Called from the visible activity or a permitted system broadcast only.
    static void sync(Context c) {
        boolean allowed = Capture.enabled(c) && Capture.granted(c);
        if (!allowed) Capture.endWindow(c);
        Intent service = new Intent(c,CaptureService.class);
        try {
            if (allowed && preferred(c)) {
                if (running == null) c.startForegroundService(service);
                else running.checkConnection();
                return;
            }
            c.stopService(service);
        } catch (RuntimeException | LinkageError unavailable) {
            // Some systems disallow foreground starts. The normal listener can still work.
            MainActivity.refreshStatus();
        }
        if (allowed && !PaymentListener.connected) rebind(c);
    }

    static void listenerChanged(Context c) {
        boolean allowed = Capture.enabled(c) && Capture.granted(c);
        if (!allowed) Capture.endWindow(c);
        if (running != null) running.checkConnection();
        else if (allowed && !PaymentListener.connected) rebind(c);
        else if (allowed && preferred(c) && MainActivity.visible()) sync(c);
    }

    private static void rebind(Context c) {
        try { NotificationListenerService.requestRebind(new ComponentName(c,PaymentListener.class)); }
        catch (RuntimeException | LinkageError ignored) {}
    }

    private void checkConnection() {
        handler.removeCallbacks(retry);
        if (!Capture.enabled(this) || !preferred(this) || !Capture.granted(this)) {
            stopSelf();
            return;
        }
        boolean connected = PaymentListener.connected;
        String status = !connected ? "通知已断开，正在重连" :
                Capture.hasSource(this) ? "正在接收交易通知" : "尚未选择记账来源";
        try {
            if (!status.equals(displayed)) {
                startForeground(STATUS,notification(status));
                displayed = status;
            }
        } catch (RuntimeException | LinkageError unavailable) {
            stopSelf();
            return;
        }
        if (connected) {
            attempts = 0;
        } else {
            rebind(this);
            handler.postDelayed(retry,DELAYS[attempts]);
            attempts = Math.min(DELAYS.length-1,attempts+1);
        }
    }

    private PendingIntent shortcut(String target) {
        // Extras alone do not distinguish PendingIntents. Use an explicit action per destination.
        Intent intent = new Intent(this,MainActivity.class)
                .setAction(getPackageName()+".shortcut."+target)
                .putExtra("shortcut",target)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this,STATUS,intent,
                PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification.Action action(String title,PendingIntent target) {
        return new Notification.Action.Builder((android.graphics.drawable.Icon)null,title,target).build();
    }

    private Notification notification(String status) {
        NotificationChannel channel = new NotificationChannel(CHANNEL,"后台运行状态",NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        PendingIntent add = shortcut("new");
        Notification.Builder b = new Notification.Builder(this,CHANNEL)
                .setContentTitle("青屿记账 · "+status)
                .setContentText("点此记一笔，展开可查看待确认和明细")
                .setContentIntent(add)
                .addAction(action("记一笔",add))
                .addAction(action("待确认",shortcut("pending")))
                .addAction(action("看明细",shortcut("home")))
                .setSmallIcon(R.drawable.ic_notice).setColor(0xff087c68)
                .setShowWhen(false).setOngoing(true).setOnlyAlertOnce(true).setLocalOnly(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE);
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        running = this;
        checkConnection();
        MainActivity.refreshStatus();
        return displayed == null ? START_NOT_STICKY : START_STICKY;
    }
    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onDestroy() {
        handler.removeCallbacks(retry);
        if (running == this) running = null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        MainActivity.refreshStatus();
        super.onDestroy();
    }

    public static final class Restore extends BroadcastReceiver {
        @Override public void onReceive(Context context,Intent intent) {
            if ((Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) ||
                    Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) &&
                    Capture.enabled(context) && preferred(context)) sync(context);
        }
    }
}
