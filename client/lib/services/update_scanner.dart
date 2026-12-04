import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../data/app_repository.dart';
import '../data/models.dart';
import '../data/update_repository.dart';
import 'analytics_service.dart';
import 'install_service.dart';
import 'local_install_registry.dart';
import 'release_channel.dart';
import 'update_preferences.dart';

/// 一次更新扫描的结果。
class UpdateScanResult {
  /// 创建扫描结果。
  const UpdateScanResult({
    required this.items,
    required this.selfVersionName,
    required this.selfVersionCode,
  });

  /// 可更新项，强制更新优先、其余按名称排序。
  final List<UpdateItem> items;

  /// 商店自身版本名。
  final String selfVersionName;

  /// 商店自身版本号。
  final int selfVersionCode;
}

/// 统一的更新扫描器：检测商店自身与仓库内全部已安装应用的最新版本。
///
/// 优先调用一站式同步接口，一次请求同时完成更新检查与设备版本快照上报；
/// 同步不可用时回退到逐包检查更新，保证弱网或旧服务端下仍能提示更新。
class UpdateScanner {
  UpdateScanner._();

  /// 全局单例。
  static final UpdateScanner instance = UpdateScanner._();

  /// 可更新数量的全局通知，供底部导航显示角标。
  static final ValueNotifier<int> updateCount = ValueNotifier<int>(0);

  /// 短时缓存时长，避免频繁切换页面或回到前台时重复扫描。
  static const Duration _cacheTtl = Duration(seconds: 20);

  Future<UpdateScanResult>? _inflight;
  UpdateScanResult? _last;
  DateTime? _lastAt;

  /// 扫描可更新的应用。
  ///
  /// [force] 为 true 时忽略短时缓存，用于用户主动刷新或安装完成后的重新检测。
  Future<UpdateScanResult> scan({bool force = false}) async {
    final cached = _last;
    final cachedAt = _lastAt;
    if (!force &&
        cached != null &&
        cachedAt != null &&
        DateTime.now().difference(cachedAt) < _cacheTtl) {
      return cached;
    }

    final running = _inflight;
    if (running != null) return running;

    final future = _run();
    _inflight = future;
    try {
      final result = await future;
      _last = result;
      _lastAt = DateTime.now();
      updateCount.value = result.items.length;
      return result;
    } finally {
      _inflight = null;
    }
  }

