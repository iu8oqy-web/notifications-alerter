# ═══════════════════════════════════════════════════════════
# BACKUP MONITOR — ProGuard Rules
# Offuscamento e protezione del codice Java/Kotlin
# ═══════════════════════════════════════════════════════════

# ── Regole base Capacitor ──
-keep class com.getcapacitor.** { *; }
-keep class it.backupmonitor.app.MainActivity { *; }
-keep class it.backupmonitor.app.NativeBridge { *; }
-keep class it.backupmonitor.app.BackupNotificationService { *; }

# ── Protezione WebView bridge ──
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# ── Offuscamento aggressivo ──
-optimizationpasses 5
-allowaccessmodification
-dontpreverify
-repackageclasses ''

# ── Rimuovi log in produzione ──
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
    public static int w(...);
}

# ── Protezione anti-decompilazione ──
-renamesourcefileattribute SourceFile
-keepattributes SourceFile,LineNumberTable

# ── Rimuovi codice debug ──
-assumenosideeffects class java.io.PrintStream {
    public void println(%);
    public void println(java.lang.String);
}
