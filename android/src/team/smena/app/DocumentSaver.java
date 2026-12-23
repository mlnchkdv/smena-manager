package team.smena.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** One document at a time, with an acknowledgement after each write. */
final class DocumentSaver {
    static final int SAVE = 43;
    private final WorkspaceActivity host;
    private final ExecutorService disk = Executors.newSingleThreadExecutor();
    private JavaScriptReplyProxy client;
    private OutputStream output; // Only accessed on the disk executor.
    private boolean picking, writing;
    private String currentName;
    private long written, total, lastUpdate;

    DocumentSaver(WorkspaceActivity activity, WebView web, Set<String> origins) {
        host = activity;
        WebViewCompat.addWebMessageListener(web, "SmenaSave", origins, (view, message, origin, main, reply) -> {
            if (!main || !WorkspaceActivity.trusted(origin) || message.getData() == null) return;
            String value = message.getData();
            if (value.startsWith("save:") && client == null && !picking) {
                String name = value.substring(5).replaceAll("[/\\\\\\p{Cntrl}]", "_").trim();
                if (name.length() > 200) name = name.substring(name.length() - 200);
                currentName = name;
                written = lastUpdate = 0;
                total = -1;
                client = reply;
                picking = true;
                try {
                    host.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream")
                        .putExtra(Intent.EXTRA_TITLE, name.isEmpty() ? "smena" : name), SAVE);
                } catch (ActivityNotFoundException e) {
                    picking = false;
                    fail(reply);
                }
            } else if (client == reply && !picking && !writing) {
                if (value.matches("size:[0-9]{1,16}") && written == 0) {
                    total = Long.parseLong(value.substring(5));
                    reply.postMessage("ok");
                } else if ("end".equals(value) && (total < 0 || written == total)) write(reply, null, null);
                else if (value.startsWith("data:") && value.length() <= 180000) write(reply, null, value.substring(5));
                else fail(reply);
            } else if (client != reply) reply.postMessage("cancel");
        });
        try (InputStream stream = host.getAssets().open("save.js")) {
            java.io.ByteArrayOutputStream data = new java.io.ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            for (int n; (n = stream.read(buffer)) != -1;) data.write(buffer, 0, n);
            WebViewCompat.addDocumentStartJavaScript(web, new String(data.toByteArray(), StandardCharsets.UTF_8), origins);
        } catch (IOException e) { host.notice(R.string.save_error); }
    }

    void selected(Uri uri) {
        picking = false;
        if (client == null) return;
        if (uri == null || !"content".equals(uri.getScheme())) {
            client.postMessage("cancel");
            cancel();
        } else {
            host.saving(true);
            write(client, uri, null);
        }
    }

    private void write(JavaScriptReplyProxy reply, Uri uri, String payload) {
        writing = true;
        boolean end = uri == null && payload == null;
        disk.execute(() -> {
            try {
                int count = 0;
                if (uri != null) {
                    output = host.getContentResolver().openOutputStream(uri, "wt");
                    if (output == null) throw new IOException();
                } else if (end) {
                    output.close();
                    output = null;
                } else {
                    byte[] data = Base64.decode(payload, Base64.NO_WRAP);
                    output.write(data);
                    count = data.length;
                }
                final int accepted = count;
                host.runOnUiThread(() -> {
                    if (client != reply) return;
                    writing = false;
                    written += accepted;
                    long now = android.os.SystemClock.elapsedRealtime();
                    if (!end && now - lastUpdate >= 250) {
                        host.showBytes(currentName, written, total);
                        lastUpdate = now;
                    }
                    if (end) {
                        client = null;
                        host.saving(false);
                        host.notice(R.string.saved);
                    }
                    reply.postMessage("ok");
                });
            } catch (IOException | RuntimeException e) {
                host.runOnUiThread(() -> fail(reply));
            }
        });
    }

    private void fail(JavaScriptReplyProxy reply) {
        if (client != reply) return;
        reply.postMessage("error");
        host.notice(R.string.save_error);
        cancel();
    }

    boolean inProgress() { return client != null && !picking; }

    void stop() {
        if (client != null) client.postMessage("cancel");
        cancel();
    }

    void cancel() {
        if (client != null) host.saving(false);
        client = null;
        writing = false;
        disk.execute(() -> {
            try { if (output != null) output.close(); } catch (IOException ignored) { }
            output = null;
        });
    }

    void destroy() {
        cancel();
        disk.shutdown();
    }
}
