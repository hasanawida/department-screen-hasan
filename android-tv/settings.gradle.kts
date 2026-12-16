// אוטריקס TV (Ottrix TV) — האפליקציה לטלוויזיות ולסטרימרים (Android TV / Google TV)
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "OttrixTV"
include(":app")
