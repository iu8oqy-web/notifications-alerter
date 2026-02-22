/* ═══════════════════════════════════════════════════════════
   Backup Monitor — BackupNotificationService
   
   Servizio Android che intercetta AUTOMATICAMENTE le notifiche
   di Gmail contenenti avvisi di backup QNAP e EaseUS.
   
   Funzionamento:
   1. Android invia ogni notifica a questo servizio
   2. Il servizio filtra solo quelle da Gmail
   3. Tra quelle di Gmail, filtra solo quelle con keyword backup
   4. Estrae stato (success/warning/failed) dall'oggetto
   5. Salva l'avviso in SharedPreferences (letto dal WebView)
   ═══════════════════════════════════════════════════════════ */
package it.backupmonitor.app;

import android.app.Notification;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

public class BackupNotificationService extends NotificationListenerService {

    private static final String TAG = "BackupMonitor";
    private static final String PREFS_NAME = "BackupMonitorPrefs";
    private static final String ALERTS_KEY = "native_alerts";
    private static final int MAX_ALERTS = 500;

    // ── Pacchetti Gmail ──
    private static final String[] GMAIL_PACKAGES = {
        "com.google.android.gm",           // Gmail standard
        "com.google.android.gm.lite",      // Gmail Go
    };

    // ── Keyword che identificano un'email di backup ──
    // (case-insensitive, cercate nell'oggetto e nel testo)
    private static final Pattern BACKUP_KEYWORDS = Pattern.compile(
        "backup|hbs|hybrid.backup|hyper.data.protector|easeus|todo.backup|eztb|" +
        "qnap|veeam|acronis|snapshot|replica|restore|ripristin",
        Pattern.CASE_INSENSITIVE
    );

    // ── Pattern di stato ──
    private static final Pattern FAIL_PATTERN = Pattern.compile(
        "fail(?:ed|ure)?|error[ei]?|abort(?:ed|ito)?|fallit[oa]|non.riuscit[oa]|" +
        "critical|critico|unable|impossibile|unsuccessful",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern WARN_PATTERN = Pattern.compile(
        "warning|attenzione|partial|parzial|with.warning|with.error|" +
        "skipped|saltati|completed?.with|some.files?",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern SUCCESS_PATTERN = Pattern.compile(
        "success(?:ful(?:ly)?)?|succeed(?:ed)?|completed?.successfully|" +
        "riuscit[oa]|completat[oa](?:.con.successo)?|finished.success|ok$|" +
        "\\bstatus\\s*[:\\-]\\s*0\\b",
        Pattern.CASE_INSENSITIVE
    );

    // ── Pattern per estrarre il nome del job dall'oggetto ──
    private static final Pattern[] JOB_PATTERNS = {
        // [NAS-UFFICIO] HBS 3 - Backup Job "Nome Job" Completed
        Pattern.compile("[\"']([^\"']+)[\"']"),
        // Backup Job: NomeJob - Success
        Pattern.compile("(?:job|task|backup)\\s*[:\\-]\\s*(.+?)\\s*(?:completed|succeeded|failed|$)", Pattern.CASE_INSENSITIVE),
        // EaseUS Todo Backup - Task "Nome" Succeeded
        Pattern.compile("(?:task|job)\\s+[\"']?(.+?)[\"']?\\s+(?:succeeded|failed|completed)", Pattern.CASE_INSENSITIVE),
    };

    // ── Pattern per estrarre il server/NAS dall'oggetto ──
    private static final Pattern[] SERVER_PATTERNS = {
        // [NAS-UFFICIO] HBS ...
        Pattern.compile("^\\[([^\\]]+)\\]"),
        // From: server@host
        Pattern.compile("(?:NAS|server|host)[:\\-\\s]+([\\w\\-\\.]+)", Pattern.CASE_INSENSITIVE),
    };

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            // ── Step 1: È una notifica Gmail? ──
            String pkg = sbn.getPackageName();
            boolean isGmail = false;
            for (String gp : GMAIL_PACKAGES) {
                if (gp.equals(pkg)) { isGmail = true; break; }
            }
            if (!isGmail) return;

            // ── Step 2: Estrai titolo e testo ──
            Notification notification = sbn.getNotification();
            if (notification == null) return;

            Bundle extras = notification.extras;
            if (extras == null) return;

            String title = extras.getString(Notification.EXTRA_TITLE, "");
            String text = extras.getString(Notification.EXTRA_TEXT, "");
            String bigText = extras.getString(Notification.EXTRA_BIG_TEXT, "");
            String subText = extras.getString(Notification.EXTRA_SUB_TEXT, "");

            // Combina tutto per la ricerca
            String combined = title + "\n" + text + "\n" + bigText + "\n" + subText;

            // ── Step 3: Contiene keyword di backup? ──
            if (!BACKUP_KEYWORDS.matcher(combined).find()) return;

            Log.d(TAG, "📧 Notifica backup rilevata: " + title);

            // ── Step 4: Determina lo stato ──
            String status = "warning"; // default
            if (FAIL_PATTERN.matcher(combined).find()) {
                status = "failed";
            } else if (WARN_PATTERN.matcher(combined).find()) {
                status = "warning";
            } else if (SUCCESS_PATTERN.matcher(combined).find()) {
                status = "success";
            }

            // ── Step 5: Estrai il nome del job ──
            String jobName = title; // default: usa tutto il titolo
            for (Pattern p : JOB_PATTERNS) {
                java.util.regex.Matcher m = p.matcher(combined);
                if (m.find() && m.group(1) != null) {
                    jobName = m.group(1).trim();
                    break;
                }
            }
            // Limita lunghezza
            if (jobName.length() > 150) jobName = jobName.substring(0, 150);

            // ── Step 6: Estrai il server/NAS ──
            String server = "";
            for (Pattern p : SERVER_PATTERNS) {
                java.util.regex.Matcher m = p.matcher(combined);
                if (m.find() && m.group(1) != null) {
                    server = m.group(1).trim();
                    break;
                }
            }
            if (server.isEmpty()) server = "Gmail";

            // ── Step 7: Determina il sistema di origine ──
            String source = "Generico";
            if (Pattern.compile("qnap|hbs|hybrid.backup|hyper.data", Pattern.CASE_INSENSITIVE).matcher(combined).find()) {
                source = "QNAP";
            } else if (Pattern.compile("easeus|todo.backup|eztb", Pattern.CASE_INSENSITIVE).matcher(combined).find()) {
                source = "EaseUS";
            } else if (Pattern.compile("veeam", Pattern.CASE_INSENSITIVE).matcher(combined).find()) {
                source = "Veeam";
            } else if (Pattern.compile("acronis", Pattern.CASE_INSENSITIVE).matcher(combined).find()) {
                source = "Acronis";
            }

            // ── Step 8: Componi i dettagli ──
            String details = "";
            if (!title.isEmpty()) details += "Oggetto: " + title;
            if (!text.isEmpty() && !text.equals(title)) details += "\n" + text;
            if (!bigText.isEmpty() && !bigText.equals(text)) details += "\n" + bigText;

            // ── Step 9: Salva l'avviso ──
            String id = System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 6);
            String timestamp = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).format(new Date());

