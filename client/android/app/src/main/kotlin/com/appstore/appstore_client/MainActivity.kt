package com.appstore.appstore_client

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import rikka.shizuku.Shizuku
import java.io.File
import java.net.NetworkInterface

/**
 * 主 Activity：通过 MethodChannel 向 Flutter 提供 APK 安装、未知来源权限、
 * 已安装版本查询与链接跳转能力，避免引入额外的第三方插件。
 */
class MainActivity : FlutterActivity() {
    private companion object {
        /** 与 Dart 侧 InstallService 保持一致的通道名。 */
        const val CHANNEL_NAME = "com.appstore.client/installer"

        /** 下载任务通知通道名，与 Dart 侧 DownloadNotificationService 对应。 */
        const val NOTIFICATION_CHANNEL_NAME = "com.appstore.client/notifications"

        /** 通知渠道 ID，低优先级、无提示音，只展示进度。 */
        const val DOWNLOAD_CHANNEL_ID = "appstore_downloads"

        /** 通知权限请求码。 */
        const val NOTIFICATION_PERMISSION_REQUEST = 9101

        /** 下载进度通知 ID，同一时刻只维护一条汇总通知。 */
        const val DOWNLOAD_NOTIFICATION_ID = 9101

        /** Shizuku 权限请求码。 */
        const val SHIZUKU_PERMISSION_REQUEST = 9102
    }

    /** 等待系统通知权限对话框返回的 Flutter 回调。 */
    private var pendingNotificationResult: MethodChannel.Result? = null

