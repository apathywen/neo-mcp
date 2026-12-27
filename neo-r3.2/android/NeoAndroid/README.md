# Routa Android

Android 客户端的首个协议骨架。它复用 Routa 网关的 HTTPS POST、opaque session 和 receipt 状态约定，不接收密码、cookie、文件路径或正文指令。

当前包含 Gateway transport、SessionStore、Receipt projection 和最小 Activity。还没有 Android SDK/Gradle 构建证据，也没有真机安装或跨网验收。

构建前提是 Android Studio、SDK 35 和 Gradle 8.7。完成后运行 `./gradlew :app:assembleDebug`，再单独验收 Android 真机。
