import 'package:flutter/foundation.dart';

import 'install_service.dart';

/// 本机已安装应用检测：缓存仓库内应用的安装状态，供列表与轮播切换「安装/打开」。
class InstalledAppsService {
  InstalledAppsService._();

  /// 全局单例。
  static final InstalledAppsService instance = InstalledAppsService._();

  /// 已安装包名集合，变化时自动刷新所有监听组件。
  final ValueNotifier<Set<String>> packages = ValueNotifier<Set<String>>(
    <String>{},
  );

  Set<String> _lastCandidates = <String>{};

  /// 判断包名是否已安装；包名为空时返回 false。
  bool isInstalled(String? packageName) {
    if (packageName == null || packageName.isEmpty) return false;
    return packages.value.contains(packageName);
  }

  /// 按仓库应用包名批量刷新安装状态。
  ///
  /// [candidates] 通常传入当前页面已加载应用的 packageName 列表。
  Future<void> refreshFrom(Iterable<String?> candidates) async {
    final names = candidates
        .whereType<String>()
        .where((item) => item.isNotEmpty)
        .toSet();
    if (names.isNotEmpty) _lastCandidates = names;
    if (names.isEmpty) {
      packages.value = <String>{};
      return;
    }

    final installed = await InstallService.instance.installedVersionCodes(
      names.toList(),
    );
    packages.value = installed.keys.toSet();
  }

  /// 使用上次的包名列表重新检测，适合回到前台或安装完成后调用。
  Future<void> refreshLast() async {
    if (_lastCandidates.isEmpty) return;
    await refreshFrom(_lastCandidates);
  }

  /// 单独确认某个包是否安装，安装页返回后调用可立即把按钮切成「打开」。
  Future<void> markInstalled(String? packageName) async {
    if (packageName == null || packageName.isEmpty) return;
    final installed = await InstallService.instance.installedVersionCodes([
      packageName,
    ]);
    final next = Set<String>.from(packages.value);
    if (installed.containsKey(packageName)) {
      next.add(packageName);
    } else {
      next.remove(packageName);
    }
    packages.value = next;
  }

  /// 打开已安装应用；没有启动入口时返回 false，由调用方回退到详情页。
  Future<bool> launch(String packageName) =>
      InstallService.instance.launchApp(packageName);
}
