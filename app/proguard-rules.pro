# AK Clinics Dialer — R8 rules (guardrails §11.2). Hardened further in Pass 6.2 with the r8-analyzer skill.
# Retrofit, OkHttp, kotlinx.serialization, Room, Hilt, WorkManager, Media3 and Tink ship their own consumer rules.

# Keep generic signatures and annotations Retrofit and kotlinx.serialization read via reflection.
-keepattributes Signature, InnerClasses, EnclosingMethod, RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations, AnnotationDefault

# @Serializable REST / WebSocket DTOs and the encrypted session model: keep classes and generated serializers.
-keep,includedescriptorclasses class com.akclinics.dialer.data.remote.dto.** { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.data.remote.ws.** { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.core.security.SecureStoreData { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.core.security.AuthSession { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.core.security.SessionUser { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.core.security.DeviceSettings { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.core.security.RuntimeConfig { *; }

# Navigation 3 keys are serialized into saved state so back stacks survive process death.
-keep,includedescriptorclasses class com.akclinics.dialer.presentation.navigation.AppRoute** { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.presentation.navigation.ShellTabKey** { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.presentation.navigation.ShellTab { *; }

# Retrofit service interfaces.
-keep,allowobfuscation interface com.akclinics.dialer.data.remote.api.** { *; }

# Strip verbose logging from release builds (Timber is only planted in debug).
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
-assumenosideeffects class timber.log.Timber$Forest {
    public void v(...);
    public void d(...);
    public void i(...);
}
