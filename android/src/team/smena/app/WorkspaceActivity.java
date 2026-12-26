package team.smena.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Set;

public final class WorkspaceActivity extends Activity {
    private static final String ORIGIN = BuildConfig.WEB_ORIGIN;
    private static final Uri BASE = Uri.parse(ORIGIN);
    private static final String CLIENT = "620759260850-7icaj5m76qvehojdlii9fcnmhh0jm4mf.apps.googleusercontent.com";
    private static final int PICK = 42, TREE = 44;
    private static final int MATCH = ViewGroup.LayoutParams.MATCH_PARENT;
    private static final int WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;
    private WebView web;
    private String lastPage;
    private boolean rendererGone;
    private FrameLayout root;
    private ProgressBar progress;
    private Button retry;
    private android.widget.TextView transfer;
    private ValueCallback<Uri[]> picker;
    private CancellationSignal login;
    private DocumentSaver saver;
    private ArrayList<Uri> sharedFiles;
    private String sharedText;
    private androidx.webkit.ScriptHandler shareScript;
    private View video;
    private WebChromeClient.CustomViewCallback closeVideo;

    static boolean trusted(Uri uri) {
        return uri != null && BASE.getScheme().equals(uri.getScheme())
            && BASE.getEncodedAuthority().equals(uri.getEncodedAuthority());
    }

