# Keep readable stack traces in release crashes.
-keepattributes SourceFile,LineNumberTable

# OkHttp optional platform integrations not bundled on Android.
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn javax.annotation.**
-dontwarn kotlin.annotations.jvm.**
