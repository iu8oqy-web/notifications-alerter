/* ═══════════════════════════════════════════════════════════
   Backup Monitor — MainActivity
   
   - Inietta il NativeBridge nel WebView (ponte Java - JS)
   - Gestisce gli intent ACTION_SEND da Gmail
   - Notifica JS quando l'app torna in primo piano
     (per caricare avvisi catturati in background)
   ═══════════════════════════════════════════════════════════ */
package it.backupmonitor.app;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Inietta il NativeBridge nel WebView
        // Rende disponibile window.NativeBridge in JavaScript
        WebView wv = getBridge().getWebView();
        if (wv != null) {
            wv.addJavascriptInterface(new NativeBridge(this), "NativeBridge");
        }

        // Gestisci eventuale intent di condivisione
        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        // Quando l'app torna in primo piano, notifica JS di ricaricare
        // (potrebbero esserci nuovi avvisi catturati in background)
        WebView wv = getBridge().getWebView();
        if (wv != null) {
            wv.post(() -> {
                wv.evaluateJavascript(
                    "(function(){ " +
                    "  if(window.onNativeResume) window.onNativeResume(); " +
                    "})()",
                    null
                );
            });
        }
    }

    /**
     * Gestisce intent ACTION_SEND (condivisione da Gmail/altre app)
     */
    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;

        String action = intent.getAction();
        String type = intent.getType();

        if (Intent.ACTION_SEND.equals(action) && type != null && type.startsWith("text/")) {
            String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
            String sharedSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT);

            if (sharedText != null || sharedSubject != null) {
                StringBuilder combined = new StringBuilder();
                if (sharedSubject != null && !sharedSubject.isEmpty()) {
                    combined.append("Subject: ").append(sharedSubject).append("\n");
                }
                if (sharedText != null) {
                    combined.append(sharedText);
                }

                final String textToShare = combined.toString();

                getBridge().getWebView().post(() -> {
                    String escaped = textToShare
                        .replace("\\", "\\\\")
                        .replace("'", "\\'")
                        .replace("\n", "\\n")
                        .replace("\r", "\\r")
                        .replace("\"", "\\\"");

                    getBridge().getWebView().evaluateJavascript(
                        "(function(){" +
                        "  try {" +
                        "    window.dispatchEvent(new CustomEvent('backupShared', {detail: '" + escaped + "'}));" +
                        "  } catch(e) { console.error('Share inject error', e); }" +
                        "})()",
                        null
                    );
                });
            }
        }
    }
}
