package team.smena.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public final class MainActivity extends Activity {
    private static final String PREFIX = "team.smena.app.";
    private static final int MATCH = ViewGroup.LayoutParams.MATCH_PARENT;
    private static final int WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;
    private static final class Section {
        final String route;
        final int label, icon;

        Section(String route, int label, int icon) {
            this.route = route;
            this.label = label;
            this.icon = icon;
        }
    }

    private static final Section[] SECTIONS = {
        new Section("mytasks", R.string.mytasks, R.drawable.mytasks),
        new Section("files", R.string.files, R.drawable.files),
        new Section("knowledge", R.string.knowledge, R.drawable.knowledge),
        new Section("calendar", R.string.calendar, R.drawable.calendar),
        new Section("projects", R.string.projects, R.drawable.projects),
        new Section("bookmarks", R.string.bookmarks, R.drawable.bookmarks),
        new Section("inbox", R.string.inbox, R.drawable.inbox),
        new Section("whiteboards", R.string.whiteboards, R.drawable.whiteboards),
        new Section("graph", R.string.graph, R.drawable.graph),
        new Section("search", R.string.search, R.drawable.search),
    };

    private SharedPreferences prefs;
    private LinearLayout grid;
    private Button home;
    private TextView hint;
    private String appearance;
    private AlertDialog shortcutsDialog;
    private java.util.function.Supplier<Bundle> shortcutSnapshot;

    @Override protected void onSaveInstanceState(Bundle state) {
        if (shortcutsDialog != null && shortcutsDialog.isShowing()) {
            state.putBundle("shortcutDraft", shortcutSnapshot.get());
        }
        super.onSaveInstanceState(state);
    }

    @Override protected void onDestroy() {
        if (shortcutsDialog != null) shortcutsDialog.dismiss();
        super.onDestroy();
    }

    @Override protected void attachBaseContext(android.content.Context base) {
        appearance = base.getSharedPreferences("navigation", MODE_PRIVATE).getString("appearance", "");
        if (!appearance.isEmpty()) {
            android.content.res.Configuration config = new android.content.res.Configuration(base.getResources().getConfiguration());
            config.setLocale(java.util.Locale.forLanguageTag(appearance.substring(0, 2)));
            if (!appearance.endsWith("system")) {
                config.uiMode = (config.uiMode & ~android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                    | (appearance.endsWith("dark") ? android.content.res.Configuration.UI_MODE_NIGHT_YES : android.content.res.Configuration.UI_MODE_NIGHT_NO);
            }
            base = base.createConfigurationContext(config);
        }
        super.attachBaseContext(base);
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        SystemBars.apply(this);
        prefs = getSharedPreferences("navigation", MODE_PRIVATE);
        ScrollView root = new ScrollView(this);
        root.setId(R.id.navigation_scroll);
        root.setClipToPadding(false);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(
                    android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return insets;
            });
        }
        LinearLayout content = stack(false);
        int side = dp(Math.max(16, (getResources().getConfiguration().screenWidthDp - 680) / 2));
        boolean compact = getResources().getConfiguration().screenHeightDp <= 680;
        content.setPadding(side, dp(compact ? 12 : 24), side, dp(20));
        root.addView(content, MATCH, WRAP);

        LinearLayout header = stack(true);
        ImageView mark = new ImageView(this);
        mark.setBackground(box(R.color.brand, 11));
        mark.setImageResource(R.drawable.mark);
        header.addView(mark, dp(40), dp(40));
        TextView title = label(R.string.app_name, 23, R.color.text);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setPadding(dp(12), 0, 0, 0);
        header.addView(title);
        content.addView(header);
        home = button(R.string.home, R.color.action, true);
        home.setOnClickListener(v -> launch(null));
        LinearLayout.LayoutParams action = new LinearLayout.LayoutParams(MATCH, WRAP);
        action.topMargin = dp(compact ? 14 : 24);
        content.addView(home, action);
        hint = label(R.string.hint, 14, R.color.muted);
        hint.setPadding(0, dp(10), 0, dp(compact ? 6 : 16));
        content.addView(hint);
        LinearLayout bar = stack(true);
        TextView heading = label(R.string.quick, 18, R.color.text);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        bar.addView(heading, new LinearLayout.LayoutParams(0, WRAP, 1));
        Button edit = button(R.string.edit, R.color.background, false);
        edit.setTextColor(getColor(R.color.accent));
        edit.setOnClickListener(v -> customize(null));
        bar.addView(edit);
        content.addView(bar);
        grid = stack(false);
        content.addView(grid);
        renderSections();
        setContentView(root);
        if (state == null) handleShortcut(getIntent());
        else if (state.containsKey("shortcutDraft")) customize(state.getBundle("shortcutDraft"));
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleShortcut(intent);
    }

    private void handleShortcut(Intent intent) {
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        if (Intent.ACTION_VIEW.equals(intent.getAction())) {
            android.net.Uri uri = intent.getData();
            String path = uri == null ? null : uri.getEncodedPath();
            if (uri != null && "https".equals(uri.getScheme()) && "smena.team".equals(uri.getEncodedAuthority())
                && path != null && path.matches("/[A-Za-z0-9_-]+/(file|note|task|project|whiteboard)/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+){0,2}/?")) {
                startActivity(new Intent(this, WorkspaceActivity.class).putExtra("materialPath", path));
            } else noticeInvalid();
            return;
        }
        if (Intent.ACTION_SEND.equals(intent.getAction()) || Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            receiveShare(intent);
            return;
        }
        for (Section section : SECTIONS) {
            if ((PREFIX + section.route).equals(intent.getAction())) {
                launch(section);
                return;
            }
        }
    }

    private void noticeInvalid() {
        android.widget.Toast.makeText(this, R.string.invalid_share, android.widget.Toast.LENGTH_LONG).show();
    }

    private void receiveShare(Intent source) {
        android.content.ClipData clip = source.getClipData();
        java.util.ArrayList<android.net.Uri> files = new java.util.ArrayList<>();
        if (clip != null) {
            if (clip.getItemCount() > 500) { noticeInvalid(); return; }
            for (int i = 0; i < clip.getItemCount(); i++) {
                android.net.Uri uri = clip.getItemAt(i).getUri();
                if (uri == null) continue;
                if (!"content".equals(uri.getScheme()) || checkUriPermission(uri, android.os.Process.myPid(),
                        android.os.Process.myUid(), Intent.FLAG_GRANT_READ_URI_PERMISSION) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    noticeInvalid();
                    return;
                }
                if (!files.contains(uri)) files.add(uri);
            }
        }
        CharSequence text = source.getCharSequenceExtra(Intent.EXTRA_TEXT);
        Intent target = new Intent(this, WorkspaceActivity.class).putExtra("section", "files");
        if (!files.isEmpty()) target.putParcelableArrayListExtra("sharedFiles", files);
        if (text != null && text.length() > 0 && text.length() <= 65536) target.putExtra("sharedText", text.toString());
        else if (files.isEmpty() || (text != null && text.length() > 65536)) { noticeInvalid(); return; }
        startActivity(target);
    }

    private void launch(Section section) {
        Intent workspace = new Intent(this, WorkspaceActivity.class);
        if (section != null) {
            prefs.edit().putString("last", section.route).apply();
            renderSections();
            workspace.putExtra("section", section.route);
        }
        startActivity(workspace);
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) SystemBars.apply(this);
    }

    @Override protected void onResume() {
        super.onResume();
        SystemBars.apply(this);
        if (!appearance.equals(prefs.getString("appearance", ""))) { recreate(); return; }
        String route = prefs.getString("confirmed", "");
        home.setText(R.string.home);
        home.setOnClickListener(v -> launch(null));
        hint.setText(R.string.hint);
        for (Section section : SECTIONS) {
            if (section.route.equals(route)) {
                home.setText(getString(R.string.resume_section, getString(section.label)));
                home.setOnClickListener(v -> launch(section));
                hint.setText(R.string.resume_hint);
                break;
            }
        }
        String resume = prefs.getString("resume", "");
        if (!resume.isEmpty()) {
            String[] parts = resume.split("/");
            int label = switch (parts[2]) {
                case "note" -> R.string.knowledge;
                case "task" -> R.string.mytasks;
                case "project" -> parts.length > 4 && "research".equals(parts[4]) ? R.string.research_journal : R.string.projects;
                case "whiteboard" -> R.string.whiteboards;
                default -> R.string.files;
            };
            home.setText(getString(R.string.resume_section, getString(label)));
            hint.setText(getString(R.string.last_material, parts[1]));
            home.setOnClickListener(v -> startActivity(new Intent(this, WorkspaceActivity.class).putExtra("materialPath", resume)));
        }
        renderSections();
    }

    private java.util.ArrayList<Section> ordered() {
        java.util.ArrayList<Section> items = new java.util.ArrayList<>();
        for (String route : prefs.getString("tileOrder", "").split(",")) {
            for (Section section : SECTIONS)
                if (section.route.equals(route) && !items.contains(section)) items.add(section);
        }
        for (Section section : SECTIONS) if (!items.contains(section)) items.add(section);
        return items;
    }

    private boolean enabled(Section section) {
        return prefs.getBoolean(section.route, java.util.Arrays.asList(SECTIONS).indexOf(section) < 6);
    }

    private void customize(Bundle draft) {
        java.util.ArrayList<Section> items = ordered();
        if (draft != null) items.sort(java.util.Comparator.comparingInt(s -> draft.getInt("order." + s.route, SECTIONS.length)));
        // Measure the actions in the same column as the weighted list. Android's
        // stock button panel can stack after the list has taken all available height.
        ScrollView scroll = new ScrollView(this) {
            @Override protected void onMeasure(int width, int height) {
                android.content.res.Configuration config = getResources().getConfiguration();
                int limit = dp(config.screenHeightDp <= 500 || config.fontScale >= 1.3f ? config.screenHeightDp : config.screenHeightDp / 2);
                super.onMeasure(width, MeasureSpec.makeMeasureSpec(Math.min(limit, MeasureSpec.getSize(height)), MeasureSpec.AT_MOST));
            }
        };
        scroll.setVerticalScrollBarEnabled(true);
        scroll.setScrollbarFadingEnabled(false);
        scroll.setScrollIndicators(View.SCROLL_INDICATOR_TOP | View.SCROLL_INDICATOR_BOTTOM);
        scroll.setPadding(0, 0, dp(5), dp(12));
        LinearLayout content = stack(false);
        Button journal = button(R.string.choose_journal, R.color.surface, false);
        journal.setOnClickListener(v -> startActivity(new Intent(this, WorkspaceActivity.class)
            .putExtra("section", "projects").putExtra("pickJournal", true)));
        content.addView(scroll, new LinearLayout.LayoutParams(MATCH, 0, 1));
        LinearLayout rows = stack(false);
        LinearLayout list = stack(false);
        list.addView(journal, MATCH, WRAP);
        list.addView(rows, MATCH, WRAP);
        scroll.addView(list);
        java.util.Map<Section, android.widget.CheckBox> choices = new java.util.HashMap<>();
        LinearLayout actions = stack(true);
        actions.setPadding(dp(8), dp(6), dp(8), dp(8));
        Button cancel = button(android.R.string.cancel, R.color.surface, false);
        Button save = button(R.string.save, R.color.action, true);
        save.setTextSize(15);
        cancel.setMinHeight(dp(56));
        actions.addView(cancel, new LinearLayout.LayoutParams(0, WRAP, 1));
        actions.addView(new View(this), dp(6), 1);
        actions.addView(save, new LinearLayout.LayoutParams(0, WRAP, 1));
        content.addView(actions, MATCH, WRAP);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(R.string.choose).setView(content).create();
        cancel.setOnClickListener(v -> dialog.cancel());
        save.setOnClickListener(v -> {
            SharedPreferences.Editor editor = prefs.edit();
            java.util.List<String> order = new java.util.ArrayList<>();
            for (Section item : items) {
                order.add(item.route);
                editor.putBoolean(item.route, choices.get(item).isChecked());
            }
            editor.putString("tileOrder", android.text.TextUtils.join(",", order)).apply();
            renderSections();
            dialog.dismiss();
        });
        for (Section section : items) {
            LinearLayout row = stack(true);
            android.widget.CheckBox choice = new android.widget.CheckBox(this);
            choices.put(section, choice);
            choice.setText(section.label);
            choice.setChecked(draft == null ? enabled(section) : draft.getBoolean(section.route, enabled(section)));
            choice.setMinHeight(dp(48));
            choice.setOnCheckedChangeListener((box, checked) -> {
                updateShortcutCount(dialog, save, choices.values());
            });
            row.addView(choice, new LinearLayout.LayoutParams(0, WRAP, 1));
            for (int step : new int[]{-1, 1}) {
                Button move = new Button(this, null, android.R.attr.borderlessButtonStyle);
                move.setText(step < 0 ? "↑" : "↓");
                move.setTextSize(20);
                move.setPadding(0, 0, 0, 0);
                move.setContentDescription(getString(step < 0 ? R.string.move_up : R.string.move_down, getString(section.label)));
                move.setOnClickListener(v -> {
                    int from = items.indexOf(section), to = from + step;
                    if (to < 0 || to >= items.size()) return;
                    java.util.Collections.swap(items, from, to);
                    rows.removeView(row);
                    rows.addView(row, to);
                    updateArrows(rows);
                    row.post(() -> {
                        row.requestRectangleOnScreen(new android.graphics.Rect(0, 0, row.getWidth(), row.getHeight()));
                        choice.announceForAccessibility(getString(section.label) + ", " + (to + 1));
                    });
                });
                row.addView(move, dp(48), dp(48));
            }
            rows.addView(row, MATCH, WRAP);
        }
        updateArrows(rows);
        shortcutsDialog = dialog;
        shortcutSnapshot = () -> {
            Bundle result = new Bundle();
            for (int i = 0; i < items.size(); i++) {
                Section section = items.get(i);
                result.putInt("order." + section.route, i);
                result.putBoolean(section.route, choices.get(section).isChecked());
            }
            result.putInt("scroll", scroll.getScrollY());
            return result;
        };
        dialog.setOnDismissListener(ignored -> {
            if (shortcutsDialog == dialog) {
                shortcutsDialog = null;
                shortcutSnapshot = null;
            }
        });
        dialog.show();
        if (draft != null) scroll.post(() -> scroll.scrollTo(0, draft.getInt("scroll")));
        updateShortcutCount(dialog, save, choices.values());
        android.content.res.Configuration config = getResources().getConfiguration();
        if (config.screenHeightDp <= 500 || config.fontScale >= 1.3f) {
            dialog.getWindow().setLayout(MATCH, MATCH);
        }
    }

    private void updateShortcutCount(AlertDialog dialog, Button save, java.util.Collection<android.widget.CheckBox> choices) {
        int count = 0;
        for (android.widget.CheckBox item : choices) if (item.isChecked()) count++;
        dialog.setTitle(getString(R.string.choose) + " · " + count + "/" + choices.size());
        save.setEnabled(count > 0);
        save.setAlpha(count > 0 ? 1f : .45f);
    }

    private void updateArrows(LinearLayout rows) {
        for (int i = 0; i < rows.getChildCount(); i++) {
            LinearLayout row = (LinearLayout)rows.getChildAt(i);
            row.getChildAt(1).setEnabled(i > 0);
            row.getChildAt(2).setEnabled(i + 1 < rows.getChildCount());
        }
    }

    private void renderSections() {
        grid.removeAllViews();
        String journal = prefs.getString("journal", "");
        if (!journal.isEmpty()) {
            LinearLayout pinned = stack(true);
            Button open = button(R.string.research_journal, R.color.surface, false);
            open.setId(R.id.pinned_journal);
            open.setOnClickListener(v -> startActivity(new Intent(this, WorkspaceActivity.class).putExtra("materialPath", journal)));
            pinned.addView(open, new LinearLayout.LayoutParams(0, WRAP, 1));
            Button remove = button(R.string.unpin, R.color.background, false);
            remove.setOnClickListener(v -> {
                prefs.edit().remove("journal").apply();
                renderSections();
            });
            pinned.addView(remove);
            grid.addView(pinned, MATCH, WRAP);
        }
        int width = getResources().getConfiguration().screenWidthDp;
        float scale = getResources().getConfiguration().fontScale;
        int columns = width / scale >= 600 ? 3 : width / scale >= 310 ? 2 : 1;
        int count = 0;
        LinearLayout row = null;
        for (Section s : ordered()) {
            if (!enabled(s)) continue;
            if (count % columns == 0) {
                row = stack(true);
                row.setWeightSum(columns);
                grid.addView(row, MATCH, WRAP);
            }
            Button tile = button(s.label, R.color.surface, false);
            tile.setCompoundDrawablesRelativeWithIntrinsicBounds(0, s.icon, 0, 0);
            tile.setCompoundDrawablePadding(dp(10));
            tile.setMinHeight(dp(getResources().getConfiguration().screenHeightDp <= 680 ? 88 : 104));
            if (s.route.equals(prefs.getString("last", ""))) {
                tile.setTextColor(getColor(R.color.accent));
                tile.setContentDescription(getString(s.label) + ", " + getString(R.string.recent));
            }
            tile.setOnClickListener(v -> launch(s));
            LinearLayout.LayoutParams cell = new LinearLayout.LayoutParams(0, MATCH, 1);
            cell.setMargins(count % columns == 0 ? 0 : dp(5), dp(5), (count + 1) % columns == 0 ? 0 : dp(5), dp(5));
            row.addView(tile, cell);
            count++;
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private LinearLayout stack(boolean horizontal) {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(horizontal ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER_VERTICAL);
        return layout;
    }

    private GradientDrawable box(int color, int radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(getColor(color));
        shape.setCornerRadius(dp(radius));
        if (color == R.color.surface) shape.setStroke(dp(1), getColor(R.color.line));
        return shape;
    }

    private TextView label(int text, int size, int color) {
        TextView label = new TextView(this);
        label.setText(text);
        label.setTextSize(size);
        label.setTextColor(getColor(color));
        return label;
    }

    private Button button(int text, int color, boolean primary) {
        Button b = new Button(this);
        b.setAllCaps(false);
        b.setText(text);
        b.setTextSize(primary ? 17 : 15);
        b.setTextColor(primary ? Color.WHITE : getColor(R.color.text));
        b.setMinHeight(dp(primary ? 56 : 48));
        b.setPadding(dp(8), dp(12), dp(8), dp(12));
        b.setStateListAnimator(null);
        b.setElevation(0);
        b.setBackground(new RippleDrawable(ColorStateList.valueOf(primary ? 0x40ffffff : 0x30515ee8), box(color, 14), null));
        return b;
    }
}