    private boolean appDocument() {
        String url = web.getUrl();
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        return trusted(uri) && uri.getPath() != null && !uri.getPath().startsWith("/api/");
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) SystemBars.apply(this);
    }

    @Override protected void onResume() {
        super.onResume();
        SystemBars.apply(this);
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        SystemBars.apply(this);
        root = new FrameLayout(this);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }
        web = new WebView(this);
        root.addView(web, MATCH, MATCH);
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        root.addView(progress, MATCH, (int) (3 * getResources().getDisplayMetrics().density));
        transfer = new android.widget.TextView(this);
        transfer.setVisibility(View.GONE);
        transfer.setBackgroundColor(0xff333648);
        transfer.setTextColor(0xffffffff);
        transfer.setPadding(16, 10, 16, 10);
        transfer.setGravity(Gravity.CENTER);
        root.addView(transfer, new FrameLayout.LayoutParams(MATCH, WRAP, Gravity.BOTTOM));
        retry = new Button(this);
        retry.setVisibility(View.GONE);
        retry.setText(R.string.retry);
        retry.setOnClickListener(v -> web.reload());
        root.addView(retry, new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER));
        setContentView(root);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setUserAgentString(settings.getUserAgentString() + " SmenaAndroid/2");
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new Navigation());
        web.setWebChromeClient(new Chrome());

        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            retry.setText(R.string.update_webview);
            retry.setOnClickListener(v -> {
                android.content.pm.PackageInfo info = WebView.getCurrentWebViewPackage();
                String pkg = info == null ? "com.google.android.webview" : info.packageName;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg)));
                } catch (ActivityNotFoundException missing) {
                    try { startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg))); }
                    catch (ActivityNotFoundException absent) { notice(R.string.update_webview); }
                }
            });
            retry.setVisibility(View.VISIBLE);
            progress.setVisibility(View.GONE);
            return;
        }

        Set<String> origins = Collections.singleton(ORIGIN);
        // SPA sign-in and sign-out finish after onPageFinished, and a forced
        // process stop can skip onPause entirely. Never expose the cookie to JS.
        WebViewCompat.addWebMessageListener(web, "SmenaSession", origins, (view, msg, origin, main, reply) -> {
            if (!main || !trusted(origin) || !appDocument()) return;
            if ("logout".equals(msg.getData())) {
                clearShare();
                InboxJob.stop(this);
                pendingAlerts = null;
                getSharedPreferences("navigation", MODE_PRIVATE).edit().remove("confirmed").remove("resume").remove("journal").remove("last").apply();
            }
            if (msg.getData() != null && msg.getData().startsWith("resume:")) {
                String path = msg.getData().substring(7);
                android.content.SharedPreferences prefs = getSharedPreferences("navigation", MODE_PRIVATE);
                if (path.matches("/[A-Za-z0-9_-]+/(file|note|task|project|whiteboard)/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+){0,2}/?"))
                    prefs.edit().putString("resume", path).apply();
                else prefs.edit().remove("resume").apply();
            }
            if (msg.getData() != null && msg.getData().matches("appearance:(ru|en):(light|dark|system)")) {
                String value = msg.getData().substring(11);
                android.content.SharedPreferences prefs = getSharedPreferences("navigation", MODE_PRIVATE);
                if (!value.equals(prefs.getString("appearance", ""))) {
                    prefs.edit().putString("appearance", value).apply();
                    SystemBars.apply(this);
                }
            }
            if (msg.getData() != null && msg.getData().matches("section:[a-z]{3,30}"))
                getSharedPreferences("navigation", MODE_PRIVATE).edit().putString("confirmed", msg.getData().substring(8)).apply();
            if ("flush".equals(msg.getData())) CookieManager.getInstance().flush();
            if ("uploads-paused".equals(msg.getData())) finish();
        });
        WebViewCompat.addWebMessageListener(web, "SmenaResearchPin", origins, (view, msg, origin, main, reply) -> {
            if (!main || !trusted(origin) || !appDocument() || !"pin".equals(msg.getData())) return;
            String path = Uri.parse(view.getUrl()).getEncodedPath();
            if (path == null || !path.matches("/[A-Za-z0-9_-]+/project/[A-Za-z0-9_-]+/research/?")) {
                reply.postMessage("unavailable");
                return;
            }
            android.content.SharedPreferences prefs = getSharedPreferences("navigation", MODE_PRIVATE);
            prefs.edit().putString("journal", path).apply();
            // Wait off the UI thread for pending writes. Never re-add a pin removed by logout.
            new Thread(() -> {
                boolean saved = prefs.edit().commit();
                runOnUiThread(() -> {
                    if (!isDestroyed() && !rendererGone && !isFinishing())
                        reply.postMessage(saved && path.equals(prefs.getString("journal", "")) ? "pinned" : "failed");
                });
            }, "journal-flush").start();
        });
        WebViewCompat.addWebMessageListener(web, "SmenaInbox", origins, (view, msg, origin, main, reply) -> {
            if (!main || !trusted(origin) || !appDocument() || msg.getData() == null) return;
            String[] fields = msg.getData().split(":");
            if (fields.length == 0) return;
            if (fields.length == 3 && "status".equals(fields[0])) {
                reply.postMessage(InboxJob.status(this, fields[1], fields[2]));
            } else if (fields.length == 3 && "check".equals(fields[0])) {
                InboxJob.checkNow(getApplicationContext(), fields[1], fields[2], () -> {
                    if (!isDestroyed() && !isFinishing() && appDocument()) reply.postMessage("refresh");
                });
            } else if ("settings".equals(fields[0])) {
                startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
            } else if ("off".equals(fields[0])) { InboxJob.stop(this); notice(R.string.alert_off); reply.postMessage("refresh"); }
            else if (fields.length == 3 && "enable".equals(fields[0])) {
                pendingAlertReply = reply;
                pendingAlerts = fields;
                if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != 0)
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 57);
                else enableAlerts();
            }
        });
        if ("https://smena.team".equals(ORIGIN)) {
            WebViewCompat.addWebMessageListener(web, "SmenaGoogle", origins, (view, msg, origin, main, reply) -> {
                if (main && trusted(origin) && appDocument() && "sign-in".equals(msg.getData())) signIn(reply);
            });
        }
        WebViewCompat.addDocumentStartJavaScript(web, "if(window===top)window.SmenaTree=true;", origins);
        if (getIntent().getBooleanExtra("pickJournal", false))
            WebViewCompat.addDocumentStartJavaScript(web, "if(window===top)window.smenaPickJournal=true;", origins);
        saver = new DocumentSaver(this, web, origins);
        sharedFiles = getIntent().getParcelableArrayListExtra("sharedFiles");
        sharedText = getIntent().getStringExtra("sharedText");
        if (sharedFiles != null || sharedText != null) {
            WebViewCompat.addWebMessageListener(web, "SmenaShare", origins, (view, msg, origin, main, reply) -> {
                if (!main || !trusted(origin) || !appDocument()) return;
                if ("discard".equals(msg.getData())) clearShare();
                if ("caption".equals(msg.getData()) && sharedText != null) reply.postMessage(sharedText);
                if ("text".equals(msg.getData()) && sharedText != null) {
                    reply.postMessage(sharedText);
                    clearShare();
                }
            });
            shareScript = WebViewCompat.addDocumentStartJavaScript(web, "if(window===top)window.smenaIncoming=" +
                (sharedFiles != null ? "'files'" : "'text'") + ";if(window===top)window.smenaShareKind='" +
                    (sharedFiles != null && sharedText != null ? "caption" :
                     sharedText != null && sharedText.trim().matches("(?i)https?://\\S+") ? "link" : "text") + "';", origins);
        }
        String material = getIntent().getStringExtra("materialPath");
        String route = getIntent().getStringExtra("section");
        if (state == null || web.restoreState(state) == null)
            web.loadUrl(ORIGIN + (material != null ? material : "/" + (route == null ? "" : "#" + Uri.encode(route))));
    }

    private void clearShare() {
        if (shareScript != null) { shareScript.remove(); shareScript = null; }
        sharedFiles = null;
        sharedText = null;
        getIntent().removeExtra("sharedFiles");
        getIntent().removeExtra("sharedText");
        web.evaluateJavascript("window.smenaIncoming=null", null);
    }

    private String[] pendingAlerts;
    private androidx.webkit.JavaScriptReplyProxy pendingAlertReply;
    private void enableAlerts() {
        String[] fields = pendingAlerts;
        pendingAlerts = null;
        if (fields == null || !appDocument()) return;
        if (InboxJob.start(this, fields[1], fields[2])) {
            InboxJob.show(this, true);
            notice(R.string.alert_test);
        } else notice(R.string.alert_denied);
        if (pendingAlertReply != null) pendingAlertReply.postMessage("refresh");
        pendingAlertReply = null;
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == 57) enableAlerts();
    }

    private void signIn(JavaScriptReplyProxy reply) {
        if (login != null) return;
        CancellationSignal current = new CancellationSignal();
        login = current;
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(new GetSignInWithGoogleOption.Builder(CLIENT).build()).build();
        CredentialManager.create(this).getCredentialAsync(this, request, current, this::runOnUiThread,
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override public void onResult(GetCredentialResponse response) {
                    if (login != current || current.isCanceled()) return;
                    login = null;
                    if (!appDocument()) return;
                    try {
                        if (!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(response.getCredential().getType()))
                            throw new IllegalArgumentException();
                        GoogleIdTokenCredential account = GoogleIdTokenCredential.createFrom(response.getCredential().getData());
                        reply.postMessage(account.getIdToken());
                    } catch (Exception invalid) {
                        reply.postMessage("");
                        notice(R.string.signin_error);
                    }
                }
                @Override public void onError(GetCredentialException error) {
                    if (login != current || current.isCanceled()) return;
                    login = null;
                    reply.postMessage("");
                    if (!(error instanceof GetCredentialCancellationException)) notice(R.string.signin_error);
                }
            });
    }

    private void cancelLogin() {
        if (login != null) login.cancel();
        login = null;
    }

    private final class Navigation extends WebViewClient {
        @Override public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
            Uri uri = Uri.parse(url);
            String path = uri.getEncodedPath();
            lastPage = trusted(uri) && path != null && !path.startsWith("/api/")
                && path.matches("/[A-Za-z0-9_/-]*") ? path : null;
        }

        @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
            if (view != web || rendererGone) return true;
            rendererGone = true;
            android.util.Log.w("SmenaWebView", "Renderer lost, crash=" + detail.didCrash());
            cancelLogin();
            if (saver != null) { saver.destroy(); saver = null; }
            picker = null;
            exitVideo();
            root.removeView(view);
            view.destroy();
            progress.setVisibility(View.GONE);
            retry.setText(R.string.restore_screen);
            retry.setOnClickListener(v -> {
                Intent restart = new Intent(WorkspaceActivity.this, WorkspaceActivity.class);
                if (lastPage != null) restart.putExtra("materialPath", lastPage);
                startActivity(restart);
                finish();
            });
            retry.setVisibility(View.VISIBLE);
            return true;
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!request.isForMainFrame()) return false;
            Uri target = request.getUrl();
            if (trusted(target)) return false;
            // Keep the authenticated WebView on the team origin even for target=_blank links.
            String scheme = target.getScheme();
            if (request.hasGesture() && ("https".equals(scheme) || "http".equals(scheme) || "mailto".equals(scheme))) {
                new AlertDialog.Builder(WorkspaceActivity.this).setTitle(R.string.external)
                    .setMessage(target.toString()).setNegativeButton(android.R.string.cancel, null)
                    .setPositiveButton(R.string.open, (dialog, which) -> {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, target).addCategory(Intent.CATEGORY_BROWSABLE));
                        } catch (ActivityNotFoundException e) { notice(R.string.no_handler); }
                    }).show();
            }
            return true;
        }

        @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            cancelLogin();
            if (picker != null) { picker.onReceiveValue(null); picker = null; }
            if (saver != null) saver.cancel();
            web.setVisibility(View.VISIBLE);
            retry.setVisibility(View.GONE);
        }

        @Override public void onPageFinished(WebView view, String url) {
            CookieManager.getInstance().flush();
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) showRetry(request.getUrl(), R.string.retry);
        }

        @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
            if (request.isForMainFrame() && error.getStatusCode() >= 500) showRetry(request.getUrl(), R.string.server_retry);
        }

        private void showRetry(Uri url, int label) {
            retry.setText(label);
            retry.setOnClickListener(v -> web.loadUrl(trusted(url) ? url.toString() : ORIGIN + "/"));
            web.setVisibility(View.INVISIBLE);
            retry.setVisibility(View.VISIBLE);
            progress.setVisibility(View.GONE);
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override public void onProgressChanged(WebView view, int value) {
            progress.setProgress(value);
            progress.setVisibility(value >= 100 ? View.GONE : View.VISIBLE);
        }

        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
            if (!appDocument() || picker != null) {
                result.onReceiveValue(null);
                return true;
            }
            if (java.util.Arrays.asList(params.getAcceptTypes()).contains("application/x-smena-share")) {
                result.onReceiveValue(sharedFiles != null ? sharedFiles.toArray(new Uri[0]) : null);
                clearShare();
                return true;
            }
            picker = result;
            if (java.util.Arrays.asList(params.getAcceptTypes()).contains("application/x-smena-tree")) {
                try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), TREE); }
                catch (ActivityNotFoundException e) { picker = null; result.onReceiveValue(null); notice(R.string.no_handler); }
                return true;
            }
            Intent select = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            String[] types = params.getAcceptTypes();
            if (types.length > 0 && java.util.Arrays.stream(types).allMatch(t -> t != null && t.contains("/")))
                select.putExtra(Intent.EXTRA_MIME_TYPES, types);
            try { startActivityForResult(select, PICK); }
            catch (ActivityNotFoundException e) {
                picker = null;
                result.onReceiveValue(null);
                notice(R.string.no_handler);
            }
            return true;
        }

        @Override public void onShowCustomView(View view, CustomViewCallback callback) {
            if (video != null) { callback.onCustomViewHidden(); return; }
            video = view;
            closeVideo = callback;
            root.addView(video, MATCH, MATCH);
        }

        @Override public void onHideCustomView() { exitVideo(); }
    }

    private void exitVideo() {
        if (video == null) return;
        root.removeView(video);
        video = null;
        closeVideo.onCustomViewHidden();
        closeVideo = null;
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == DocumentSaver.SAVE && saver != null) {
            saver.selected(result == RESULT_OK && data != null ? data.getData() : null);
        } else if (request == TREE && picker != null) {
            if (result != RESULT_OK || data == null || data.getData() == null || !appDocument()) {
                picker.onReceiveValue(null);
                picker = null;
                return;
            }
            ValueCallback<Uri[]> target = picker;
            Uri tree = data.getData();
            new Thread(() -> {
                FolderSelection selection = new FolderSelection(getContentResolver(), tree);
                boolean ok = selection.read();
                runOnUiThread(() -> {
                    if (isDestroyed() || picker != target) return;
                    if (!ok || !appDocument()) {
                        picker = null;
                        target.onReceiveValue(null);
                        notice(R.string.tree_error);
                        return;
                    }
                    web.evaluateJavascript("window.smenaTreePaths=" + selection.paths + ";true", ignored -> {
                        if (isDestroyed() || picker != target) return;
                        picker = null;
                        target.onReceiveValue(appDocument() ? selection.files.toArray(new Uri[0]) : null);
                    });
                });
            }, "folder-picker").start();
        } else if (request == PICK && picker != null) {
            ArrayList<Uri> uris = new ArrayList<>();
            if (result == RESULT_OK && data != null && appDocument()) {
                if (data.getClipData() != null) {
                    for (int i = 0; i < data.getClipData().getItemCount(); i++)
                        addDocument(uris, data.getClipData().getItemAt(i).getUri());
                } else addDocument(uris, data.getData());
            }
            picker.onReceiveValue(uris.isEmpty() ? null : uris.toArray(new Uri[0]));
            picker = null;
        }
    }

    private void addDocument(ArrayList<Uri> files, Uri uri) {
        if (uri != null && "content".equals(uri.getScheme()) && !files.contains(uri)) files.add(uri);
    }

    void notice(int message) { Toast.makeText(this, message, Toast.LENGTH_LONG).show(); }

    void showBytes(String name, long bytes, long total) {
        String amount = android.text.format.Formatter.formatShortFileSize(this, bytes);
        if (total > 0) {
            int pct = (int) Math.min(99, 100.0 * bytes / total);
            progress.setIndeterminate(false);
            progress.setProgress(pct);
            amount += " / " + android.text.format.Formatter.formatShortFileSize(this, total) + " · " + pct + "%";
        }
        transfer.setText((name.length() > 36 ? "…" + name.substring(name.length() - 34) : name) + " · " + amount);
        transfer.setVisibility(View.VISIBLE);
    }

    void saving(boolean active) {
        if (!active && transfer != null) transfer.setVisibility(View.GONE);
        progress.setIndeterminate(active);
        progress.setVisibility(active ? View.VISIBLE : View.GONE);
        if (!rendererGone) web.setKeepScreenOn(active);
    }

    @Override public void onBackPressed() {
        if (video != null) { exitVideo(); return; }
        if (saver != null && saver.inProgress()) {
            new AlertDialog.Builder(this).setMessage(R.string.stop_save)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.stop, (dialog, which) -> saver.stop()).show();
            return;
        }
        if (rendererGone || !appDocument()) { finish(); return; }
        // Let the active page dismiss transient UI before moving through history.
        // Older overlay handlers close their surface without calling preventDefault.
        web.evaluateJavascript("(() => { const target = document.activeElement || document.body; if (!target) return false;"
            + "const overlay = document.querySelector('.modal, .pop, .knowledge-drawer, .drawer, .palette, .side-scrim,"
            + " .inbox-narrow.has-selection, .graph-page.is-focused');"
            + "const event = new KeyboardEvent('keydown',{key:'Escape', bubbles:true, cancelable:true});"
            + "return !target.dispatchEvent(event) || !!overlay; })()",
            handled -> {
                if (!"true".equals(handled)) {
                    if (web.canGoBack()) web.goBack();
                    else checkUploads();
                }
            });
    }

    private void checkUploads() {
        web.evaluateJavascript("window.smenaUploadGuard?.status() || 0", status -> {
            if (isFinishing() || isDestroyed()) return;
            if (!"1".equals(status) && !"2".equals(status)) { finish(); return; }
            boolean resumable = "2".equals(status);
            new AlertDialog.Builder(this)
                .setMessage(resumable ? R.string.pause_info : R.string.upload_info)
                .setNegativeButton(R.string.stay, null)
                .setPositiveButton(resumable ? R.string.pause_leave : R.string.leave, (d, w) -> {
                    if (resumable) web.evaluateJavascript("window.smenaUploadGuard?.pause()", null);
                    else finish();
                }).show();
        });
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (!rendererGone) web.saveState(state);
    }

    @Override protected void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override protected void onDestroy() {
        cancelLogin();
        if (saver != null) saver.destroy();
        if (picker != null) picker.onReceiveValue(null);
        exitVideo();
        if (!rendererGone) {
            root.removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
}
