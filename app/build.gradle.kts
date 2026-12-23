plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.compose.compiler)
  alias(libs.plugins.kotlin.serialization)
  alias(libs.plugins.ksp)
  alias(libs.plugins.hilt)
  alias(libs.plugins.room)
}

android {
  namespace = "com.akclinics.dialer"
  compileSdk = 37
  defaultConfig {
    applicationId = "com.akclinics.dialer"
    minSdk = 26
    targetSdk = 34
    versionCode = 1
    versionName = "1.0"
    testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
  }

  // Environments (harness §0.3): stg and prod only. URLs come from BuildConfig, never hardcoded in Kotlin.
  // An empty URL means "not provided yet" (gap G-01); the network layer fails fast instead of guessing a host.
  flavorDimensions += "environment"
  productFlavors {
    create("stg") {
      dimension = "environment"
      applicationIdSuffix = ".stg"
      versionNameSuffix = "-stg"
      buildConfigField("String", "BASE_URL", "\"https://staging.akclinics.com/api/v1/\"")
      buildConfigField("String", "WS_URL", "\"\"")
      // Swagger JSON for debug tooling / docs only; never fetched by the app at runtime.
      buildConfigField("String", "SWAGGER_URL", "\"https://staging.akclinics.com/docs?api-docs.json\"")
      buildConfigField("String", "ENVIRONMENT_LABEL", "\"STG\"")
      manifestPlaceholders["appLabel"] = "AK Dialer STG"
    }
    create("prod") {
      dimension = "environment"
      buildConfigField("String", "BASE_URL", "\"\"")
      buildConfigField("String", "WS_URL", "\"\"")
      buildConfigField("String", "SWAGGER_URL", "\"\"")
      buildConfigField("String", "ENVIRONMENT_LABEL", "\"PROD\"")
      manifestPlaceholders["appLabel"] = "AK Clinics Dialer"
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = true
      isShrinkResources = true
      isDebuggable = false
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
  }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
    isCoreLibraryDesugaringEnabled = true
  }
  buildFeatures {
    compose = true
    aidl = false
    buildConfig = true
    shaders = false
  }

  packaging {
    resources {
      excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
  }
}

kotlin {
  jvmToolchain(17)
}

room {
  schemaDirectory("$projectDir/schemas")
}

dependencies {
  val composeBom = platform(libs.androidx.compose.bom)
  implementation(composeBom)
  androidTestImplementation(composeBom)

  coreLibraryDesugaring(libs.desugar.jdk.libs)

  // Core Android dependencies
  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.lifecycle.runtime.ktx)
  implementation(libs.androidx.lifecycle.process)
  implementation(libs.androidx.activity.compose)
  implementation(libs.kotlinx.coroutines.android)

  // Arch Components
  implementation(libs.androidx.lifecycle.runtime.compose)
  implementation(libs.androidx.lifecycle.viewmodel.compose)

  // Compose
  implementation(libs.androidx.compose.ui)
  implementation(libs.androidx.compose.ui.tooling.preview)
  implementation(libs.androidx.compose.material3)
  implementation(libs.kotlinx.collections.immutable)
  // Tooling
  debugImplementation(libs.androidx.compose.ui.tooling)

  // Navigation 3
  implementation(libs.androidx.navigation3.ui)
  implementation(libs.androidx.navigation3.runtime)
  implementation(libs.androidx.lifecycle.viewmodel.navigation3)

  // DI: Hilt (KSP)
  implementation(libs.hilt.android)
  ksp(libs.hilt.compiler)
  implementation(libs.androidx.hilt.lifecycle.viewmodel.compose)
  implementation(libs.androidx.hilt.work)
  ksp(libs.androidx.hilt.compiler)

  // Persistence: Room (KSP), DataStore + Tink
  implementation(libs.androidx.room.runtime)
  implementation(libs.androidx.room.ktx)
  ksp(libs.androidx.room.compiler)
  implementation(libs.androidx.datastore)
  implementation(libs.tink.android)

  // Background work
  implementation(libs.androidx.work.runtime.ktx)

  // Networking: Retrofit 2 + OkHttp 4 + kotlinx.serialization
  implementation(libs.retrofit)
  implementation(libs.retrofit.converter.kotlinx.serialization)
  implementation(libs.okhttp)
  implementation(libs.okhttp.logging.interceptor)
  implementation(libs.kotlinx.serialization.json)

  // Media playback (role-gated recordings, Pass 6.1) and logging
  implementation(libs.androidx.media3.exoplayer)
  implementation(libs.timber)

  // Local tests
  testImplementation(libs.junit)
  testImplementation(libs.kotlinx.coroutines.test)
  testImplementation(libs.turbine)
  testImplementation(libs.okhttp.mockwebserver)

  // Instrumented tests
  androidTestImplementation(libs.androidx.compose.ui.test.junit4)
  debugImplementation(libs.androidx.compose.ui.test.manifest)
  androidTestImplementation(libs.androidx.test.core)
  androidTestImplementation(libs.androidx.test.ext.junit)
  androidTestImplementation(libs.androidx.test.runner)
  androidTestImplementation(libs.androidx.test.espresso.core)
  androidTestImplementation(libs.androidx.room.testing)
  androidTestImplementation(libs.androidx.work.testing)
  androidTestImplementation(libs.kotlinx.coroutines.test)
}
