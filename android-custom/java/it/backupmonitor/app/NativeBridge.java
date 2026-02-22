/* ═══════════════════════════════════════════════════════════
   Backup Monitor — NativeBridge
   
   Ponte tra il lato nativo (Java/SharedPreferences) e il 
   WebView (JavaScript). Espone metodi callable da JS per:
   - Leggere gli avvisi catturati dal NotificationListener
   - Verificare se il permesso notifiche è abilitato
   - Cancellare gli avvisi
   ═══════════════════════════════════════════════════════════ */
package it.backupmonitor.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;

public class NativeBridge {

    private static final String PREFS_NAME = "BackupMonitorPrefs";
    private static final String ALERTS_KEY = "native_alerts";
    private static final String LAST_READ_KEY = "last_read_count";

    private final Context context;

    public NativeBridge(Context context) {
        this.context = context;
    }

    /**
     * Restituisce tutti gli avvisi catturati come JSON array string.
     * Chiamato da JS: window.NativeBridge.getAlerts()
     */
    @JavascriptInterface
    public String getAlerts() {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getString(ALERTS_KEY, "[]");
    }

    /**
     * Restituisce il numero di avvisi salvati.
     * Chiamato da JS: window.NativeBridge.getAlertCount()
     */
    @JavascriptInterface
    public int getAlertCount() {
        try {
            String json = getAlerts();
            return new JSONArray(json).length();
        } catch (Exception e) {
            return 0;
        }
    }

    /**
     * Verifica se il servizio di ascolto notifiche è abilitato.
     * Chiamato da JS: window.NativeBridge.isListenerEnabled()
     */
    @JavascriptInterface
    public boolean isListenerEnabled() {
        String flat = Settings.Secure.getString(
            context.getContentResolver(),
            "enabled_notification_listeners"
        );
        if (flat == null) return false;

        ComponentName cn = new ComponentName(context, BackupNotificationService.class);
        return flat.contains(cn.flattenToString());
    }

    /**
     * Apre le impostazioni Android per abilitare il listener.
     * Chiamato da JS: window.NativeBridge.openListenerSettings()
     */
    @JavascriptInterface
    public void openListenerSettings() {
        try {
            android.content.Intent intent = new android.content.Intent(
                Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS
            );
            intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (Exception e) {
            // Fallback per dispositivi che non supportano l'intent diretto
            try {
                android.content.Intent intent = new android.content.Intent(
                    Settings.ACTION_SETTINGS
                );
                intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            } catch (Exception ignore) {}
        }
    }

    /**
     * Elimina un avviso per ID.
     * Chiamato da JS: window.NativeBridge.deleteAlert(id)
     */
    @JavascriptInterface
    public void deleteAlert(String id) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String json = prefs.getString(ALERTS_KEY, "[]");
            JSONArray alerts = new JSONArray(json);
            JSONArray updated = new JSONArray();

            for (int i = 0; i < alerts.length(); i++) {
                if (!alerts.getJSONObject(i).optString("id").equals(id)) {
                    updated.put(alerts.getJSONObject(i));
                }
            }

            prefs.edit().putString(ALERTS_KEY, updated.toString()).apply();
        } catch (Exception ignore) {}
    }

    /**
     * Cancella tutti gli avvisi.
     * Chiamato da JS: window.NativeBridge.clearAlerts()
     */
    @JavascriptInterface
    public void clearAlerts() {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(ALERTS_KEY, "[]").apply();
    }

    /**
     * Salva un avviso dalla WebView (per import manuali).
     * Chiamato da JS: window.NativeBridge.saveAlert(jsonString)
     */
    @JavascriptInterface
    public void saveAlert(String alertJson) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String existing = prefs.getString(ALERTS_KEY, "[]");
            JSONArray alerts = new JSONArray(existing);

            JSONArray updated = new JSONArray();
            updated.put(new org.json.JSONObject(alertJson));
            for (int i = 0; i < Math.min(alerts.length(), 499); i++) {
                updated.put(alerts.get(i));
            }

            prefs.edit().putString(ALERTS_KEY, updated.toString()).apply();
        } catch (Exception ignore) {}
    }
}
