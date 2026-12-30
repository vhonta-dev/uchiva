import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.net.URI
import java.util.Properties

val productionOrigin = "https://uchiva.vhonta.dev"
val debugOrigin = providers.gradleProperty("uchivaApplicationSessionOrigin")
    .orElse(productionOrigin).get()
val origin = URI(debugOrigin)
require(origin.scheme == "https" && origin.host != null && origin.rawUserInfo == null &&
    origin.rawPath.isEmpty() && origin.rawQuery == null && origin.rawFragment == null) {
    "uchivaApplicationSessionOrigin must be an HTTPS origin without a trailing slash."
}

val keystoreProperties = Properties().apply {
    val propsFile = rootProject.file("keystore.properties")
    if (propsFile.exists()) {
        propsFile.inputStream().use { load(it) }
    }
}

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "dev.vhonta.uchiva.mobile"
    compileSdk = 36

    defaultConfig {
        buildConfigField("String", "APPLICATION_SESSION_ORIGIN", "\"$productionOrigin\"")
        minSdk = 26
        targetSdk = 36
    }

    sourceSets["main"].java.srcDir("../shared/src/main/kotlin")
    sourceSets["test"].java.srcDir("../shared/src/test/kotlin")

    buildFeatures {
        compose = true
        buildConfig = true
    }

    bundle {
        language {
            enableSplit = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    signingConfigs {
        create("release") {
            keystoreProperties.getProperty("storeFile")?.let { path ->
                storeFile = rootProject.file(path)
            }
            storePassword = keystoreProperties.getProperty("storePassword")
            keyAlias = keystoreProperties.getProperty("keyAlias")
            keyPassword = keystoreProperties.getProperty("keyPassword")
                ?.takeIf { it.isNotEmpty() }
                ?: keystoreProperties.getProperty("storePassword")
        }
    }

    buildTypes {
        debug {
            buildConfigField("String", "APPLICATION_SESSION_ORIGIN", "\"$debugOrigin\"")
        }
        release {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
}

// JVM tests read the switch-hands table shared with the backend and web tests.
tasks.withType<Test>().configureEach {
    systemProperty(
        "uchiva.switchHandsFixture",
        rootProject.file("../../deploy/fixtures/switch-hands.json").absolutePath,
    )
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.material3)
    implementation(libs.google.play.services.wearable)
    implementation(libs.firebase.auth)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services)
    implementation(libs.google.identity)
    implementation(libs.kotlinx.coroutines.play.services)
    implementation(libs.okhttp)

    testImplementation(libs.junit)
    testImplementation(libs.org.json)
}
