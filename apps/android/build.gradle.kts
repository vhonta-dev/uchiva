import com.android.build.api.variant.ApplicationAndroidComponentsExtension
import java.util.Properties

plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
}

val versionNameForRelease = providers.gradleProperty("uchivaVersionName").get()
val releaseSequence = providers.gradleProperty("uchivaReleaseSequence").get().toInt()
require(releaseSequence in 1..1_050_000_000) {
    "uchivaReleaseSequence must be between 1 and 1050000000."
}

val playCredentialsFile = layout.projectDirectory.file("play-upload.properties")
val playCredentials = Properties().apply {
    providers.fileContents(playCredentialsFile).asText.orNull?.reader()?.use { load(it) }
}
fun uploadCredential(variable: String, property: String): String? =
    providers.environmentVariable(variable).orNull ?: playCredentials.getProperty(property)

val uploadStore = uploadCredential("UCHIVA_UPLOAD_STORE_FILE", "storeFile")
val uploadStorePassword = uploadCredential("UCHIVA_UPLOAD_STORE_PASSWORD", "storePassword")
val uploadAlias = uploadCredential("UCHIVA_UPLOAD_KEY_ALIAS", "keyAlias")
val uploadKeyPassword = uploadCredential("UCHIVA_UPLOAD_KEY_PASSWORD", "keyPassword")
val hasUploadCredentials =
    listOf(uploadStore, uploadStorePassword, uploadAlias, uploadKeyPassword).all { !it.isNullOrBlank() }
val unsignedPlay = providers.gradleProperty("uchivaUnsignedPlay").orNull == "true"

subprojects {
    plugins.withId("com.android.application") {
        val copyUchivaLicense = tasks.register<Copy>("copyUchivaLicense") {
            from(rootProject.file("../../LICENSE"))
            into(layout.buildDirectory.dir("generated/uchiva-license"))
        }
        tasks.named("preBuild").configure { dependsOn(copyUchivaLicense) }
        extensions.configure<ApplicationAndroidComponentsExtension> {
            finalizeDsl { android ->
                android.defaultConfig.applicationId = "dev.vhonta.uchiva"
                android.defaultConfig.versionName = versionNameForRelease
                android.defaultConfig.versionCode =
                    2 * releaseSequence - if (project.name == "mobile") 1 else 0
                android.sourceSets.getByName("main").assets.srcDir(copyUchivaLicense.map { it.destinationDir })

                android.buildTypes.create("play") {
                    initWith(android.buildTypes.getByName("release"))
                    matchingFallbacks.add("release")
                    signingConfig = if (unsignedPlay || !hasUploadCredentials) null else android.signingConfigs.create("playUpload") {
                        storeFile = rootProject.file(uploadStore!!)
                        storePassword = uploadStorePassword
                        keyAlias = uploadAlias
                        keyPassword = uploadKeyPassword
                    }
                }
            }
        }

        if (!unsignedPlay) {
            val checkPlaySigning = tasks.register("checkPlaySigning") {
                doLast {
                    check(hasUploadCredentials) {
                        "Play signing requires UCHIVA_UPLOAD_STORE_FILE, UCHIVA_UPLOAD_STORE_PASSWORD, " +
                            "UCHIVA_UPLOAD_KEY_ALIAS and UCHIVA_UPLOAD_KEY_PASSWORD, or apps/android/play-upload.properties. " +
                            "Use -PuchivaUnsignedPlay=true for local bundle validation without credentials."
                    }
                    check(rootProject.file(uploadStore!!).isFile) { "The configured Play upload keystore does not exist." }
                    check(!uploadAlias.equals("androiddebugkey", ignoreCase = true)) {
                        "Use a dedicated Play upload key. The Android debug alias is reserved."
                    }
                }
            }
            tasks.matching { it.name in setOf("signPlayBundle", "packagePlay", "validateSigningPlay") }.configureEach {
                dependsOn(checkPlaySigning)
            }
        }
    }
}