    /**
     * 注册原生方法通道。
     * @param flutterEngine Flutter 引擎实例
     */
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL_NAME)
            .setMethodCallHandler { call, result ->
                try {
                    when (call.method) {
                        "canInstallPackages" -> result.success(canInstallPackages())
                        "openInstallSettings" -> {
                            openInstallSettings()
                            result.success(null)
                        }
                        "installerCapabilities" -> result.success(installerCapabilities())
                        "installApk" -> {
                            val path = call.argument<String>("path")
                            val backend = call.argument<String>("backend") ?: "standard"
                            if (path.isNullOrBlank()) {
                                result.error("INVALID_PATH", "安装包路径为空", null)
                            } else {
                                when (backend.lowercase()) {
                                    "shizuku" -> installApkWithShizuku(path, result)
                                    "standard" -> {
                                        try {
                                            installApk(path)
                                            result.success(true)
                                        } catch (error: ActivityNotFoundException) {
                                            result.error("NO_HANDLER", "系统没有可用的安装程序", null)
                                        } catch (error: SecurityException) {
                                            result.error("UNKNOWN_SOURCES_PERMISSION", error.message, null)
                                        } catch (error: IllegalStateException) {
                                            result.error("STORAGE", error.message, null)
                                        } catch (error: Exception) {
                                            result.error("UNKNOWN", error.message, null)
                                        }
                                    }
                                    else -> {
                                        // 当前构建未集成的后端由 Dart 侧按能力表跳过
                                        result.error("UNKNOWN", "当前构建未集成该安装后端", null)
                                    }
                                }
                            }
                        }
                        "getInstalledVersionCodes" -> {
                            val packages = call.argument<List<String>>("packages") ?: emptyList()
                            result.success(installedVersionCodes(packages))
                        }
                        "openUrl" -> {
                            val url = call.argument<String>("url")
                            if (url.isNullOrBlank()) {
                                result.success(false)
                            } else {
                                result.success(openUrl(url))
                            }
                        }
                        "launchApp" -> {
                            val packageName = call.argument<String>("packageName")
                            if (packageName.isNullOrBlank()) {
                                result.success(false)
                            } else {
                                result.success(launchApp(packageName))
                            }
                        }
                        "deviceInfo" -> result.success(deviceInfo())
                        "deviceIdentity" -> result.success(deviceIdentity())
                        "extractInstalledApk" -> {
                            val packageName = call.argument<String>("packageName")
                            val targetPath = call.argument<String>("targetPath")
                            if (packageName.isNullOrBlank() || targetPath.isNullOrBlank()) {
                                result.error("INVALID_ARGUMENT", "包名或目标路径为空", null)
                            } else {
                                extractInstalledApk(packageName, targetPath, result)
                            }
                        }
                        else -> result.notImplemented()
                    }
                } catch (error: Exception) {
                    result.error("INSTALL_FAILED", error.message ?: "操作失败", null)
                }
            }

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, NOTIFICATION_CHANNEL_NAME)
            .setMethodCallHandler { call, result ->
                try {
                    when (call.method) {
                        "showProgress" -> {
                            val id = (call.argument<Number>("id"))?.toInt()
                                ?: DOWNLOAD_NOTIFICATION_ID
                            result.success(
                                showDownloadNotification(
                                    id = id,
                                    title = call.argument<String>("title") ?: "正在下载",
                                    text = call.argument<String>("text").orEmpty(),
                                    progress = (call.argument<Number>("progress"))?.toInt() ?: -1,
                                ),
                            )
                        }
                        "cancel" -> {
                            val id = (call.argument<Number>("id"))?.toInt()
                                ?: DOWNLOAD_NOTIFICATION_ID
                            NotificationManagerCompat.from(this).cancel(id)
                            result.success(null)
                        }
                        "requestNotificationPermission" -> requestNotificationPermission(result)
                        else -> result.notImplemented()
                    }
                } catch (error: Exception) {
                    result.error("NOTIFICATION_FAILED", error.message ?: "通知操作失败", null)
                }
            }
    }

    /**
     * 处理通知权限对话框结果，把是否授予回传给等待中的 Flutter 调用。
     *
     * @param requestCode 请求码
     * @param permissions 申请的权限
     * @param grantResults 授予结果
     */
    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != NOTIFICATION_PERMISSION_REQUEST) return
        val granted = grantResults.isNotEmpty() &&
            grantResults[0] == PackageManager.PERMISSION_GRANTED
        pendingNotificationResult?.success(granted)
        pendingNotificationResult = null
    }

    /**
     * 申请通知权限：Android 13 起需要运行时授权，低版本直接返回当前状态。
     *
     * 同一次请求未结束时重复调用会先把旧回调以 false 结束，避免回调悬挂。
     *
     * @param result Flutter 方法通道结果回调
     */
    private fun requestNotificationPermission(result: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            result.success(canPostNotifications())
            return
        }
        if (canPostNotifications()) {
            result.success(true)
            return
        }
        pendingNotificationResult?.success(false)
        pendingNotificationResult = result
        ActivityCompat.requestPermissions(
            this,
            arrayOf(Manifest.permission.POST_NOTIFICATIONS),
            NOTIFICATION_PERMISSION_REQUEST,
        )
    }

    /**
     * 判断当前是否允许发通知。
     *
     * @return 允许发通知返回 true
     */
    private fun canPostNotifications(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
        }
        return NotificationManagerCompat.from(this).areNotificationsEnabled()
    }

    /**
     * 展示或刷新下载进度通知。
     *
     * 通知为常驻（不可滑动清除），点击回到应用；下载结束后由 Dart 侧主动取消。
     *
     * @param id 通知 ID
     * @param title 标题
     * @param text 副标题，通常是当前应用与百分比
     * @param progress 0–100，负数表示不确定进度
     * @return 是否成功发出通知（缺少权限时返回 false）
     */
    private fun showDownloadNotification(
        id: Int,
        title: String,
        text: String,
        progress: Int,
    ): Boolean {
        ensureDownloadChannel()
        if (!canPostNotifications()) return false

        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = android.app.PendingIntent.getActivity(
            this,
            0,
            intent,
            android.app.PendingIntent.FLAG_UPDATE_CURRENT or
                android.app.PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = NotificationCompat.Builder(this, DOWNLOAD_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(pendingIntent)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
        if (progress in 0..100) {
            builder.setProgress(100, progress, false)
        } else {
            builder.setProgress(0, 0, true)
        }
        NotificationManagerCompat.from(this).notify(id, builder.build())
        return true
    }

    /**
     * 创建下载通知渠道（Android 8 起必须），已存在时直接复用。
     */
    private fun ensureDownloadChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(DOWNLOAD_CHANNEL_ID) != null) return
        val channel = NotificationChannel(
            DOWNLOAD_CHANNEL_ID,
            "下载任务",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "显示应用下载与安装进度"
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }

    /**
     * 上报当前构建支持的安装后端。
     *
     * 系统 Intent 安装始终可用；Shizuku 服务在线时一并上报，
     * 授权失败或安装失败时 Dart 侧按失败码回退系统安装。
     *
     * @return 后端名称列表，小写，与 Dart 侧 InstallerBackend.name 对应
     */
    private fun installerCapabilities(): List<String> {
        val capabilities = mutableListOf<String>()
        if (shizukuAvailable()) capabilities.add("shizuku")
        capabilities.add("standard")
        return capabilities
    }

    /**
     * 判断 Shizuku 服务是否在线。
     *
     * 未安装 Shizuku、服务未启动或版本过低时返回 false。
     *
     * @return 服务可用返回 true
     */
    private fun shizukuAvailable(): Boolean {
        return try {
            Shizuku.pingBinder() && Shizuku.getVersion() >= 11
        } catch (_: Throwable) {
            false
        }
    }

    /**
     * 判断本应用是否已获得 Shizuku 授权。
     *
     * @return 已授权返回 true
     */
    private fun shizukuPermissionGranted(): Boolean {
        return try {
            if (!Shizuku.pingBinder()) return false
            if (Shizuku.isPreV11()) return true
            Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
        } catch (_: Throwable) {
            false
        }
    }

    /**
     * 通过 Shizuku 的 shell 权限安装 APK（免系统安装确认）。
     *
     * 私有目录中的安装包先经 `cat >` 管道复制到 `/data/local/tmp`（shell 可读），
     * 再执行 `pm install -r -d`，结束后删除临时文件。复制与安装都在后台线程执行，
     * 结果切回主线程回调。
     *
     * @param path 本地 APK 绝对路径
     * @param result Flutter 方法通道结果回调
     */
    private fun installApkWithShizuku(path: String, result: MethodChannel.Result) {
        if (!shizukuAvailable()) {
            result.error("SHIZUKU_PERMISSION_DENIED", "Shizuku 未运行", null)
            return
        }
        if (!shizukuPermissionGranted()) {
            try {
                Shizuku.requestPermission(SHIZUKU_PERMISSION_REQUEST)
            } catch (_: Throwable) {
                // 请求失败同样按未授权处理，由 Dart 侧回退系统安装
            }
            result.error("SHIZUKU_PERMISSION_DENIED", "Shizuku 未授权", null)
            return
        }

        Thread {
            var remote: String? = null
            var process: Process? = null
            try {
                val source = File(path)
                if (!source.isFile) throw IllegalStateException("安装包不存在")
                remote = "/data/local/tmp/appstore-install-${System.currentTimeMillis()}.apk"

                val copy = shizukuProcess("sh", "-c", "cat > $remote")
                copy.outputStream.use { output ->
                    source.inputStream().use { input -> input.copyTo(output, 256 * 1024) }
                }
                if (copy.waitFor() != 0) throw IllegalStateException("复制安装包失败")

                process = shizukuProcess("pm", "install", "-r", "-d", remote)
                val output = process.inputStream.bufferedReader().use { it.readText() }
                val code = process.waitFor()
                if (code != 0) {
                    throw IllegalStateException(
                        output.lineSequence().firstOrNull { it.isNotBlank() }
                            ?: "pm install 返回 $code",
                    )
                }
                runOnUiThread { result.success(true) }
            } catch (error: Throwable) {
                val message = error.message?.takeIf { it.isNotBlank() }
                    ?: error.javaClass.simpleName
                runOnUiThread { result.error("UNKNOWN", message, null) }
            } finally {
                try {
                    process?.destroy()
                } catch (_: Exception) {
                    // 进程已退出时忽略
                }
                val temp = remote
                if (temp != null) {
                    try {
                        shizukuProcess("rm", "-f", temp).waitFor()
                    } catch (_: Throwable) {
                        // 临时文件清理失败不阻断结果
                    }
                }
            }
        }.start()
    }

    /**
     * 通过 Shizuku 创建远程 shell 进程。
     *
     * Shizuku 13 只把 `newProcess` 保留为私有入口，这里用反射调用；
     * 反射失败按未知错误抛出，由调用方回退系统安装。
     *
     * @param command 要执行的命令与参数
     * @return 可读写 stdin/stdout 的远程进程
     */
    private fun shizukuProcess(vararg command: String): Process {
        val method = Shizuku::class.java.getDeclaredMethod(
            "newProcess",
            Array<String>::class.java,
            Array<String>::class.java,
            String::class.java,
        )
        method.isAccessible = true
        return method.invoke(null, command, null, null) as Process
    }

    /**
     * 判断当前应用是否被允许安装未知来源应用。
     * Android 8.0 以下默认允许。
     * @return 是否已获得安装权限
     */
    private fun canInstallPackages(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    /**
     * 跳转到本应用的「安装未知应用」授权页。
     */
    private fun openInstallSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val intent = Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:$packageName"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(intent)
    }

    /**
     * 通过 FileProvider 将私有目录中的 APK 交给系统安装程序。
     * @param path APK 绝对路径
     */
    private fun installApk(path: String) {
        val file = File(path)
        if (!file.exists()) throw IllegalStateException("安装包不存在：$path")

        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        startActivity(intent)
    }

    /**
     * 批量查询已安装应用的版本号（Android 9 起使用 longVersionCode）。
     * @param packages 包名列表
     * @return 包名到 versionCode 的映射，未安装的包不会出现在结果中
     */
    private fun installedVersionCodes(packages: List<String>): Map<String, Int> {
        val result = mutableMapOf<String, Int>()
        for (name in packages) {
            try {
                val info = packageManager.getPackageInfo(name, 0)
                val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    info.longVersionCode.toInt()
                } else {
                    @Suppress("DEPRECATION")
                    info.versionCode
                }
                result[name] = code
            } catch (_: PackageManager.NameNotFoundException) {
                // 包未安装时跳过
            }
        }
        return result
    }

    /**
     * 把已安装应用的 base.apk 复制到指定路径，供增量更新做差分源包。
     *
     * 从 /data/app/.../base.apk 读取，系统拷贝安装时保持字节不变，
     * 因此复制结果与服务端记录的源包 SHA-256 一致。拆分安装包（split APK）
     * 无法用单个 base.apk 代表完整安装内容，直接返回失败由调用方回退全量下载。
     *
     * 文件复制在后台线程执行，避免 60MB 级安装包阻塞主线程触发 ANR；
     * 结果统一切回主线程回调。
     *
     * @param packageName 目标应用包名
     * @param targetPath 复制目标文件的绝对路径
     * @param result Flutter 方法通道结果回调
     */
    private fun extractInstalledApk(
        packageName: String,
        targetPath: String,
        result: MethodChannel.Result,
    ) {
        Thread {
            var temp: File? = null
            try {
                val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    packageManager.getPackageInfo(
                        packageName,
                        PackageManager.PackageInfoFlags.of(0),
                    )
                } else {
                    @Suppress("DEPRECATION")
                    packageManager.getPackageInfo(packageName, 0)
                }
                val app = info.applicationInfo
                    ?: throw IllegalStateException("应用信息为空")

                val splits = app.splitSourceDirs?.filter { it.isNotBlank() }.orEmpty()
                if (splits.isNotEmpty()) {
                    throw IllegalStateException("该应用使用拆分安装包，无法提取单包")
                }

                val source = File(app.sourceDir)
                if (!source.isFile) {
                    throw IllegalStateException("已安装安装包不存在：${source.path}")
                }

                val target = File(targetPath)
                target.parentFile?.mkdirs()
                val part = File("$targetPath.part")
                temp = part
                source.inputStream().use { input ->
                    part.outputStream().use { output ->
                        input.copyTo(output, 64 * 1024)
                    }
                }
                if (target.exists() && !target.delete()) {
                    throw IllegalStateException("旧基线文件被占用：${target.path}")
                }
                if (!part.renameTo(target)) {
                    part.copyTo(target, true)
                    part.delete()
                }
                temp = null

                val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    info.longVersionCode
                } else {
                    @Suppress("DEPRECATION")
                    info.versionCode.toLong()
                }
                val payload = mapOf(
                    "path" to target.absolutePath,
                    "size" to target.length(),
                    "versionCode" to versionCode,
                )
                runOnUiThread { result.success(payload) }
            } catch (error: Throwable) {
                try {
                    temp?.delete()
                } catch (_: Exception) {
                    // 临时文件清理失败不影响错误回调
                }
                val message = error.message?.takeIf { it.isNotBlank() }
                    ?: error.javaClass.simpleName
                runOnUiThread { result.error("EXTRACT_FAILED", message, null) }
            }
        }.start()
    }

    /**
     * 读取设备基础信息，供安装上报记录设备型号与系统版本。
     * @return 厂商、市场名称、型号、系统版本与 SDK 版本
     */
    private fun deviceInfo(): Map<String, String> {
        return mapOf(
            "manufacturer" to Build.MANUFACTURER.orEmpty(),
            "marketName" to readMarketingName(),
            "model" to Build.MODEL.orEmpty(),
            "osVersion" to "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})",
        )
    }

    /**
     * 读取厂商设置的市场名称，例如 Xiaomi 14。
     *
     * 各家 ROM 把对外名称放在不同的系统属性里：小米/红米用 ro.product.marketname，
     * 部分机型放在 odm/vendor/system 命名空间，另有厂商用 ro.config.marketing_name。
     * 依次尝试，全部缺失时返回空串，由 Dart 侧回退到 Build.MODEL。
     *
     * @return 市场名称，读取失败时为空字符串
     */
    private fun readMarketingName(): String {
        val keys = listOf(
            "ro.product.marketname",
            "ro.product.odm.marketname",
            "ro.product.vendor.marketname",
            "ro.product.system.marketname",
            "ro.product.model.marketname",
            "ro.config.marketing_name",
        )
        for (key in keys) {
            val value = systemProperty(key)
            if (value.isNotEmpty()) return value
        }
        return ""
    }

    /**
     * 通过反射读取 android.os.SystemProperties，避免依赖隐藏 API 编译。
     *
     * @param key 系统属性名
     * @return 属性值，读取失败时为空字符串
     */
    private fun systemProperty(key: String): String {
        return try {
            val clazz = Class.forName("android.os.SystemProperties")
            val get = clazz.getMethod("get", String::class.java)
            (get.invoke(null, key) as? String)?.trim().orEmpty()
        } catch (_: Throwable) {
            ""
        }
    }

    /**
     * 读取设备唯一身份：优先 ANDROID_ID，取不到时回退硬件 MAC。
     *
     * ANDROID_ID 在 Android 8 起按「签名 + 用户 + 设备」分配，卸载重装不变；
     * 而 Android 10 起 Wi-Fi MAC 默认随机化，第三方应用通常只能拿到占位或随机地址，
     * 拿来当主键反而会让同一台设备出现多个标识。因此这里优先使用 ANDROID_ID 派生
     * `aid:` 键，MAC 仅作为附加属性与兜底，实际读取顺序为
     * NetworkInterface → /sys/class/net → WifiManager。
     *
     * @return mac（小写冒号分隔）、androidId 与派生的 deviceId
     */
    private fun deviceIdentity(): Map<String, String> {
        val mac = readMacAddress()
        val rawAndroidId = Settings.Secure.getString(contentResolver, Settings.Secure.ANDROID_ID).orEmpty()
        val androidId = if (isUsableAndroidId(rawAndroidId)) rawAndroidId else ""
        val deviceId = when {
            androidId.isNotEmpty() -> "aid:$androidId"
            mac.isNotEmpty() -> "mac:" + mac.replace(":", "")
            else -> ""
        }
        return mapOf(
            "mac" to mac,
            "androidId" to androidId,
            "deviceId" to deviceId,
        )
    }

    /**
     * 尽力读取无线或有线网卡的硬件地址。
     * @return 可用的 MAC，读取失败时为空字符串
     */
    private fun readMacAddress(): String {
        val candidates = mutableListOf<String>()

        try {
            val interfaces = NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
            for (networkInterface in interfaces) {
                if (!networkInterface.isUp || networkInterface.isLoopback) continue
                val name = networkInterface.name.lowercase()
                // 只看常见物理网卡，跳过 p2p / dummy / rmnet 等虚拟接口
                if (name != "wlan0" && name != "eth0" && !name.startsWith("wlan")) continue
                val bytes = networkInterface.hardwareAddress ?: continue
                if (bytes.size == 6) candidates.add(formatMac(bytes))
            }
        } catch (_: Exception) {
            // 部分系统读取网卡信息会抛 SecurityException / SocketException，忽略后继续回退
        }

        // 个别 ROM 通过 Java API 拿不到地址，但 sysfs 仍可读
        for (path in listOf("/sys/class/net/wlan0/address", "/sys/class/net/eth0/address")) {
            try {
                val value = File(path).readText().trim()
                if (isUsableMac(value)) candidates.add(value.lowercase().replace("-", ":"))
            } catch (_: Exception) {
                // 文件不存在或无权限时跳过
            }
        }

        if (candidates.none { isUsableMac(it) }) {
            try {
                @Suppress("DEPRECATION")
                val wifiManager = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
                @Suppress("DEPRECATION")
                val wifiMac = wifiManager?.connectionInfo?.macAddress.orEmpty()
                if (isUsableMac(wifiMac)) candidates.add(wifiMac.lowercase().replace("-", ":"))
            } catch (_: Exception) {
                // 未授予定位/附近设备权限时读取 WifiInfo 会失败，忽略
            }
        }

        return candidates.firstOrNull { isUsableMac(it) }?.lowercase()?.replace("-", ":") ?: ""
    }

    /**
     * 将 6 字节硬件地址格式化为 aa:bb:cc:dd:ee:ff。
     * @param bytes 网卡硬件地址
     * @return 小写 MAC 文本
     */
    private fun formatMac(bytes: ByteArray): String {
        return bytes.joinToString(":") { "%02x".format(it.toInt() and 0xff) }
    }

    /**
     * 判断 MAC 是否可用于设备识别，过滤系统占位、随机 MAC 与非法格式。
     *
     * 首字节的本地管理位（0x02）为 1 表示系统随机 MAC（Android 10+ 按 SSID 轮换），
     * 换 Wi-Fi 就会变化，拿来当唯一 ID 反而会把同一台设备统计成多台，因此直接弃用。
     *
     * @param value 原始 MAC
     * @return 可用返回 true
     */
    private fun isUsableMac(value: String): Boolean {
        val normalized = value.trim().lowercase().replace("-", ":")
        if (!Regex("^[0-9a-f]{2}(:[0-9a-f]{2}){5}$").matches(normalized)) return false
        if (normalized == "00:00:00:00:00:00" || normalized == "ff:ff:ff:ff:ff:ff") return false
        val firstByte = normalized.substring(0, 2).toInt(16)
        return firstByte and 0x02 == 0
    }

    /**
     * 判断 ANDROID_ID 是否可用：空值、过短或已知异常值都不可用。
     * @param value 系统 ANDROID_ID
     * @return 可用返回 true
     */
    private fun isUsableAndroidId(value: String): Boolean {
        val trimmed = value.trim()
        return trimmed.length >= 8 && trimmed != "9774d56d682e549c"
    }

    /**
     * 调起已安装应用的主界面。
     * @param packageName 目标包名
     * @return 是否找到启动入口并成功拉起
     */
    private fun launchApp(packageName: String): Boolean {
        val intent = packageManager.getLaunchIntentForPackage(packageName) ?: return false
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(intent)
        return true
    }

    /**
     * 使用系统浏览器打开 http/https 链接。
     * @param url 目标链接
     * @return 是否成功调起
     */
    private fun openUrl(url: String): Boolean {
        val uri = Uri.parse(url)
        if (uri.scheme != "http" && uri.scheme != "https") return false
        val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(intent)
        return true
    }
}
