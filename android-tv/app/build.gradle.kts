import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.ottrix.tv"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.ottrix.tv"
        minSdk = 24
        targetSdk = 36
        // בבנייה ב-GitHub: מספר הריצה, כך שכל גרסה חדשה מתעדכנת מעל הקודמת
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = System.getenv("VERSION_NAME") ?: "0.1.0"
        buildConfigField("String", "BASE_URL", "\"https://department-screen-hasan.vercel.app\"")
    }

    buildFeatures {
        buildConfig = true
    }

    // גרסת הניסוי נחתמת במפתח שבמאגר (ראו signing/README.md). ל-Google Play — מפתח אחר
    signingConfigs {
        create("pilot") {
            storeFile = file("signing/pilot.p12")
            storePassword = "ottrix-pilot"
            keyAlias = "pilot"
            keyPassword = "ottrix-pilot"
            storeType = "pkcs12"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("pilot")
        }
        debug {
            signingConfig = signingConfigs.getByName("pilot")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}
