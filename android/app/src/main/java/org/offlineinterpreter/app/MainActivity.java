package org.offlineinterpreter.app;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ConversationStoragePlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onResume() {
        super.onResume();
        // The screen is the shared display for both speakers. Keep it awake
        // only while this activity is in the foreground; no wake lock needed.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        notifyWebLifecycle(true);
    }

    private void notifyWebLifecycle(boolean active) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        // Visibility events are not sufficient on every Android WebView.
        getBridge().getWebView().evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('interpreter-native-lifecycle',{detail:{active:" + active + "}}));", null);
    }

    @Override
    public void onPause() {
        notifyWebLifecycle(false);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        super.onPause();
    }
}
