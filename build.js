#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   Build script — Prepara il progetto Android per la compilazione
   Eseguito da: npm run build
   ═══════════════════════════════════════════════════════════ */
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

function run(cmd) {
  console.log(`  ▸ ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

console.log("");
console.log("🛡  BACKUP MONITOR — Build Android");
console.log("═══════════════════════════════════");
console.log("");

// 1. Add Android platform if missing
if (!fs.existsSync("android")) {
  console.log("1/4 — Aggiunta piattaforma Android...");
  run("npx cap add android");
} else {
  console.log("1/4 — Piattaforma Android già presente");
}

// 2. Sync web assets
console.log("2/4 — Sincronizzazione assets web...");
run("npx cap sync android");

// 3. Patch Android project with custom files
console.log("3/4 — Applicazione personalizzazioni...");

const ANDROID_MAIN = "android/app/src/main";
const JAVA_PKG = `${ANDROID_MAIN}/java/it/backupmonitor/app`;

// Copy Java files (MainActivity, BackupNotificationService, NativeBridge)
fs.mkdirSync(JAVA_PKG, { recursive: true });
const javaDir = "android-custom/java/it/backupmonitor/app";
if (fs.existsSync(javaDir)) {
  for (const f of fs.readdirSync(javaDir)) {
    if (f.endsWith(".java")) {
      fs.copyFileSync(path.join(javaDir, f), path.join(JAVA_PKG, f));
      console.log(`   ✅ ${f}`);
    }
  }
}

// Copy AndroidManifest.xml
if (fs.existsSync("android-custom/AndroidManifest.xml")) {
  fs.copyFileSync("android-custom/AndroidManifest.xml", `${ANDROID_MAIN}/AndroidManifest.xml`);
  console.log("   ✅ AndroidManifest.xml (con NotificationListener + Share Intent)");
}

// Copy resources
for (const dir of ["values", "drawable", "xml"]) {
  const src = `android-custom/res/${dir}`;
  const dest = `${ANDROID_MAIN}/res/${dir}`;
  if (fs.existsSync(src)) {
    copyDir(src, dest);
    console.log(`   ✅ res/${dir}/`);
  }
}

// Copy ProGuard rules
if (fs.existsSync("android-custom/proguard-rules.pro")) {
  fs.copyFileSync("android-custom/proguard-rules.pro", "android/app/proguard-rules.pro");
  console.log("   ✅ proguard-rules.pro");
}

// 4. Patch build.gradle for R8/ProGuard
console.log("4/4 — Configurazione build.gradle...");
const gradlePath = "android/app/build.gradle";
if (fs.existsSync(gradlePath)) {
  let gradle = fs.readFileSync(gradlePath, "utf-8");

  // Enable minification in release
  if (!gradle.includes("minifyEnabled true")) {
    gradle = gradle.replace(
      /buildTypes\s*\{[\s\S]*?release\s*\{/,
      `buildTypes {
        release {
            minifyEnabled true
            shrinkResources true
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'`
    );
    fs.writeFileSync(gradlePath, gradle);
    console.log("   ✅ build.gradle configurato con R8/ProGuard");
  } else {
    console.log("   ⏭  build.gradle già configurato");
  }
}

console.log("");
console.log("═══════════════════════════════════");
console.log("✅ PROGETTO PRONTO PER LA BUILD");
console.log("");
console.log("  Per generare l'APK:");
console.log("  cd android && ./gradlew assembleDebug");
console.log("");
