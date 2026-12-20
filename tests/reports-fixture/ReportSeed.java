package cn.qingyu.reportsfixture;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.database.DatabaseUtils;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteStatement;
import android.os.Build;
import android.os.Bundle;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Random;

/** Test-only instrumentation. Run after first launch on an empty Android Studio emulator. */
public final class ReportSeed extends Instrumentation {
    private static final String[] METHODS = {"微信支付", "支付宝", "工商银行 · 1234", "信用卡 · 6677", "云闪付", "现金"};
    private static final String[] SOURCES = {"wechat", "alipay", "sms", "bank", "unionpay", "manual"};
    private final ZoneId zone = ZoneId.systemDefault();
    private final long now = System.currentTimeMillis();
    private final LocalDate today = LocalDate.now(zone);
    private final Random random = new Random(103);
    private SQLiteStatement statement;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            if (!("ranchu".equals(Build.HARDWARE) || "goldfish".equals(Build.HARDWARE))
                    || !Build.PRODUCT.startsWith("sdk")) {
                throw new IllegalStateException("Only an Android Studio emulator is supported");
            }
            Context c = getTargetContext();
            if (!c.getDatabasePath("ledger.db").isFile()) throw new IllegalStateException("Start Qingyu once first");
            try (SQLiteDatabase db = c.openOrCreateDatabase("ledger.db", Context.MODE_PRIVATE, null)) {
                db.beginTransaction();
                try {
                    if (DatabaseUtils.queryNumEntries(db, "entries") != 0) {
                        throw new IllegalStateException("Refusing to modify a non-empty ledger");
                    }
                    try (SQLiteStatement insert = db.compileStatement("INSERT INTO entries"
                            + "(type,cents,time,category,merchant,channel,source,note) VALUES(?,?,?,?,?,?,?,'')")) {
                        statement = insert;
                        LocalDate first = today.minusMonths(18).withDayOfMonth(10);
                        for (LocalDate day=first; !day.isAfter(today); day=day.plusDays(1)) generate(day);
                        result.putString("first", first.toString());
                        result.putString("today", today.toString());
                        result.putLong("entries", DatabaseUtils.queryNumEntries(db, "entries"));
                        totals(result, db, "week", today.minusDays(today.getDayOfWeek().getValue()-1));
                        totals(result, db, "month", today.withDayOfMonth(1));
                        totals(result, db, "year", today.withDayOfYear(1));
                        totals(result, db, "anniversary", first.plusYears(1));
                    }
                    db.setTransactionSuccessful();
                } finally { db.endTransaction(); }
            }
            finish(Activity.RESULT_OK, result);
        } catch (RuntimeException e) {
            result.putString("error", e.getMessage());
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private void totals(Bundle result, SQLiteDatabase db, String key, LocalDate from) {
        for (String type : new String[]{"expense", "income"}) {
            long millis = from.atStartOfDay(zone).toInstant().toEpochMilli();
            long cents = DatabaseUtils.longForQuery(db,
                    "SELECT COALESCE(SUM(cents),0) FROM entries WHERE type=? AND time>=?",
                    new String[]{type,Long.toString(millis)});
            result.putLong(key+"_"+type+"_cents",cents);
        }
    }

    private void add(LocalDate day, int hour, String type, int cents, String category, String merchant, int method) {
        long millis = day.atTime(hour,random.nextInt(60)).atZone(zone).toInstant().toEpochMilli();
        statement.bindString(1,type);
        statement.bindLong(2,cents);
        statement.bindLong(3,Math.min(now,millis));
        statement.bindString(4,category);
        statement.bindString(5,merchant);
        statement.bindString(6,METHODS[method]);
        statement.bindString(7,SOURCES[method]);
        statement.executeInsert();
    }

    private void generate(LocalDate d) {
        int n = d.getDayOfMonth(), month = d.getMonthValue();
        switch (n) {
            case 2: add(d,9,"expense",215000,"居家","公寓房租",2); break;
            case 5: add(d,10,"income",820000+random.nextInt(9)*8500,"工资","工资到账",2); break;
            case 8: add(d,15,"expense",7000+random.nextInt(28000),"购物","林间百货",3); break;
            case 10: add(d,10,"expense",5900,"通讯","话费充值",1); break;
            case 12: add(d,8,"transfer",125000,"还款","信用卡还款",2); break;
            case 16: add(d,11,"income",4900,"退款","云朵商城退款",1); break;
            case 18:
                if (month%3==0) add(d,14,"income",138000,"奖金","季度奖金",2);
                break;
            case 20: add(d,9,"income",12600,"理财","理财收益",2); break;
            case 23: add(d,9,"expense",9200+random.nextInt(5200),"居家","水电费",0); break;
            case 26:
                if (month%4==0) add(d,17,"expense",65800,"旅行","湖畔民宿",1);
                break;
        }
        if (d.getDayOfWeek().getValue()<=5) {
            add(d,8,"expense",300+random.nextInt(4)*100,"交通","地铁乘车",4);
        }
        String[] food = {"青屿面包店","南街小馆","榕树下咖啡","拾味面馆","山野轻食"};
        add(d,12,"expense",1290+random.nextInt(26)*100,"餐饮",food[random.nextInt(food.length)],random.nextInt(2));
        switch (d.getDayOfWeek().getValue()) {
            case 1: add(d,19,"expense",6200+random.nextInt(5000),"购物","青屿生鲜",3); break;
            case 3: add(d,18,"expense",2300+random.nextInt(2800),"交通","网约车",1); break;
            case 4: add(d,20,"expense",5900,"娱乐","星河影城",0); break;
            case 5: add(d,18,"expense",8990+random.nextInt(9000),"餐饮","江湾火锅",1); break;
            case 6: add(d,15,"expense",3800+random.nextInt(8500),"学习","树影书店",5); break;
            case 7: add(d,17,"expense",9800+random.nextInt(18000),"购物","山海超市",0); break;
        }
    }
}
