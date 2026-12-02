package io.github.bennylucier.inlaytool;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Shows the bundled web app (assets/www) in a WebView.
 *
 * The files are served from https://appassets.androidplatform.net/ rather than
 * file:// because the app uses JavaScript modules, which browsers refuse to load
 * from file:// URLs. The WebView also needs help with two things a browser does
 * itself: picking files (<input type="file">) and saving downloads.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final int REQ_OPEN = 1;
    private static final int REQ_SAVE = 2;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;

    // The download being received from JavaScript, then waiting for a save location.
    private ByteArrayOutputStream incoming;
    private String incomingName, incomingMime;
    private byte[] pendingData;
    private String pendingName;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);

        web.addJavascriptInterface(new Saver(), "AndroidSaver");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());

        if (state != null) web.restoreState(state);
        else web.loadUrl(START);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    // ---- Serving the bundled files ----

    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (!HOST.equals(u.getHost())) return null; // let the WebView fetch it
            String path = u.getPath();
            if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Access-Control-Allow-Origin", "*");
            headers.put("Cache-Control", "no-cache");
            try {
                InputStream in = getAssets().open("www" + path);
                return new WebResourceResponse(mime(path), mime(path).startsWith("text/") ? "utf-8" : null,
                        200, "OK", headers, in);
            } catch (Exception e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers,
                        new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            Uri u = Uri.parse(url);
            if (HOST.equals(u.getHost())) return false;
            // Links to other sites open in the browser.
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, u));
            } catch (ActivityNotFoundException ignored) {
            }
            return true;
        }
    }

    private static String mime(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".stl")) return "model/stl";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".otf")) return "font/otf";
        return "application/octet-stream";
    }

    // ---- <input type="file"> ----

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            // Accept lists like ".stl" are not MIME types, so ask for any file.
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE)
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(Intent.createChooser(i, "Choose a file"), REQ_OPEN);
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                return false;
            }
            return true;
        }
    }

    // ---- Downloads ----

    /** Called from android-shim.js with the file in base64 chunks. */
    private class Saver {
        @JavascriptInterface
        public void begin(String name, String mime) {
            synchronized (MainActivity.this) {
                incoming = new ByteArrayOutputStream();
                incomingName = name;
                incomingMime = mime;
            }
        }

        @JavascriptInterface
        public void chunk(String b64) {
            synchronized (MainActivity.this) {
                if (incoming == null) return;
                byte[] b = Base64.decode(b64, Base64.DEFAULT);
                incoming.write(b, 0, b.length);
            }
        }

        @JavascriptInterface
        public void end() {
            final byte[] data;
            final String name, mime;
            synchronized (MainActivity.this) {
                if (incoming == null) return;
                data = incoming.toByteArray();
                name = incomingName;
                mime = incomingMime;
                incoming = null;
            }
            runOnUiThread(new Runnable() {
                public void run() {
                    askWhereToSave(data, name, mime);
                }
            });
        }
    }

    private void askWhereToSave(byte[] data, String name, String mime) {
        pendingData = data;
        pendingName = name;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        // Go by the file name first: the save dialog may otherwise add an extension.
        String type = guessMime(name);
        if (type == null) type = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
        i.setType(type);
        i.putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(i, REQ_SAVE);
        } catch (ActivityNotFoundException e) {
            pendingData = null;
            Toast.makeText(this, "No app on this device can save files", Toast.LENGTH_LONG).show();
        }
    }

    private static String guessMime(String name) {
        String n = name == null ? "" : name.toLowerCase();
        if (n.endsWith(".zip")) return "application/zip";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".stl")) return "model/stl";
        if (n.endsWith(".3mf")) return "model/3mf";
        return null;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == REQ_OPEN) {
            Uri[] picked = null;
            if (result == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    picked = new Uri[clip.getItemCount()];
                    for (int k = 0; k < picked.length; k++) picked[k] = clip.getItemAt(k).getUri();
                } else if (data.getData() != null) {
                    picked = new Uri[]{data.getData()};
                }
            }
            if (fileCallback != null) fileCallback.onReceiveValue(picked);
            fileCallback = null;
        } else if (request == REQ_SAVE) {
            final byte[] bytes = pendingData;
            final String name = pendingName;
            pendingData = null;
            if (result != RESULT_OK || data == null || data.getData() == null || bytes == null) return;
            final Uri target = data.getData();
            new Thread(new Runnable() {
                public void run() {
                    String msg;
                    try {
                        OutputStream out = getContentResolver().openOutputStream(target, "w");
                        out.write(bytes);
                        out.close();
                        msg = "Saved " + name;
                    } catch (Exception e) {
                        msg = "Could not save " + name + ": " + e.getMessage();
                    }
                    final String m = msg;
                    runOnUiThread(new Runnable() {
                        public void run() {
                            Toast.makeText(MainActivity.this, m, Toast.LENGTH_LONG).show();
                        }
                    });
                }
            }).start();
        } else {
            super.onActivityResult(request, result, data);
        }
    }
}
