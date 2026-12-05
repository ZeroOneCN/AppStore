import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/app_config.dart';
import '../data/app_repository.dart';
import 'device_name_service.dart';
import 'install_service.dart';

/// 安装统计上报：记录待上报任务，在下次启动确认安装成功后上报。
///
/// 拉起系统安装器时无法得知用户是否真正完成安装，因此先写入本地待上报队列；
/// 下次启动时对比已安装版本，确认版本号达到目标后再调用服务端接口。
class AnalyticsService {
  AnalyticsService._();

  /// 全局单例。
  static final AnalyticsService instance = AnalyticsService._();

  /// 待上报队列的本地存储键。
  static const String _pendingKey = 'pending_install_reports';

  /// 设备标识的本地存储键，服务端用它做安装去重与独立设备统计。
  static const String _deviceIdKey = 'analytics.device_id';

  /// 最近一次成功读取的硬件 MAC，便于排查与后续灰度。
  static const String _deviceMacKey = 'analytics.device_mac';

  /// 版本扫描上报时间的本地存储键，按天节流。
  static const String _scanReportedKey = 'analytics.version_reported_at';

  /// 两次版本扫描上报的最小间隔。
  static const Duration _scanInterval = Duration(hours: 20);

  /// 设备信息缓存，避免每次上报都跨平台通道查询。
  Map<String, String>? _deviceInfoCache;

  /// 设备身份缓存（MAC / ANDROID_ID / 派生 ID）。
  Map<String, String>? _identityCache;

  /// 设备标识缓存。
  String? _deviceIdCache;

  /// 读取设备身份：硬件 MAC 优先，其次 ANDROID_ID，均不可用时为空。
  Future<Map<String, String>> deviceIdentity() async {
    final cached = _identityCache;
    if (cached != null) return cached;

    final native = await InstallService.instance.deviceIdentity();
    final identity = <String, String>{
      'mac': (native['mac'] ?? '').trim().toLowerCase(),
      'androidId': (native['androidId'] ?? '').trim(),
      'deviceId': (native['deviceId'] ?? '').trim(),
    };
    _identityCache = identity;
    return identity;
  }

  /// 读取或生成持久化设备标识。
  ///
  /// 原生优先返回 ANDROID_ID 派生键 `aid:<ANDROID_ID>`：它按「签名 + 用户 + 设备」
  /// 分配，卸载重装也不变，是当前唯一可靠的长期设备键；取不到时退回硬件 MAC 派生值，
  /// 两者都不可用时才使用本地随机串。
  ///
  /// 已经落到 `aid:` 时不再改写，避免某次读不到 ANDROID_ID 就退回 MAC 或随机串，
  /// 导致同一台设备在服务端统计里分裂成多条。
  Future<String> deviceId() async {
    final cached = _deviceIdCache;
    if (cached != null) return cached;

    final prefs = await SharedPreferences.getInstance();
    final identity = await deviceIdentity();
    final nativeId = identity['deviceId'] ?? '';
    final mac = identity['mac'] ?? '';

    var stored = prefs.getString(_deviceIdKey) ?? '';
    final storedStable =
        stored.startsWith('aid:') || stored.startsWith('mac:');
    final nativeIsAid = nativeId.startsWith('aid:');

    if (nativeIsAid) {
      // ANDROID_ID 是最稳定的键，出现后统一升级到它
      stored = nativeId;
      await prefs.setString(_deviceIdKey, stored);
    } else if (storedStable) {
      // 已有稳定键时保持不动，防止 MAC 可读性变化引起 ID 来回切换
    } else if (nativeId.isNotEmpty) {
      // 旧随机串升级到原生键（通常是 MAC 派生值），下一次拿到 ANDROID_ID 再升级
      stored = nativeId;
      await prefs.setString(_deviceIdKey, stored);
    } else if (stored.isEmpty) {
      stored = _randomDeviceId();
      await prefs.setString(_deviceIdKey, stored);
    }
    if (mac.isNotEmpty) {
      await prefs.setString(_deviceMacKey, mac);
    }

    _deviceIdCache = stored;
    return stored;
  }

  /// 读取硬件 MAC，取不到时返回空字符串。
  Future<String> deviceMac() async {
    final identity = await deviceIdentity();
    return identity['mac'] ?? '';
  }

  /// 生成 32 位十六进制随机设备标识，仅在原生身份完全不可用时兜底。
  String _randomDeviceId() {
    final random = Random.secure();
    return List<int>.generate(16, (_) => random.nextInt(256))
        .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
        .join();
  }

  /// 读取设备型号与系统版本，原生不可用时回退到 dart:io 系统信息。
  Future<Map<String, String>> deviceInfo() async {
    final cached = _deviceInfoCache;
    if (cached != null) return cached;

    final native = await InstallService.instance.deviceInfo();
    // 上报市场名而不是内部代号，Web 统计不再出现 23127PN0CC 这类硬件型号
    final deviceModel = await DeviceNameService.instance.resolve(
      marketName: native['marketName'] ?? '',
      model: native['model'] ?? '',
      manufacturer: native['manufacturer'] ?? '',
    );
    final osVersion = (native['osVersion'] ?? '').trim();

    final info = <String, String>{
      'deviceModel': deviceModel.isEmpty ? '未知设备' : deviceModel,
      'osVersion': osVersion.isEmpty
          ? Platform.operatingSystemVersion
          : osVersion,
    };
    _deviceInfoCache = info;
    return info;
  }

