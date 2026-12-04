import 'package:flutter/services.dart';

import 'install_failure.dart';

/// 原生安装与包信息桥接。
///
/// 通过 Kotlin 侧 MethodChannel 完成 APK 安装（FileProvider）、未知来源权限检查、
/// 已安装版本读取与链接跳转，避免引入额外插件依赖。
class InstallService {
  InstallService._();

  /// 全局单例。
  static final InstallService instance = InstallService._();

  static const MethodChannel _channel = MethodChannel(
    'com.appstore.client/installer',
  );

  /// 是否已获得「安装未知应用」权限。
  Future<bool> canInstallPackages() async {
    try {
      return await _channel.invokeMethod<bool>('canInstallPackages') ?? false;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }

  /// 打开系统的「安装未知应用」授权页。
  Future<void> openInstallSettings() async {
    try {
      await _channel.invokeMethod<void>('openInstallSettings');
    } on PlatformException {
      // 部分系统不支持该设置页，忽略即可
    } on MissingPluginException {
      // 非 Android 环境忽略
    }
  }

  /// 读取原生支持的安装后端，按优先级排好序。
  ///
  /// 原生返回为空或非 Android 环境时，至少保留系统安装作为回退。
  Future<List<InstallerBackend>> installerCapabilities() async {
    try {
      final list =
          await _channel.invokeListMethod<String>('installerCapabilities') ??
          const <String>[];
      return InstallerBackendSelector.resolve(list);
    } on PlatformException {
      return const [InstallerBackend.standard];
    } on MissingPluginException {
      return const [InstallerBackend.standard];
    }
  }

  /// 按能力表依次尝试安装后端，任一后端成功即返回。
  ///
  /// 失败码属于「换后端可恢复」时继续尝试下一个，否则直接抛出，
  /// 避免用户在缺权限时被无意义地反复调起安装器。
  Future<void> installApkAuto(String path) async {
    final order = await installerCapabilities();
    InstallFailure? last;
    for (final backend in order) {
      try {
        await _installWithBackend(path, backend);
        return;
      } on InstallFailure catch (error) {
        last = error;
        if (!error.retryableOnOtherBackend) rethrow;
      }
    }
    throw last ?? const InstallFailure(InstallFailureCode.unknown);
  }

  /// 调起系统安装程序安装指定 APK。
  ///
  /// 返回 `true` 表示已成功拉起安装界面；失败抛出带固定失败码的
  /// [InstallFailure]，供调用方展示统一文案。
  Future<bool> installApk(String path) async {
    await _installWithBackend(path, InstallerBackend.standard);
    return true;
  }

  /// 用指定后端执行一次安装，并把原生异常转成固定失败码。
  Future<void> _installWithBackend(
    String path,
    InstallerBackend backend,
  ) async {
    try {
      final launched = await _channel.invokeMethod<bool>('installApk', {
        'path': path,
        'backend': backend.name,
      });
      if (launched != true) {
        throw InstallFailure(InstallFailureCode.noHandler, backend: backend);
      }
    } on PlatformException catch (error) {
      throw InstallFailure.fromPlatform(error, backend: backend);
    } on MissingPluginException {
      throw InstallFailure(InstallFailureCode.noHandler, backend: backend);
    }
  }

  /// 查询多个包名的已安装版本号，未安装的包不会出现在结果中。
  Future<Map<String, int>> installedVersionCodes(List<String> packages) async {
    if (packages.isEmpty) return const {};
    try {
      final result = await _channel.invokeMethod<Map<dynamic, dynamic>>(
        'getInstalledVersionCodes',
        {'packages': packages},
      );
      if (result == null) return const {};
      return result.map(
        (key, value) => MapEntry('$key', (value as num).toInt()),
      );
    } on PlatformException {
      return const {};
    } on MissingPluginException {
      return const {};
    }
  }

  /// 读取设备信息用于安装上报：厂商、型号、系统版本与 SDK 版本。
  ///
  /// 非 Android 环境或原生不可用时返回空映射，调用方回退到 dart:io 的系统信息。
  Future<Map<String, String>> deviceInfo() async {
    try {
      final result = await _channel.invokeMethod<Map<dynamic, dynamic>>(
        'deviceInfo',
      );
      if (result == null) return const {};
      return result.map((key, value) => MapEntry('$key', '${value ?? ''}'));
    } on PlatformException {
      return const {};
    } on MissingPluginException {
      return const {};
    }
  }

  /// 读取设备唯一身份：优先硬件 MAC，取不到时回退 ANDROID_ID。
  ///
  /// 返回 `mac`（小写冒号分隔）、`androidId` 与服务端可直接使用的 `deviceId`；
  /// 非 Android 环境或原生不可用时返回空映射。
  Future<Map<String, String>> deviceIdentity() async {
    try {
      final result = await _channel.invokeMethod<Map<dynamic, dynamic>>(
        'deviceIdentity',
      );
      if (result == null) return const {};
      return result.map((key, value) => MapEntry('$key', '${value ?? ''}'));
    } on PlatformException {
      return const {};
    } on MissingPluginException {
      return const {};
    }
  }

  /// 调起已安装应用的主界面。
  ///
  /// 返回 `true` 表示系统找到启动入口并已拉起，`false` 表示无启动入口。
  Future<bool> launchApp(String packageName) async {
    if (packageName.isEmpty) return false;
    try {
      return await _channel.invokeMethod<bool>('launchApp', {
            'packageName': packageName,
          }) ??
          false;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }

  /// 使用系统浏览器打开链接。
  Future<bool> openUrl(String url) async {
    try {
      return await _channel.invokeMethod<bool>('openUrl', {'url': url}) ??
          false;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }
}
