package cn.qingyu.ledger;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import org.json.*;

import java.io.*;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.*;

public final class MainActivity extends Activity {
    private static volatile WeakReference<MainActivity> foreground = new WeakReference<>(null);
    private WebView web;
    private boolean ready;
    private boolean openSettings;
    private String shortcut = "";
    private long pending;
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final int EXPORT = 80, PICK_BILL = 81;
    private ValueCallback<Uri[]> billCallback;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state==null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY)==0)
            readDestination(getIntent());
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController controller = getWindow().getDecorView().getWindowInsetsController();
            if (controller != null) controller.setSystemBarsAppearance(
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        }
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xfff6f8f7);
        if (Build.VERSION.SDK_INT >= 30) root.setOnApplyWindowInsetsListener((v,insets) -> {
            android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left,i.top,i.right,i.bottom);
            return WindowInsets.CONSUMED;
        });
        web = new WebView(this);
        web.setBackgroundColor(0xfff6f8f7);
        root.addView(web);
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setSaveFormData(false);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params) {
                if (billCallback!=null) billCallback.onReceiveValue(null);
                billCallback=callback;
                try {
                    Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                    startActivityForResult(pick,PICK_BILL);
                } catch (RuntimeException ex) {
                    billCallback=null;
                    callback.onReceiveValue(null);
                    toast("无法打开系统文件选择器");
                }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (url.startsWith(ORIGIN)) {
                    String file = url.substring(ORIGIN.length());
                    String mime = null;
                    switch (file) {
                        case "index.html": mime = "text/html"; break;
                        case "style.css": case "reports.css": case "capture.css": mime = "text/css"; break;
                        case "categories.js": case "bill-reader.js": case "reconcile.js": case "receipt.js":
                        case "reports.js": case "report-view.js":
                        case "app.js": case "icons.js": mime = "text/javascript"; break;
                        case "island.svg": mime = "image/svg+xml"; break;
                    }
                    if (mime != null) try {
                        return new WebResourceResponse(mime,"UTF-8",getAssets().open(file));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain","UTF-8",null);
            }
            @Override public void onPageFinished(WebView view,String url) {
                ready = true;
                refresh();
            }
        });
        web.addJavascriptInterface(new Bridge(),"Ledger");
        web.loadUrl(ORIGIN+"index.html");
    }

    private void readDestination(Intent i) {
        pending = i.getLongExtra("edit",0);
        openSettings = i.getBooleanExtra("settings",false);
        String target = i.getStringExtra("shortcut");
        shortcut = ("new".equals(target) || "pending".equals(target) || "home".equals(target)) ? target : "";
    }
    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        readDestination(i);
        // Deliver once after resume, when the WebView can focus the amount field.
        if (visible()) refresh();
    }
    @Override protected void onResume() {
        super.onResume();
        foreground = new WeakReference<>(this);
        Reminder.hide();
        if (shortcut.isEmpty() && !openSettings && pending<=0 && Capture.enabled(this) && Capture.prompts(this)) {
            long review = Capture.prefs(this).getLong("reviewOnReturn",0);
            if (review>0) {
                JSONObject row=LedgerDb.get(this).find(review);
                if(row!=null && row.optString("category").isEmpty()) pending=review;
                else Reminder.acknowledged(this,review);
            }
        }
        CaptureService.sync(this);
        refresh();
    }
    @Override protected void onPause() {
        if (foreground.get() == this) foreground.clear();
        super.onPause();
    }
    static boolean update(long edit) {
        MainActivity a = foreground.get();
        if (a == null) return false;
        if (edit > 0) a.pending = edit;
        a.refresh();
        return true;
    }
    static boolean visible() { return foreground.get() != null; }
    static void refreshStatus() {
        MainActivity a=foreground.get();
        if (a!=null && a.ready) a.web.evaluateJavascript("window.refreshDiagnostics && refreshDiagnostics()",null);
    }
    private void refresh() {
        if (!ready || foreground.get()!=this) return;
        if(pending>0) Reminder.acknowledged(this,pending);
        web.evaluateJavascript("window.appRefresh && appRefresh("+pending+","+openSettings+","
                +JSONObject.quote(shortcut)+")",null);
        shortcut = "";
        openSettings = false;
        pending = 0;
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.appBack && appBack()",v -> {
            if (!"true".equals(v)) moveTaskToBack(true);
        });
    }
    @Override protected void onDestroy() {
        ready = false;
        if (billCallback!=null) billCallback.onReceiveValue(null);
        web.removeJavascriptInterface("Ledger");
        web.destroy();
        super.onDestroy();
    }

    private void toast(String message) {
        runOnUiThread(() -> Toast.makeText(this,message,Toast.LENGTH_SHORT).show());
    }
    private void permission(String type) {
        if (type == null) return;
        Uri uri = Uri.parse("package:"+getPackageName());
        try { openPermission(type,uri); }
        catch (RuntimeException | LinkageError unavailable) {
            // Some Android compatibility environments omit special-access settings screens.
            try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,uri)); }
            catch (RuntimeException missing) {
                try { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
                catch (RuntimeException ignored) {}
            }
            toast("系统未提供该授权页面，请检查系统设置");
        }
    }
    private void openPermission(String type,Uri uri) {
        Intent intent;
        switch (type) {
            case "access":
                if (Build.VERSION.SDK_INT >= 30) try {
                    startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                            .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                                    new ComponentName(this,PaymentListener.class).flattenToString()));
                    return;
                } catch (RuntimeException | LinkageError unavailable) {
                    // Some vendors only expose the screen listing all notification listeners.
                }
                intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
                break;
            case "overlay":
                intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,uri);
                break;
            case "alerts":
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != 0
                        && !Capture.prefs(this).getBoolean("asked",false)) {
                    Capture.prefs(this).edit().putBoolean("asked",true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},31);
                    return;
                }
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName());
                break;
            case "app":
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,uri);
                break;
            default: return;
        }
        startActivity(intent);
    }
    private final class Bridge {
        final Context c = getApplicationContext();
        final LedgerDb db = LedgerDb.get(c);
        @JavascriptInterface public String settings() { return Capture.state(c); }
        @JavascriptInterface public boolean saveCategories(String json) {
            try {
                JSONArray list = new JSONArray(json);
                JSONArray saved = new JSONArray();
                Set<String> names = new HashSet<>();
                for (int i=0;i<list.length();i++) {
                    JSONObject category = list.getJSONObject(i);
                    String type = category.getString("type");
                    String name = category.getString("name").trim();
                    String icon = category.getString("icon");
                    if (!type.matches("expense|income|transfer") || name.isEmpty()
                            || name.codePointCount(0,name.length())>12 || "待确认".equals(name)
                            || !icon.matches("[a-z]{1,20}") || !names.add(type+"/"+name)) return false;
                    saved.put(new JSONObject().put("type",type).put("name",name).put("icon",icon));
                }
                return Capture.prefs(c).edit().putString("customCategories",saved.toString()).commit();
            } catch (RuntimeException | JSONException invalid) { return false; }
        }
        @JavascriptInterface public String probe() { return ListenerProbe.start(c); }
        @JavascriptInterface public void reconnect() {
            runOnUiThread(() -> CaptureService.sync(c));
        }
        // Only the foreground form's explicit paste button calls this. Never resolve content URIs.
        @JavascriptInterface public String pasteReceipt() {
            try {
                if (foreground.get()!=MainActivity.this) return "";
                ClipboardManager clipboard=c.getSystemService(ClipboardManager.class);
                ClipData clip=clipboard==null?null:clipboard.getPrimaryClip();
                if (clip==null || clip.getItemCount()!=1) return "";
                CharSequence value=clip.getItemAt(0).getText();
                if (value==null || value.length()>4096) return "";
                return value.toString();
            } catch (RuntimeException unavailable) { return ""; }
        }
        @JavascriptInterface public String rows() { return db.all().toString(); }
        @JavascriptInterface public String importedKeys() { return db.importedKeys().toString(); }
        @JavascriptInterface public int importRows(String json) {
            try { return db.importRows(new JSONArray(json)); }
            catch(Exception e) { return -1; }
        }
        @JavascriptInterface public void testPrompt() {
            runOnUiThread(()->Reminder.test(c));
        }
        @JavascriptInterface public long save(String json) {
            try {
                long id = db.save(new JSONObject(json));
                if (id > 0) runOnUiThread(() -> Reminder.clear(c,id));
                return id;
            } catch (Exception e) { return 0; }
        }
        @JavascriptInterface public int confirmPending(String json,String type,String category) {
            try {
                Set<Long> updated = db.confirmPending(new JSONArray(json),type,category);
                if (!updated.isEmpty()) runOnUiThread(() -> Reminder.clearConfirmed(c,updated));
                return updated.size();
            } catch (Exception e) { return -1; }
        }
        @JavascriptInterface public boolean remove(long id) {
            try {
                if (!db.delete(id)) return false;
                runOnUiThread(() -> Reminder.clear(c,id));
                return true;
            } catch (RuntimeException e) { return false; }
        }
        @JavascriptInterface public void toggle(String key,boolean value) {
            if (!Arrays.asList("auto","background","prompt","promptAll","platforms","hidden","wechat","alipay","bank","sms","unionpay").contains(key)
                    && !key.matches("bank:[a-zA-Z0-9_.]+")) return;
            Capture.toggle(c,key,value);
            if (!"hidden".equals(key) && !key.startsWith("prompt")) {
                PlatformHints.clear();
                runOnUiThread(() -> CaptureService.sync(c));
            }
            if (!value && "auto".equals(key)) ListenerProbe.disconnect();
            if (!value && ("auto".equals(key) || "prompt".equals(key)))
                runOnUiThread(() -> Reminder.clear(c,0));
            if (!value && "promptAll".equals(key)) runOnUiThread(() -> Reminder.reconcile(c));
        }
        @JavascriptInterface public void budget(long cents) {
            if (cents>=0 && cents<=99_999_999_999L) Capture.prefs(c).edit().putLong("budget",cents).apply();
        }
        @JavascriptInterface public void permission(String key) {
            runOnUiThread(() -> MainActivity.this.permission(key));
        }
        @JavascriptInterface public String banks() {
            JSONArray apps = new JSONArray();
            Set<String> seen = new HashSet<>();
            Intent launch = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            for (ResolveInfo info : getPackageManager().queryIntentActivities(launch,0)) {
                String pkg = info.activityInfo.packageName;
                if (!seen.add(pkg) || pkg.equals(getPackageName()) || Capture.source(c,pkg)!=null
                        || WalletSource.platformForPackage(pkg)!=null) continue;
                String name = info.loadLabel(getPackageManager()).toString();
                try {
                    apps.put(new JSONObject().put("pkg",pkg).put("name",name)
                            .put("bank",Capture.suggestedBank(name))
                            .put("on",Capture.prefs(c).getBoolean("bank:"+pkg,false)));
                } catch (JSONException ignored) {}
            }
            return apps.toString();
        }
        @JavascriptInterface public String parse(String source,String title,String text) {
            TransactionParser.Result r = TransactionParser.parse(source,title,text);
            if (r != null) try {
                return new JSONObject().put("cents",r.cents).put("channel",r.channel)
                        .put("type",r.type).put("merchant",r.merchant).put("category",r.category).toString();
            } catch (JSONException ignored) {}
            return "null";
        }
        @JavascriptInterface public void exportCsv() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("text/csv")
                        .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,
                                "青屿账本-"+new SimpleDateFormat("yyyyMMdd",Locale.CHINA).format(new Date())+".csv");
                try { startActivityForResult(i,EXPORT); }
                catch (RuntimeException e) { toast("未找到系统文件管理器"); }
            });
        }
    }

    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if (request==PICK_BILL) {
            ValueCallback<Uri[]> callback=billCallback;
            billCallback=null;
            Uri file=result==RESULT_OK && data!=null?data.getData():null;
            if(callback!=null) callback.onReceiveValue(file!=null && "content".equals(file.getScheme())?new Uri[]{file}:null);
            return;
        }
        if (request != EXPORT || result != RESULT_OK || data == null || data.getData()==null) return;
        new Thread(() -> {
            SimpleDateFormat date = new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.CHINA);
            try (OutputStream out = getContentResolver().openOutputStream(data.getData(),"wt");
                 Writer w = new BufferedWriter(new OutputStreamWriter(out,StandardCharsets.UTF_8))) {
                w.write("\ufeff时间,收支,金额（元）,分类,商户或对方,账户,备注,来源\r\n");
                JSONArray rows = LedgerDb.get(this).all();
                for (int i=0;i<rows.length();i++) {
                    JSONObject r = rows.getJSONObject(i);
                    String type = r.getString("type");
                    w.write(date.format(r.getLong("time"))+","+("income".equals(type)?"收入":"transfer".equals(type)?"转账":"支出")
                            +","+java.math.BigDecimal.valueOf(r.getLong("cents"),2).toPlainString());
                    for (String col : new String[]{"category","merchant","channel","note","source"}) {
                        String value = r.optString(col);
                        if (col.equals("category") && value.isEmpty()) value = "待确认";
                        if (col.equals("source")) {
                            switch (value) {
                                case "bank": value = "银行应用"; break;
                                case "sms": value = "银行短信"; break;
                                case "wechat": value = "微信支付"; break;
                                case "alipay": value = "支付宝"; break;
                                case "unionpay": value = "云闪付"; break;
                                case "manual": value = "手动记账"; break;
                                case "ledger": value = "历史账本"; break;
                            }
                        }
                        if (value.trim().matches("(?s)^[=+@\\-].*")) value = "'"+value;
                        w.write(",\""+value.replace("\"","\"\"")+"\"");
                    }
                    w.write("\r\n");
                }
            } catch (Exception e) { toast("导出未完成，请检查存储空间"); return; }
            toast("已导出全部账单");
        }).start();
    }
}