  /// 执行实际扫描：自身版本 + 仓库内已安装的安装包应用。
  Future<UpdateScanResult> _run() async {
    final info = await PackageInfo.fromPlatform();
    final ownCode = int.tryParse(info.buildNumber.split('.').first) ?? 0;
    final items = <UpdateItem>[];

    // 发布通道与设备标识：通道决定取 stable/beta，设备标识用于灰度分桶
    await ReleaseChannelService.instance.ensureLoaded();
    final channel = ReleaseChannelService.instance.channel;
    final deviceId = await AnalyticsService.instance.deviceId();

    // 仓库内全部安装包应用：只要本机已安装且版本更低就提示更新
    final apps = await AppRepository.instance.listApps();

    // 商店自身在仓库里的公开资料，用于更新页展示真实图标而非名称首字占位
    AppSummary? selfApp;
    for (final app in apps) {
      if (app.packageName == info.packageName) {
        selfApp = app;
        break;
      }
    }

    final candidates = apps
        .where(
          (app) =>
              app.isReleaseSection &&
              app.packageName != null &&
              app.packageName!.isNotEmpty &&
              app.packageName != info.packageName,
        )
        .toList(growable: false);
    final publicPackages = candidates.map((app) => app.packageName!).toSet();

    // 本地安装记录：覆盖私有应用等不在公开列表中的安装
    final localRecords = await LocalInstallRegistry.instance.load();
    final extras = localRecords
        .where(
          (item) =>
              !publicPackages.contains(item.packageName) &&
              item.packageName != info.packageName,
        )
        .toList(growable: false);

    final installed = await InstallService.instance.installedVersionCodes([
      ...publicPackages,
      ...extras.map((item) => item.packageName),
    ]);

    final synced = await _syncAll(info, ownCode, installed, channel, deviceId);

    if (synced != null) {
      // 一站式同步：更新结果与设备版本快照一次拿到
      final self = synced.self;
      if (ownCode > 0 && self != null && self.check.hasUpdate) {
        items.add(
          UpdateItem(
            appName: '应用仓库',
            packageName: info.packageName,
            installedVersionCode: ownCode,
            check: self.check,
            isSelf: true,
            slug: selfApp?.slug,
            iconUrl: selfApp?.iconUrl,
          ),
        );
      }

      final appIndex = <String, AppSummary>{
        for (final app in apps)
          if (app.packageName != null && app.packageName!.isNotEmpty)
            app.packageName!: app,
      };
      for (final entry in synced.updates) {
        final app = appIndex[entry.packageName];
        items.add(
          UpdateItem(
            appName: entry.appName.isEmpty ? entry.packageName : entry.appName,
            packageName: entry.packageName,
            installedVersionCode: entry.installedVersionCode,
            check: entry.check,
            slug: entry.slug ?? app?.slug,
            iconUrl: entry.iconUrl ?? app?.iconUrl,
          ),
        );
      }

      // 服务端未登记的包名视为已下架，直接清理本地记录
      if (synced.unknown.isNotEmpty) {
        await LocalInstallRegistry.instance.removeAll(synced.unknown);
      }
    } else {
      // 同步不可用时回退逐包检查，并单独上报一次设备版本快照
      if (ownCode > 0) {
        final ownCheck = await UpdateRepository.instance.check(
          info.packageName,
          ownCode,
          channel: channel,
          deviceId: deviceId,
        );
        if (ownCheck.hasUpdate) {
          items.add(
            UpdateItem(
              appName: '应用仓库',
              packageName: info.packageName,
              installedVersionCode: ownCode,
              check: ownCheck,
              isSelf: true,
              slug: selfApp?.slug,
              iconUrl: selfApp?.iconUrl,
            ),
          );
        }
      }

      for (final app in candidates) {
        final installedCode = installed[app.packageName!];
        if (installedCode == null) continue;

        final current = app.currentVersion;
        if (current != null && current.versionCode <= installedCode) continue;

        final check = await UpdateRepository.instance.check(
          app.packageName!,
          installedCode,
          channel: channel,
          deviceId: deviceId,
        );
        if (check.hasUpdate) {
          items.add(
            UpdateItem(
              appName: app.name,
              packageName: app.packageName!,
              installedVersionCode: installedCode,
              check: check,
              slug: app.slug,
              iconUrl: app.iconUrl,
            ),
          );
        }
        // 控制请求频率，避免一次性冲击服务端
        await Future<void>.delayed(const Duration(milliseconds: 320));
      }

      for (final record in extras) {
        final installedCode = installed[record.packageName];
        if (installedCode == null) continue;

        final check = await UpdateRepository.instance.check(
          record.packageName,
          installedCode,
          channel: channel,
          deviceId: deviceId,
        );
        if (check.hasUpdate) {
          items.add(
            UpdateItem(
              appName: record.name.isEmpty ? record.packageName : record.name,
              packageName: record.packageName,
              installedVersionCode: installedCode,
              check: check,
              slug: record.slug,
              iconUrl: record.iconUrl,
            ),
          );
        }
        await Future<void>.delayed(const Duration(milliseconds: 320));
      }

      unawaited(AnalyticsService.instance.reportInstalledVersions());
    }

    // 清理已卸载应用的本地记录；查询异常返回空表时跳过，避免误删
    if (installed.isNotEmpty) {
      final gone = localRecords
          .where((item) => !installed.containsKey(item.packageName))
          .map((item) => item.packageName)
          .toList(growable: false);
      if (gone.isNotEmpty) {
        await LocalInstallRegistry.instance.removeAll(gone);
      }
    }

    // 过滤用户忽略的更新；强制更新不可忽略
    await UpdatePreferences.instance.ensureLoaded();
    items.removeWhere((item) {
      if (item.forceUpdate) return false;
      return UpdatePreferences.instance.isIgnored(
        item.packageName,
        item.latest?.versionCode ?? 0,
      );
    });

    items.sort((a, b) {
      if (a.forceUpdate != b.forceUpdate) return a.forceUpdate ? -1 : 1;
      return a.appName.compareTo(b.appName);
    });

    return UpdateScanResult(
      items: items,
      selfVersionName: info.version,
      selfVersionCode: ownCode,
    );
  }

  /// 调用一站式同步接口；网络或服务端异常时返回 null，交由调用方回退。
  ///
  /// [installed] 中的商店自身包名会被剔除，自身更新单独通过 self 字段检查；
  /// [channel] 为发布通道，[deviceId] 用于灰度分桶。
  Future<SyncResult?> _syncAll(
    PackageInfo info,
    int ownCode,
    Map<String, int> installed,
    String channel,
    String deviceId,
  ) async {
    try {
      final deviceMac = await AnalyticsService.instance.deviceMac();
      final device = await AnalyticsService.instance.deviceInfo();
      final payload = Map<String, int>.from(installed)
        ..remove(info.packageName);
      return await UpdateRepository.instance.sync(
        deviceId: deviceId,
        selfPackage: info.packageName,
        selfVersionCode: ownCode,
        installed: payload,
        deviceModel: device['deviceModel'],
        deviceMac: deviceMac,
        osVersion: device['osVersion'],
        channel: channel,
      );
    } catch (_) {
      return null;
    }
  }
}
