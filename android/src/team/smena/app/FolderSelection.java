package team.smena.app;

import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import java.util.ArrayList;
import java.util.HashSet;
import org.json.JSONArray;

final class FolderSelection {
    final ArrayList<Uri> files = new ArrayList<>();
    final JSONArray paths = new JSONArray();
    private final HashSet<String> seen = new HashSet<>();
    private final ContentResolver resolver;
    private final Uri tree;

    FolderSelection(ContentResolver resolver, Uri tree) {
        this.resolver = resolver;
        this.tree = tree;
    }

    boolean read() {
        try {
            String id = DocumentsContract.getTreeDocumentId(tree);
            Uri root = DocumentsContract.buildDocumentUriUsingTree(tree, id);
            try (Cursor c = resolver.query(root, new String[]{Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
                if (c == null || !c.moveToFirst()) return false;
                collect(id, segment(c.getString(0)), 1);
            }
            return !files.isEmpty();
        } catch (RuntimeException error) { return false; }
    }

    private String segment(String name) {
        if (name == null || name.trim().isEmpty() || name.contains("/") || name.contains("\\")
            || ".".equals(name) || "..".equals(name)) throw new IllegalArgumentException();
        return name;
    }

    private void collect(String id, String path, int depth) {
        if (depth > 32 || !seen.add(id) || seen.size() > 1000) throw new IllegalArgumentException();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, id);
        String[] columns = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE};
        try (Cursor c = resolver.query(children, columns, null, null, null)) {
            if (c == null || c.getExtras().getBoolean(DocumentsContract.EXTRA_LOADING)) throw new IllegalStateException();
            while (c.moveToNext()) {
                String child = c.getString(0);
                String relative = path + "/" + segment(c.getString(1));
                if (Document.MIME_TYPE_DIR.equals(c.getString(2))) collect(child, relative, depth + 1);
                else {
                    if (files.size() >= 500) throw new IllegalArgumentException();
                    files.add(DocumentsContract.buildDocumentUriUsingTree(tree, child));
                    paths.put(relative);
                }
            }
        }
    }
}
