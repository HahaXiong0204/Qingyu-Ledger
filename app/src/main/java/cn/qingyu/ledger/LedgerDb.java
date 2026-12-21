package cn.qingyu.ledger;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.DatabaseUtils;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** All UI and notification writes go through one local database. */
public final class LedgerDb extends SQLiteOpenHelper {
    private static LedgerDb instance;
    private static final String FIELDS = "id,type,cents,time,category,merchant,channel,note,source,"
            + "(import_key IS NOT NULL) AS imported";
    private static final Pattern IMPORT_KEY = Pattern.compile("[0-9a-fA-F]{64}");
    private static final Pattern IMPORT_SOURCE = Pattern.compile("wechat|alipay|bank|sms|unionpay|ledger");

    public static synchronized LedgerDb get(Context context) {
        if (instance == null) instance = new LedgerDb(context.getApplicationContext());
        return instance;
    }

    private LedgerDb(Context context) {
        super(context, "ledger.db", null, 2);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        // AUTOINCREMENT prevents a deleted entry's fingerprint matching a new row.
        db.execSQL("CREATE TABLE entries(id INTEGER PRIMARY KEY AUTOINCREMENT,"
                + "type TEXT NOT NULL, cents INTEGER NOT NULL, time INTEGER NOT NULL,"
                + "category TEXT NOT NULL, merchant TEXT NOT NULL, channel TEXT NOT NULL,"
                + "note TEXT NOT NULL, source TEXT NOT NULL, edited INTEGER NOT NULL DEFAULT 0)");
        db.execSQL("CREATE INDEX entry_time ON entries(time,id)");
        // Keep short-lived fingerprints separate from the editable transaction. They
        // still suppress replays after an edit or deletion. No raw text or reference.
        db.execSQL("CREATE TABLE seen(entry_id INTEGER, stamp INTEGER, amount_key TEXT,"
                + "source TEXT, wallet TEXT, event_hash TEXT, key_hash TEXT, ref_hash TEXT,"
                + "merchant_hash TEXT, bank_hash TEXT, card_hash TEXT)");
        db.execSQL("CREATE INDEX seen_amount ON seen(amount_key,stamp)");
        db.execSQL("CREATE INDEX seen_time ON seen(stamp)");
        addImportKeys(db);
    }

    private static void addImportKeys(SQLiteDatabase db) {
        // Old entries and live notifications keep NULL. Deleting an imported row releases its key.
        db.execSQL("ALTER TABLE entries ADD COLUMN import_key TEXT");
        db.execSQL("CREATE UNIQUE INDEX entry_import ON entries(import_key) WHERE import_key IS NOT NULL");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) {
        if (from != 1 || to != 2) throw new IllegalStateException("缺少账本迁移步骤");
        addImportKeys(db);
    }