            JSONObject alert = new JSONObject();
            alert.put("id", id);
            alert.put("status", status);
            alert.put("jobName", jobName);
            alert.put("server", server);
            alert.put("source", source);
            alert.put("timestamp", timestamp);
            alert.put("details", details.trim());
            alert.put("raw", combined.substring(0, Math.min(combined.length(), 2000)));
            alert.put("auto", true); // flag: catturato automaticamente

            saveAlert(alert);

            Log.d(TAG, "✅ Avviso salvato: " + status + " — " + jobName + " (" + source + ")");

        } catch (Exception e) {
            Log.e(TAG, "Errore processamento notifica: " + e.getMessage(), e);
        }
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification sbn) {
        // Non ci serve fare nulla quando una notifica viene rimossa
    }

    /**
     * Salva un avviso in SharedPreferences come JSON array.
     * Il WebView legge da qui tramite il bridge JavaScript.
     */
    private synchronized void saveAlert(JSONObject alert) {
        try {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            String existing = prefs.getString(ALERTS_KEY, "[]");

            JSONArray alerts = new JSONArray(existing);

            // Deduplica: controlla se c'è già un avviso con lo stesso jobName
            // negli ultimi 5 minuti (evita duplicati da notifiche raggruppate Gmail)
            long now = System.currentTimeMillis();
            String newJob = alert.optString("jobName", "");
            for (int i = 0; i < alerts.length(); i++) {
                JSONObject ex = alerts.getJSONObject(i);
                String exJob = ex.optString("jobName", "");
                String exTs = ex.optString("timestamp", "");
                if (newJob.equals(exJob)) {
                    try {
                        long exTime = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
                            .parse(exTs).getTime();
                        if (now - exTime < 5 * 60 * 1000) { // 5 minuti
                            Log.d(TAG, "⏭ Duplicato ignorato: " + newJob);
                            return;
                        }
                    } catch (Exception ignore) {}
                }
            }

            // Inserisci in cima
            JSONArray updated = new JSONArray();
            updated.put(alert);
            for (int i = 0; i < Math.min(alerts.length(), MAX_ALERTS - 1); i++) {
                updated.put(alerts.get(i));
            }

            prefs.edit().putString(ALERTS_KEY, updated.toString()).apply();

        } catch (Exception e) {
            Log.e(TAG, "Errore salvataggio avviso: " + e.getMessage(), e);
        }
    }
}
