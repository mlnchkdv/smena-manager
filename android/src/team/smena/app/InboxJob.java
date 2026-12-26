package team.smena.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.PersistableBundle;
import android.webkit.CookieManager;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/** Opt-in, generic alerts. The OS schedules checks. No token or message text in the job. */
public final class InboxJob extends JobService {
    private static final String CHANNEL = "inbox";
    private static final int ID = 52;
    private volatile JobParameters running;

    static boolean allowed(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.inbox), NotificationManager.IMPORTANCE_DEFAULT));
        return m.areNotificationsEnabled() && m.getNotificationChannel(CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static String status(Context c, String workspace, String account) {
        JobInfo job = c.getSystemService(JobScheduler.class).getPendingJob(ID);
        if (!allowed(c)) return job == null ? "blocked:0" : "paused:0";
        if (job == null) return "off:0";
        if (!workspace.equals(job.getExtras().getString("workspace")) ||
                !account.equals(job.getExtras().getString("account"))) return "other:0";
        SharedPreferences prefs = c.getSharedPreferences(CHANNEL, MODE_PRIVATE);
        return "on:" + prefs.getLong("checked", 0) + ":" + prefs.getString("result", "waiting");
    }

    static void stop(Context c) {
        c.getSystemService(JobScheduler.class).cancel(ID);
        c.getSystemService(NotificationManager.class).cancel(ID);
        c.getSharedPreferences(CHANNEL, MODE_PRIVATE).edit().clear().apply();
    }

    static boolean start(Context c, String workspace, String account) {
        if (!workspace.matches("[a-zA-Z0-9._-]{1,128}") || !account.matches("[a-zA-Z0-9%._@+-]{1,256}") || !allowed(c)) return false;
        stop(c);
        PersistableBundle data = new PersistableBundle();
        data.putString("workspace", workspace);
        data.putString("account", account);
        String key = java.util.UUID.randomUUID().toString();
        data.putString("key", key);
        JobInfo job = new JobInfo.Builder(ID, new ComponentName(c, InboxJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setPeriodic(900000L).setExtras(data).build();
        if (c.getSystemService(JobScheduler.class).schedule(job) != JobScheduler.RESULT_SUCCESS) return false;
        c.getSharedPreferences(CHANNEL, MODE_PRIVATE).edit().putString("key", key).putLong("since", System.currentTimeMillis()).apply();
        return true;
    }

    static void show(Context c, boolean test) {
        if (!allowed(c)) return;
        Intent intent = new Intent(c, WorkspaceActivity.class).putExtra("section","notifications");
        PendingIntent open = PendingIntent.getActivity(c, ID, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        c.getSystemService(NotificationManager.class).notify(ID, new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.inbox).setContentTitle(c.getString(R.string.app_name))
            .setContentText(c.getString(test ? R.string.alert_test : R.string.alert_new))
            .setAutoCancel(true).setContentIntent(open).build());
    }

    // Only the scheduled job advances the notification watermark.
    private static long fetchLatest(PersistableBundle scope, String cookie) {
        if (cookie == null || cookie.isEmpty()) return -2;
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(BuildConfig.WEB_ORIGIN + "/api/notifications/android").openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setReadTimeout(10000);
            connection.setConnectTimeout(10000);
            connection.setRequestProperty("Cookie", cookie);
            connection.setRequestProperty("X-Smena-Workspace", scope.getString("workspace"));
            connection.setRequestProperty("X-Smena-Account", scope.getString("account"));
            int status = connection.getResponseCode();
            if (status == 401) return -2;
            if (status != 200) return -3;
            try (BufferedReader r = new BufferedReader(new InputStreamReader(connection.getInputStream(), "UTF-8"))) {
                return new JSONObject(r.readLine()).getLong("latest");
            }
        } catch (java.io.IOException offline) {
            return -1;
        } catch (Exception invalidResponse) {
            return -3;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static boolean record(SharedPreferences prefs, PersistableBundle scope, long latest) {
        if (!scope.getString("key").equals(prefs.getString("key",""))) return false;
        SharedPreferences.Editor edit = prefs.edit();
        if (latest >= 0) edit.putLong("checked", System.currentTimeMillis());
        edit.putString("result", latest >= 0 ? "ok" : latest == -2 ? "auth" : latest == -1 ? "offline" : "failed").apply();
        return true;
    }

    static void checkNow(Context c, String workspace, String account, Runnable done) {
        JobInfo job = c.getSystemService(JobScheduler.class).getPendingJob(ID);
        if (job == null || !status(c, workspace, account).startsWith("on:")) { done.run(); return; }
        String cookie = CookieManager.getInstance().getCookie(BuildConfig.WEB_ORIGIN);
        new Thread(() -> {
            long latest = fetchLatest(job.getExtras(), cookie);
            new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> {
                record(c.getSharedPreferences(CHANNEL, MODE_PRIVATE), job.getExtras(), latest);
                done.run();
            });
        }, "inbox-manual").start();
    }

    @Override public boolean onStartJob(JobParameters params) {
        String cookie = CookieManager.getInstance().getCookie(BuildConfig.WEB_ORIGIN);
        if (!allowed(this)) return false;
        running = params;
        new Thread(() -> {
            final long latest = fetchLatest(params.getExtras(), cookie);
            getMainExecutorCompat(() -> {
                if (running != params) return;
                running = null;
                SharedPreferences prefs = getSharedPreferences(CHANNEL, MODE_PRIVATE);
                boolean current = record(prefs, params.getExtras(), latest);
                if (current && latest >= 0) prefs.edit().putLong("checked", System.currentTimeMillis()).apply();
                if (current && latest > prefs.getLong("since",0)) {
                    show(this, false);
                    prefs.edit().putLong("since", latest).apply();
                }
                jobFinished(params, false);
            });
        }, "inbox-check").start();
        return true;
    }

    private void getMainExecutorCompat(Runnable task) {
        new android.os.Handler(getMainLooper()).post(task);
    }
    @Override public boolean onStopJob(JobParameters params) {
        if (params == running) running = null;
        return false;
    }
}
