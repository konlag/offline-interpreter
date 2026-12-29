package org.offlineinterpreter.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "ConversationStorage", permissions = {
    @Permission(alias = "legacyDownloads", strings = {Manifest.permission.WRITE_EXTERNAL_STORAGE})
})
public class ConversationStoragePlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String text = call.getString("text");
        if (name == null || !name.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9]{3}\\.txt") || text == null) {
            call.reject("Invalid transcript");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
            getPermissionState("legacyDownloads") != PermissionState.GRANTED) {
            requestPermissionForAlias("legacyDownloads", call, "legacyPermission");
            return;
        }
        write(call);
    }

    @PermissionCallback
    private void legacyPermission(PluginCall call) {
        if (getPermissionState("legacyDownloads") == PermissionState.GRANTED) write(call);
        else call.reject("Downloads permission denied");
    }

    private void write(PluginCall call) {
        String name = call.getString("name");
        byte[] data = call.getString("text").getBytes(StandardCharsets.UTF_8);
        try {
            String actualName = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? writeMediaStore(name, data) : writeLegacy(name, data);
            JSObject result = new JSObject();
            result.put("name", actualName);
            call.resolve(result);
        } catch (Exception error) {
            // Do not log or return any personal conversation data.
            call.reject("Could not save transcript to Downloads");
        }
    }

    private String writeMediaStore(String name, byte[] data) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("Download unavailable");
        try {
            try (OutputStream stream = resolver.openOutputStream(uri, "w")) {
                if (stream == null) throw new IOException("Download unavailable");
                stream.write(data);
            }
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (resolver.update(uri, ready, null, null) != 1) throw new IOException("Download not published");
        } catch (Exception error) {
            try { resolver.delete(uri, null, null); } catch (Exception ignored) {}
            throw new IOException("Download not written", error);
        }
        // The provider can choose a collision-free filename.
        try (android.database.Cursor cursor = resolver.query(uri,
                new String[] {MediaStore.MediaColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) return cursor.getString(0);
        } catch (Exception ignored) {}
        return name;
    }

    @SuppressWarnings("deprecation")
    private String writeLegacy(String name, byte[] data) throws IOException {
        File directory = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Downloads unavailable");
        String stem = name.substring(0, name.length() - 4);
        File file = new File(directory, name);
        for (int index = 1; !file.createNewFile(); index++) {
            file = new File(directory, stem + "-" + index + ".txt");
        }
        try (FileOutputStream stream = new FileOutputStream(file)) {
            stream.write(data);
            stream.getFD().sync();
        } catch (IOException error) {
            file.delete();
            throw error;
        }
        MediaScannerConnection.scanFile(getContext(), new String[]{file.getAbsolutePath()}, new String[]{"text/plain"}, null);
        return file.getName();
    }
}