  /// 记录一次待确认的安装，同包名只保留最新一条。
  Future<void> recordPendingInstall({
    required String packageName,
    required int versionCode,
    required bool isUpdate,
  }) async {
    if (packageName.isEmpty || versionCode <= 0) return;
    final prefs = await SharedPreferences.getInstance();
    final list = prefs.getStringList(_pendingKey) ?? <String>[];

    list.removeWhere((raw) {
      try {
        final item = jsonDecode(raw) as Map<String, dynamic>;
        return item['packageName'] == packageName;
      } catch (_) {
        return true;
      }
    });

    list.add(
      jsonEncode({
        'packageName': packageName,
        'versionCode': versionCode,
        'isUpdate': isUpdate,
      }),
    );
    await prefs.setStringList(_pendingKey, list);
  }

  /// 启动时检查待上报队列，确认已安装后上报并从队列移除。
  Future<void> flushPendingInstalls() async {
    final prefs = await SharedPreferences.getInstance();
    final list = prefs.getStringList(_pendingKey) ?? <String>[];
    if (list.isEmpty) return;

    final pending = <Map<String, dynamic>>[];
    for (final raw in list) {
      try {
        pending.add(jsonDecode(raw) as Map<String, dynamic>);
      } catch (_) {
        // 损坏的记录直接丢弃
      }
    }
    if (pending.isEmpty) {
      await prefs.remove(_pendingKey);
      return;
    }

    final packages = pending
        .map((item) => item['packageName'] as String)
        .where((item) => item.isNotEmpty)
        .toSet()
        .toList();
    final installed = await InstallService.instance.installedVersionCodes(packages);

    final remaining = <String>[];
    for (final item in pending) {
      final packageName = item['packageName'] as String? ?? '';
      final versionCode = (item['versionCode'] as num?)?.toInt() ?? 0;
      final installedCode = installed[packageName];

      // 尚未安装或版本低于目标，保留到下次启动继续确认
      if (installedCode == null || installedCode < versionCode) {
        remaining.add(jsonEncode(item));
        continue;
      }

      final reported = await _postInstall(
        packageName: packageName,
        versionCode: versionCode,
        isUpdate: item['isUpdate'] == true,
      );
      if (!reported) remaining.add(jsonEncode(item));
    }

    await prefs.setStringList(_pendingKey, remaining);
  }

  /// 扫描仓库内应用的当前安装版本并上报。
  ///
  /// 服务端据此统计每个历史版本还有多少设备在用，用于判断哪些旧版本可以淘汰。
  /// 启动时调用，成功一次后 20 小时内不再重复上报；失败留到下次启动重试。
  Future<void> reportInstalledVersions() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final last = prefs.getInt(_scanReportedKey) ?? 0;
      final now = DateTime.now().millisecondsSinceEpoch;
      if (now - last < _scanInterval.inMilliseconds) return;

      final apps = await AppRepository.instance.listApps();
      final packageNames = apps
          .map((item) => item.packageName)
          .whereType<String>()
          .where((item) => item.isNotEmpty)
          .toSet()
          .toList();
      if (packageNames.isEmpty) return;

      final installed = await InstallService.instance.installedVersionCodes(
        packageNames,
      );
      final entries = installed.entries
          .where((item) => item.key.isNotEmpty && item.value > 0)
          .map((item) => {
                'packageName': item.key,
                'versionCode': item.value,
              })
          .toList();
      if (entries.isEmpty) return;

      final device = await deviceInfo();
      final reportedAt = DateTime.now().millisecondsSinceEpoch;
      final dio = Dio(
        BaseOptions(
          connectTimeout: const Duration(seconds: 8),
          receiveTimeout: const Duration(seconds: 8),
        ),
      );
      final response = await dio.postUri(
        AppConfig.instance.resolve('/api/analytics/devices'),
        data: {
          'deviceId': await deviceId(),
          'deviceMac': await deviceMac(),
          'apps': entries,
          'deviceModel': device['deviceModel'],
          'osVersion': device['osVersion'],
          'channel': 'appstore-client',
          'client': 'appstore-client',
        },
      );
      if (response.statusCode == 200) {
        await prefs.setInt(_scanReportedKey, reportedAt);
      }
    } catch (_) {
      // 上报失败不打扰用户，下次启动自动重试
    }
  }

  /// 调用服务端安装上报接口，携带设备型号与系统版本，失败时返回 false 以便下次重试。
  Future<bool> _postInstall({
    required String packageName,
    required int versionCode,
    required bool isUpdate,
  }) async {
    try {
      final device = await deviceInfo();
      final dio = Dio(
        BaseOptions(
          connectTimeout: const Duration(seconds: 8),
          receiveTimeout: const Duration(seconds: 8),
        ),
      );
      final response = await dio.postUri(
        AppConfig.instance.resolve('/api/analytics/install'),
        data: {
          'packageName': packageName,
          'versionCode': versionCode,
          'installType': isUpdate ? 'update' : 'install',
          'deviceModel': device['deviceModel'],
          'osVersion': device['osVersion'],
          'channel': 'appstore-client',
          'deviceId': await deviceId(),
          'deviceMac': await deviceMac(),
        },
      );
      return response.statusCode == 200;
    } catch (_) {
      return false;
    }
  }
}