    public synchronized JSONArray all() {
        JSONArray result = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT " + FIELDS + " FROM entries ORDER BY time DESC,id DESC", null)) {
            while (c.moveToNext()) result.put(read(c));
        }
        return result;
    }

    public synchronized JSONArray importedKeys() {
        JSONArray keys = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT import_key FROM entries WHERE import_key IS NOT NULL", null)) {
            while (c.moveToNext()) keys.put(c.getString(0));
        }
        return keys;
    }

    public synchronized JSONObject find(long id) {
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT " + FIELDS + " FROM entries WHERE id=?", args(id))) {
            return c.moveToFirst() ? read(c) : null;
        }
    }

    private static JSONObject read(Cursor c) {
        try {
            JSONObject row = new JSONObject();
            for (int i = 0; i < c.getColumnCount(); i++) {
                String name = c.getColumnName(i);
                if ("imported".equals(name)) row.put(name, c.getInt(i) != 0);
                else if (c.getType(i) == Cursor.FIELD_TYPE_INTEGER) row.put(name, c.getLong(i));
                else row.put(name, c.getString(i));
            }
            return row;
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static String[] args(long id) {
        return new String[]{Long.toString(id)};
    }

    private static ContentValues values(String type, long cents, long time, String category,
                                        String merchant, String channel, String note) {
        if (!"expense".equals(type) && !"income".equals(type) && !"transfer".equals(type))
            throw new IllegalArgumentException("收支类型无效");
        if (cents < 1 || cents > 99_999_999_999L) throw new IllegalArgumentException("金额无效");
        if (time <= 0) throw new IllegalArgumentException("记账时间无效");
        ContentValues fields = new ContentValues();
        fields.put("type", type);
        fields.put("cents", cents);
        fields.put("time", time);
        fields.put("category", category.trim());
        fields.put("merchant", merchant.trim());
        fields.put("channel", channel.trim());
        fields.put("note", note.trim());
        return fields;
    }

    private static ContentValues values(JSONObject row) {
        return values(row.optString("type"), Long.parseLong(row.optString("cents")),
                Long.parseLong(row.optString("time")), row.optString("category"),
                row.optString("merchant"), row.optString("channel"), row.optString("note"));
    }

    public synchronized long save(JSONObject row) {
        long id = row.isNull("id") ? 0 : Long.parseLong(row.optString("id"));
        if (id < 0) throw new IllegalArgumentException("记录编号无效");
        ContentValues v = values(row);
        SQLiteDatabase db = getWritableDatabase();
        if (id == 0) {
            v.put("source", "manual");
            return db.insertOrThrow("entries", null, v);
        }
        v.put("edited", 1);
        return db.update("entries", v, "id=?", args(id)) == 1 ? id : 0;
    }

    /** Insert only confirmed rows. A malformed row or storage error rolls back the whole batch. */
    public synchronized int importRows(JSONArray rows) {
        if (rows == null) throw new IllegalArgumentException("缺少导入记录");
        if (rows.length() == 0) return 0;
        SQLiteDatabase db = getWritableDatabase();
        int inserted = 0;
        db.beginTransaction();
        try {
            for (int i = 0; i < rows.length(); i++) {
                JSONObject row = rows.optJSONObject(i);
                if (row == null || !IMPORT_KEY.matcher(row.optString("importKey")).matches())
                    throw new IllegalArgumentException("第 " + (i + 1) + " 笔导入记录缺少有效摘要");
                String source = row.optString("source");
                if (!IMPORT_SOURCE.matcher(source).matches())
                    throw new IllegalArgumentException("第 " + (i + 1) + " 笔导入记录来源无效");
                String key = row.optString("importKey").toLowerCase(Locale.ROOT);
                ContentValues v = values(row);
                // Ignore only an existing key. Other constraint violations must abort the batch.
                if (DatabaseUtils.queryNumEntries(db, "entries", "import_key=?", new String[]{key}) > 0)
                    continue;
                v.put("source", source);
                v.put("import_key", key);
                db.insertOrThrow("entries", null, v);
                inserted++;
            }
            db.setTransactionSuccessful();
            return inserted;
        } finally {
            db.endTransaction();
        }
    }

    /** Assign one category to the selected entries that are still pending. */
    synchronized Set<Long> confirmPending(JSONArray ids, String type, String category) throws JSONException {
        String label = category.trim();
        if (!"expense".equals(type) && !"income".equals(type) && !"transfer".equals(type))
            throw new IllegalArgumentException("收支类型无效");
        if (label.isEmpty() || label.length() > 32) throw new IllegalArgumentException("分类无效");
        Set<Long> updated = new HashSet<>();
        if (ids.length() == 0) return updated;
        ContentValues fields = new ContentValues();
        fields.put("category", label);
        fields.put("edited", 1);
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            for (int i = 0; i < ids.length(); i++) {
                long id = Long.parseLong(ids.get(i).toString());
                if (id <= 0) throw new IllegalArgumentException("记录编号无效");
                if (db.update("entries", fields, "id=? AND type=? AND category=''",
                        new String[]{Long.toString(id), type}) == 1) updated.add(id);
            }
            db.setTransactionSuccessful();
            return updated;
        } finally {
            db.endTransaction();
        }
    }

    public synchronized boolean delete(long id) {
        return getWritableDatabase().delete("entries", "id=?", args(id)) == 1;
    }

    // Never overwrite a merchant, a resolved category or a user's edit in the matching window.
    synchronized boolean fillPlatform(PlatformHints.Match m) {
        ContentValues values = new ContentValues();
        values.put("merchant",m.merchant);
        values.put("category",m.category);
        return getWritableDatabase().update("entries",values,
                "id=? AND cents=? AND type='expense' AND category='' AND merchant='' AND edited=0 "
                + "AND source!='manual' AND import_key IS NULL",
                new String[]{Long.toString(m.id),Long.toString(m.cents)})==1;
    }

    public synchronized long record(TransactionParser.Result r, String source, String eventKey, long time) {
        return record(r,source,eventKey,time,false);
    }

    synchronized long record(TransactionParser.Result r, String source, String eventKey, long time, boolean replay) {
        ContentValues v = values(r.type, r.cents, time, r.category, r.merchant, r.channel, "");
        v.put("source", source);
        Dedup current = Dedup.fingerprint(time, source, r.walletHint, eventKey,
                r.reference, r.merchant, r.channel);
        String amountKey = Dedup.hash(r.type + "/" + r.cents);
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            db.delete("seen", "stamp<?", args(System.currentTimeMillis() - Dedup.HISTORY_MS));
            List<Dedup> candidates = new ArrayList<>();
            try (Cursor c = db.rawQuery("SELECT entry_id, stamp, source, wallet, event_hash,"
                    + "key_hash, ref_hash, merchant_hash, bank_hash, card_hash"
                    + " FROM seen WHERE amount_key=? ORDER BY stamp DESC", new String[]{amountKey})) {
                while (c.moveToNext()) {
                    // Exact notification already processed, including for deleted entries.
                    // Do not grow the fingerprint table on every reconnect.
                    if (replay && time==c.getLong(1) && current.event.equals(c.getString(4))
                            && source.equals(c.getString(2))) {
                        db.setTransactionSuccessful();
                        return -1;
                    }
                    candidates.add(new Dedup(c.getLong(0), c.getLong(1), c.getString(2),
                            c.getString(3), c.getString(4), c.getString(5), c.getString(6),
                            c.getString(7), c.getString(8), c.getString(9)));
                }
            }
            long existing = current.match(candidates);
            long id = existing;
            if (existing == 0) {
                id = db.insertOrThrow("entries", null, v);
            } else {
                // A wallet notification may arrive after a sparse bank alert.
                db.execSQL("UPDATE entries SET category=CASE WHEN category='' THEN ? ELSE category END,"
                        + "merchant=CASE WHEN merchant='' THEN ? ELSE merchant END"
                        + " WHERE id=? AND edited=0", new Object[]{r.category, r.merchant, id});
            }
            db.execSQL("INSERT INTO seen(entry_id, stamp, amount_key, source, wallet, event_hash,"
                            + "key_hash, ref_hash, merchant_hash, bank_hash, card_hash)"
                            + " VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                    new Object[]{id, time, amountKey, source, current.wallet, current.event, current.key,
                            current.ref, current.merchant, current.bank, current.card});
            db.setTransactionSuccessful();
            return existing == 0 ? id : 0;
        } finally {
            db.endTransaction();
        }
    }
}
