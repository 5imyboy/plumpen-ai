import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

val tauriProperties = Properties().apply {
    val propFile = file("tauri.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

// Release signing, for Google Play uploads. The upload key sits at the repo root
// (git-ignored); its passwords come from ~/.gradle/gradle.properties so they are
// never in the repo:
//   PLUMPEN_UPLOAD_STORE_PASSWORD=...
//   PLUMPEN_UPLOAD_KEY_PASSWORD=...   (optional; defaults to the store password)
//   PLUMPEN_UPLOAD_KEY_ALIAS=...      (optional; defaults to "upload")
//   PLUMPEN_UPLOAD_STORE_FILE=...     (optional; defaults to <repo>/plumpen-upload.jks)
// If something is missing, release builds stop at the start with a message
// saying what; debug builds don't sign with this and never check.
fun signingProperty(name: String): String? = providers.gradleProperty(name).orNull

// rootProject is gen/android; four levels up is the repo root.
val uploadStoreFile = rootProject.file(
    signingProperty("PLUMPEN_UPLOAD_STORE_FILE") ?: "../../../../plumpen-upload.jks"
)
val releaseSigningProblem: String? = when {
    !uploadStoreFile.exists() ->
        "Upload key not found at $uploadStoreFile. Put it there, or set " +
            "PLUMPEN_UPLOAD_STORE_FILE in ~/.gradle/gradle.properties."
    signingProperty("PLUMPEN_UPLOAD_STORE_PASSWORD") == null ->
        "PLUMPEN_UPLOAD_STORE_PASSWORD is not set. Add it to ~/.gradle/gradle.properties " +
            "(see the comment at the top of app/build.gradle.kts)."
    else -> null
}
// Without this, AGP fails deep inside bundling with a bare NullPointerException.
// Hooks every release task, including the Rust build, so it fails in seconds.
tasks.configureEach {
    if (name.contains("Release")) {
        val problem = releaseSigningProblem // plain String: configuration-cache safe
        doFirst { if (problem != null) throw GradleException("Release signing: $problem") }
    }
}

android {
    signingConfigs {
        create("release") {
            storeFile = uploadStoreFile
            storePassword = signingProperty("PLUMPEN_UPLOAD_STORE_PASSWORD")
            keyAlias = signingProperty("PLUMPEN_UPLOAD_KEY_ALIAS") ?: "upload"
            keyPassword = signingProperty("PLUMPEN_UPLOAD_KEY_PASSWORD")
                ?: signingProperty("PLUMPEN_UPLOAD_STORE_PASSWORD")
        }
    }
    compileSdk = 37
    namespace = "com.plumpen.ai"
    defaultConfig {
        manifestPlaceholders["usesCleartextTraffic"] = "false"
        applicationId = "com.plumpen.ai"
        minSdk = 28
        targetSdk = 37
        versionCode = tauriProperties.getProperty("tauri.android.versionCode", "1").toInt()
        versionName = tauriProperties.getProperty("tauri.android.versionName", "1.0")
    }
    buildTypes {
        getByName("debug") {
            applicationIdSuffix = ".debug"
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            isDebuggable = true
            isJniDebuggable = true
            isMinifyEnabled = false
            packaging {
                jniLibs.keepDebugSymbols.add("*/arm64-v8a/*.so")
                jniLibs.keepDebugSymbols.add("*/armeabi-v7a/*.so")
                jniLibs.keepDebugSymbols.add("*/x86/*.so")
                jniLibs.keepDebugSymbols.add("*/x86_64/*.so")
            }
        }
        getByName("release") {
            signingConfig = signingConfigs.getByName("release")
            optimization {
               enable = true
            }
            proguardFiles(
                *fileTree(".") {
                  include("**/*.pro")
                  exclude("build/**")
                }.files.toTypedArray()
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    buildFeatures {
        buildConfig = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.lifecycle:lifecycle-process:2.10.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.0")
}

apply(from = file("tauri.build.gradle.kts"))
