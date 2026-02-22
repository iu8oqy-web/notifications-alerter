# 🛡 Backup Monitor

**App Android per monitorare i backup QNAP e EaseUS Todo Backup.**  
Cattura automaticamente le notifiche email da Gmail. Zero server, zero cloud, tutto locale sul telefono.

---

## Come funziona

```
📧 QNAP/EaseUS inviano email di notifica
        ↓
📱 Gmail riceve l'email → mostra notifica
        ↓
🤖 Backup Monitor intercetta la notifica (in background, automatico)
        ↓
🔍 Analizza l'oggetto: "Backup Job X - Completed Successfully"
        ↓
✅ Classifica: Riuscito / Attenzione / Fallito
        ↓
📊 Mostra tutto nella Dashboard
```

**Non devi fare niente.** L'app gira in background e cattura gli avvisi da sola.

---

## Ottenere l'APK

### Metodo 1: GitHub Actions (consigliato)

1. **Fai un fork** di questo repository (pulsante "Fork" in alto a destra)
2. Nel tuo fork, vai nella tab **Actions**
3. Se richiesto, clicca **"I understand my workflows, go ahead and enable them"**
4. La build parte automaticamente. Attendi 3-5 minuti
5. Clicca sulla build completata (cerchio verde ✅)
6. In basso nella sezione **Artifacts**, scarica **backup-monitor-apk**
7. Dentro lo ZIP trovi `BackupMonitor.apk` — trasferiscilo sul telefono e installalo

> Per ri-buildare: vai in Actions → "Build APK" → "Run workflow"

### Metodo 2: Compila tu in locale

Prerequisiti: Node.js 20+, Java 17+, Android SDK

```bash
git clone https://github.com/TUOUSER/backup-monitor.git
cd backup-monitor
npm install
npm run build
cd android
./gradlew assembleDebug
```

L'APK sarà in `android/app/build/outputs/apk/debug/app-debug.apk`

---

## Setup dopo l'installazione (una volta sola)

1. **Installa l'APK** sul telefono (consenti "fonti sconosciute" se richiesto)
2. **Apri Backup Monitor**
3. Tocca il banner **"🔔 Abilita cattura automatica"**
4. Android ti porta nelle impostazioni → attiva **Backup Monitor**
5. ✅ Fatto! Da ora l'app cattura tutto in silenzio

L'indicatore **AUTO** verde nell'header conferma che la cattura è attiva.

---

## 3 modalità di funzionamento

| Modalità | Come funziona | Tap richiesti |
|----------|--------------|---------------|
| 🤖 **Automatico** | Intercetta notifiche Gmail in background | **Zero** |
| 📤 **Condividi** | Gmail → Condividi → Backup Monitor | **2 tap** |
| 📋 **Incolla** | Copia testo email → incolla nell'app | **3-4 tap** |

Tutte e tre funzionano insieme. L'automatico è la modalità principale.

---

## Sistemi di backup supportati

| Sistema | Riconoscimento | Badge |
|---------|---------------|-------|
| QNAP HBS / Hybrid Backup Sync | ✅ Completo | 🔵 QNAP |
| QNAP Hyper Data Protector | ✅ Completo | 🔵 QNAP |
| EaseUS Todo Backup | ✅ Completo | 🟣 EaseUS |
| Veeam Backup | ✅ Base | — |
| Acronis | ✅ Base | — |
| Qualsiasi altro | ✅ Generico | — |

L'app estrae automaticamente dall'oggetto/testo della notifica:
- **Stato**: riuscito ✓ / attenzione ⚠ / fallito ✕
- **Nome job**: es. "Backup Giornaliero File Server"
- **Server/NAS**: es. "NAS-UFFICIO"
- **Sistema**: QNAP, EaseUS, Veeam, ecc.

---

## Sicurezza e Privacy

