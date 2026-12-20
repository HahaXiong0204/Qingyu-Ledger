package cn.qingyu.sample;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Bundle;
import android.util.Log;

/** For an isolated, empty emulator only. Publishes fixed synthetic examples. */
public final class MainActivity extends Activity {
    private static final String CHANNEL = "sample";
    private static final String[] EXAMPLES = {
            "",
            "尾号1234储蓄卡在青屿咖啡消费人民币28.50元，余额2,000.00元。",
            "尾号1234储蓄卡支出人民币36.80元，余额1,963.20元。",
            "尾号1234储蓄卡工资到账8,600.00元，余额10,563.20元。",
            "尾号1234储蓄卡支付失败，支付金额159.00元。",
            "尾号6677信用卡消费人民币126.40元，商户：青屿超市，可用额度8,750.00元。",
            "尾号6677信用卡还款成功，金额1,200.00元。",
            "尾号1234储蓄卡退款到账16.90元，交易流水号：SAMPLE000007。",
            "尾号1234储蓄卡退款到账16.90元，交易流水号：SAMPLE000007。",
            "尾号1234储蓄卡转入到账66.66元。",
            "尾号1234储蓄卡在青屿书店消费人民币28.50元。",
            "你有一笔0.01元的支出，点击领3元电费红包。",
            "你已向美团支付23.60元",
            "你已向京东支付68.90元",
            "支付成功，付款金额15.20元，商户名称：京东，商品说明：外卖午餐",
            "支出人民币19.80元，商户：微信支付-美团，商品：打车",
            "尾号6677信用卡消费人民币39.50元，商户：美团买药。",
            "支付成功，金额：42.35元。",
            "你已向美团支付238元，商品说明：酒店住宿",
            "你已向京东支付50.00元，商品说明：话费充值"
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        int n = getIntent().getIntExtra("example", 0);
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (n <= 0 || n >= EXAMPLES.length) {
            Log.e("QingyuFixture", "Expected --ei example 1.."+(EXAMPLES.length-1));
        } else if (!manager.areNotificationsEnabled()) {
            Log.e("QingyuFixture", "Install with -g to allow notifications");
        } else {
            manager.createNotificationChannel(new NotificationChannel(
                    CHANNEL, "模拟交易", NotificationManager.IMPORTANCE_DEFAULT));
            manager.notify(n, new Notification.Builder(this, CHANNEL)
                    .setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(n==11?"交易提醒":"示例银行 · 模拟交易")
                    .setContentText(EXAMPLES[n])
                    .setStyle(new Notification.BigTextStyle().bigText(EXAMPLES[n]))
                    .build());
        }
        finish();
    }
}
