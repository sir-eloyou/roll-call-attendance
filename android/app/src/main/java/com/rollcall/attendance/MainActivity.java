package com.rollcall.attendance;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Hosts the bundled attendance web app in a WebView.
 * The page is served from a virtual HTTPS origin so browser storage and
 * database requests work the same way as on the website.
 */
public class MainActivity extends Activity {
    private static final String TAG = "RollCall";
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String APP_URL = "https://" + APP_HOST + "/index.html";
    private static final String ASSET_ROOT = "www";
    private static final int REQUEST_STORAGE = 4101;
    private static final int PAPER_COLOR = Color.parseColor("#F5F0E6");

    private WebView webView;
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private String pendingCsvName;
    private byte[] pendingCsvBytes;
    private String pendingOAuthUrl;
    private boolean pageReady;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(PAPER_COLOR);

        webView = new WebView(this);
        webView.setBackgroundColor(PAPER_COLOR);
        root.addView(webView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT));

        setContentView(root);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Api30.applyEdgeToEdge(this, root);
        } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O_MR1) {
            // Android 7.0-8.0 uses white navigation icons, so give them a dark bar.
            getWindow().setNavigationBarColor(Color.parseColor("#1B4D3E"));
        }

        configureWebView();
        handleOAuthIntent(getIntent());
        webView.loadUrl(APP_URL);
    }

    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMediaPlaybackRequiresUserGesture(true);

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.addJavascriptInterface(new DownloadBridge(), "AndroidApp");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                Log.d(TAG, consoleMessage.message() + " (line " + consoleMessage.lineNumber() + ")");
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (APP_HOST.equals(uri.getHost())) {
                    return serveAsset(uri);
                }
                return null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (APP_HOST.equals(uri.getHost())) {
                    return false;
                }

                String scheme = uri.getScheme();
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception error) {
                        Log.w(TAG, "No browser is available for " + uri, error);
                    }
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                deliverPendingOAuth();
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleOAuthIntent(intent);
    }

    /** Brings the sign-in result from rollcall://auth-callback back to the page. */
    private void handleOAuthIntent(Intent intent) {
        if (intent == null || intent.getData() == null) return;
        Uri uri = intent.getData();
        if (!"rollcall".equals(uri.getScheme()) || !"auth-callback".equals(uri.getHost())) return;
        pendingOAuthUrl = uri.toString();
        if (pageReady) deliverPendingOAuth();
    }

    private void deliverPendingOAuth() {
        if (!pageReady || pendingOAuthUrl == null || webView == null) return;
        String url = pendingOAuthUrl;
        pendingOAuthUrl = null;
        String script = "window.onNativeOAuthCallback && window.onNativeOAuthCallback("
            + JSONObject.quote(url) + ");";
        webView.evaluateJavascript(script, null);
    }

    private void notifyOAuthError(String message) {
        final String script = "window.onNativeOAuthError && window.onNativeOAuthError("
            + JSONObject.quote(message) + ");";
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(script, null);
            }
        });
    }

    private WebResourceResponse serveAsset(Uri uri) {
        String path = uri.getPath();
        if (path == null || path.isEmpty() || "/".equals(path)) {
            path = "/index.html";
        }
        while (path.startsWith("/")) {
            path = path.substring(1);
        }
        if (path.isEmpty()) {
            path = "index.html";
        }
        if (path.contains("..") || path.contains("\\")) {
            return notFound();
        }

        try {
            InputStream stream = getAssets().open(ASSET_ROOT + "/" + path);
            String mime = guessMime(path);
            boolean isText = mime.startsWith("text/")
                || "application/javascript".equals(mime)
                || "application/json".equals(mime)
                || "image/svg+xml".equals(mime);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            headers.put("X-Content-Type-Options", "nosniff");
            return new WebResourceResponse(mime, isText ? "utf-8" : null, 200, "OK", headers, stream);
        } catch (IOException error) {
            return notFound();
        }
    }

    private static WebResourceResponse notFound() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse(
            "text/plain",
            "utf-8",
            404,
            "Not Found",
            headers,
            new ByteArrayInputStream("Not found".getBytes(StandardCharsets.UTF_8)));
    }

    private static String guessMime(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js")) return "application/javascript";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".csv")) return "text/csv";
        return "application/octet-stream";
    }

    private final class DownloadBridge {
        @JavascriptInterface
        public void startOAuth(String url) {
            if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
                notifyOAuthError("Could not open the sign-in page.");
                return;
            }
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception error) {
                    Log.w(TAG, "No browser is available for sign in", error);
                    notifyOAuthError("No browser is available to sign in. Install a browser and try again.");
                }
            });
        }

        @JavascriptInterface
        public void saveCsv(String fileName, String csvContent) {
            final String safeName = sanitizeCsvName(fileName);
            final byte[] bytes = (csvContent == null ? "" : csvContent)
                .getBytes(StandardCharsets.UTF_8);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ioExecutor.execute(() -> writeCsvWithMediaStore(safeName, bytes));
                return;
            }

            if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> {
                    pendingCsvName = safeName;
                    pendingCsvBytes = bytes;
                    requestPermissions(
                        new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                        REQUEST_STORAGE);
                });
                return;
            }

            ioExecutor.execute(() -> writeCsvLegacy(safeName, bytes));
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQUEST_STORAGE) {
            return;
        }

        final String name = pendingCsvName;
        final byte[] bytes = pendingCsvBytes;
        pendingCsvName = null;
        pendingCsvBytes = null;

        if (name == null || bytes == null) {
            return;
        }
        if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            ioExecutor.execute(() -> writeCsvLegacy(name, bytes));
        } else {
            notifyCsvResult(false, "Storage permission is needed to save the CSV file.");
        }
    }

    private void writeCsvWithMediaStore(String name, byte[] bytes) {
        try {
            Api29.insertCsv(getContentResolver(), name, bytes);
            notifyCsvResult(true, "CSV saved to your Downloads folder.");
        } catch (Exception error) {
            Log.w(TAG, "Could not save the CSV file", error);
            notifyCsvResult(false, "Could not save the CSV file.");
        }
    }

    @SuppressWarnings("deprecation")
    private void writeCsvLegacy(String name, byte[] bytes) {
        try {
            File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            if (!dir.exists() && !dir.mkdirs()) {
                throw new IOException("Could not create the Downloads folder.");
            }

            String base = name.substring(0, name.length() - 4);
            File file = new File(dir, name);
            int copy = 1;
            while (file.exists()) {
                file = new File(dir, base + " (" + copy + ").csv");
                copy += 1;
            }

            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
            notifyCsvResult(true, "CSV saved to your Downloads folder.");
        } catch (Exception error) {
            Log.w(TAG, "Could not save the CSV file", error);
            notifyCsvResult(false, "Could not save the CSV file.");
        }
    }

    private void notifyCsvResult(boolean ok, String message) {
        final String script = "window.onNativeCsvSaved && window.onNativeCsvSaved("
            + (ok ? "true" : "false") + "," + JSONObject.quote(message) + ");";
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(script, null);
            }
        });
    }

    private static String sanitizeCsvName(String raw) {
        String name = raw == null ? "" : raw.replaceAll("[^A-Za-z0-9._-]", "_");
        while (name.startsWith(".")) {
            name = "_" + name.substring(1);
        }
        if (name.isEmpty()) {
            name = "attendance.csv";
        }
        if (!name.toLowerCase(Locale.US).endsWith(".csv")) {
            name = name + ".csv";
        }
        return name;
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        ioExecutor.shutdownNow();
        super.onDestroy();
    }

    /** Android 11+ draws the page edge to edge; pad it around the system bars and keyboard. */
    private static final class Api30 {
        static void applyEdgeToEdge(Activity activity, FrameLayout root) {
            Window window = activity.getWindow();
            window.setDecorFitsSystemWindows(false);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);

            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attributes);

            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                int lightBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(lightBars, lightBars);
            }

            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
                return WindowInsets.CONSUMED;
            });
            root.requestApplyInsets();
        }
    }

    /** Android 10+ saves the file through MediaStore, so no storage permission is needed. */
    private static final class Api29 {
        static void insertCsv(ContentResolver resolver, String name, byte[] bytes) throws IOException {
            Uri item = null;
            try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "text/csv");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                item = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (item == null) {
                    throw new IOException("Could not create the download entry.");
                }

                try (OutputStream out = resolver.openOutputStream(item)) {
                    if (out == null) {
                        throw new IOException("Could not open the download entry.");
                    }
                    out.write(bytes);
                    out.flush();
                }

                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(item, done, null, null);
            } catch (IOException | RuntimeException error) {
                if (item != null) {
                    try {
                        resolver.delete(item, null, null);
                    } catch (Exception ignored) {
                        // Nothing else to clean up.
                    }
                }
                throw error;
            }
        }
    }
}