- ✅ Tutti i dati restano **solo nel telefono** (SharedPreferences Android)
- ✅ **Nessun server** — l'app non si connette a internet
- ✅ **Nessun cloud** — zero trasmissione dati
- ✅ **Nessun account** — niente registrazione, niente login
- ✅ Solo le notifiche con keyword backup vengono lette, le altre **ignorate al 100%**
- ✅ Il permesso notifiche può essere **revocato** in qualsiasi momento
- ✅ Codice offuscato con **ProGuard R8** (Java) in build release
- ✅ Open source — puoi verificare ogni riga

---

## Struttura del progetto

```
backup-monitor/
├── .github/workflows/
│   └── build-apk.yml              ← GitHub Action: compila APK automaticamente
│
├── www/                            ← App web (frontend)
│   ├── index.html                  ← Shell HTML
│   ├── app.js                      ← Dashboard + parser + NativeBridge client
│   ├── style.css                   ← Tema scuro
│   ├── sw.js                       ← Service Worker (offline)
│   ├── manifest.json               ← PWA manifest
│   └── icon-192.svg                ← Icona app
│
├── android-custom/                 ← Codice nativo Android
│   ├── AndroidManifest.xml         ← Con NotificationListener + Share intent
│   ├── proguard-rules.pro          ← Regole offuscamento
│   ├── java/.../
│   │   ├── MainActivity.java       ← Activity + NativeBridge injection
│   │   ├── BackupNotificationService.java  ← 🤖 Cattura automatica notifiche
│   │   └── NativeBridge.java       ← Ponte Java ↔ JavaScript
│   └── res/                        ← Tema, colori, stringhe, splash
│
├── build.js                        ← Script che prepara il progetto Android
├── capacitor.config.json           ← Config Capacitor
├── package.json                    ← Dipendenze
└── README.md                       ← Questo file
```

### Architettura dei 3 componenti Java

```
BackupNotificationService.java
  │  Gira in background 24/7
  │  Intercetta TUTTE le notifiche Android
  │  Filtra: è Gmail? Ha keyword backup?
  │  Sì → analizza, classifica, salva in SharedPreferences
  │  No → ignora
  │
  ▼
SharedPreferences ("BackupMonitorPrefs")
  │  Storage nativo Android
  │  Array JSON di avvisi
  │  Max 500 avvisi, deduplica 5 min
  │
  ▼
NativeBridge.java
  │  Espone window.NativeBridge al WebView
  │  Metodi: getAlerts(), saveAlert(), deleteAlert(),
  │          clearAlerts(), isListenerEnabled(),
  │          openListenerSettings()
  │
  ▼
MainActivity.java
  │  Inietta NativeBridge nel WebView
  │  Gestisce intent ACTION_SEND (share da Gmail)
  │  Notifica JS su onResume (nuovi avvisi in background)
  │
  ▼
app.js (WebView)
    Polling ogni 3 sec per nuovi avvisi nativi
    Dashboard, filtri, ricerca, dettagli
    Fallback IndexedDB se NativeBridge non disponibile
```

---

## Aggiornare l'app

1. Modifica i file in `www/` o `android-custom/`
2. Fai push su GitHub
3. La Action ricompila l'APK automaticamente
4. Scarica il nuovo APK e reinstalla

---

## FAQ

**D: L'app consuma batteria?**  
R: No, il NotificationListenerService è un servizio Android nativo ottimizzato. Non fa polling attivo — riceve una callback solo quando arriva una notifica.

**D: Legge TUTTE le mie notifiche?**  
R: Il servizio tecnicamente riceve tutte le notifiche, ma le filtra immediatamente. Solo quelle da Gmail (`com.google.android.gm`) contenenti keyword di backup vengono elaborate. Le altre vengono scartate nella prima riga di codice.

**D: Funziona con la posta aziendale (Exchange/Outlook)?**  
R: Attualmente filtra solo le notifiche di Gmail. Se usi Outlook, posso aggiungere il supporto.

**D: I dati vengono sincronizzati da qualche parte?**  
R: No. I dati restano nelle SharedPreferences del telefono. Se disinstalli l'app, i dati vengono cancellati.

**D: Posso revocare il permesso notifiche?**  
R: Sì, in qualsiasi momento: Impostazioni → App → Backup Monitor → Notifiche, oppure Impostazioni → Accesso notifiche → disattiva Backup Monitor.
