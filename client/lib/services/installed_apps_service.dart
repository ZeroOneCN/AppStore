import 'package:flutter/foundation.dart';

import 'install_service.dart';

/// 本机已安装应用检测：缓存仓库内应用的安装状态，供列表与轮播切换「安装/打开」。
///
/// 待检测包名跨页面累积保存，任一页面刷新只会更新状态，不会把其它页面的
/// 已安装结果清空；回到前台时多次复查，覆盖系统安装登记延迟。
class InstalledAppsService {
  InstalledAppsService._();

  /// 全局单例。
  static final InstalledAppsService instance = InstalledAppsService._();

  /// 已安装包名集合，变化时自动刷新所有监听组件。
  final ValueNotifier<Set<String>> packages = ValueNotifier<Set<String>>(
    <String>{},
  );

  /// 累积登记过的仓库包名，避免子页面用局部列表覆盖全局状态。
  final Set<String> _candidates = <String>{};

  /// 已安装包名到本机版本号的映射，用于判断「安装 / 更新 / 打开」。
  final ValueNotifier<Map<String, int>> versions =
      ValueNotifier<Map<String, int>>(<String, int>{});

  /// 判断包名是否已安装；包名为空时返回 false。
  bool isInstalled(String? packageName) {
    if (packageName == null || packageName.isEmpty) return false;
    return packages.value.contains(packageName);
  }

  /// 读取本机已安装版本号，未安装或系统未返回版本时为空。
  int? versionCodeOf(String? packageName) {
    if (packageName == null || packageName.isEmpty) return null;
    return versions.value[packageName];
  }

  /// 按仓库应用包名批量刷新安装状态。
  ///
  /// [candidates] 通常传入当前页面已加载应用的 packageName 列表，会并入
  /// 全局待检测集合后统一查询。
  Future<void> refreshFrom(Iterable<String?> candidates) async {
    final names = candidates
        .whereType<String>()
        .where((item) => item.isNotEmpty)
        .toSet();
    if (names.isEmpty) return;
    _candidates.addAll(names);
    await _refreshAll();
  }

  /// 重新检测全部登记过的包名，适合回到前台或安装完成后调用。
  ///
  /// 系统写入安装信息可能有延迟，连续复查三次，避免按钮停留在「安装」。
  Future<void> refreshLast() async {
    if (_candidates.isEmpty) return;
    const delays = <Duration>[
      Duration.zero,
      Duration(milliseconds: 800),
      Duration(milliseconds: 1600),
    ];
    for (final delay in delays) {
      if (delay > Duration.zero) {
        await Future<void>.delayed(delay);
      }
      await _refreshAll();
    }
  }

  /// 单独确认某个包是否安装，安装页返回后调用可立即把按钮切成「打开」。
  ///
  /// 安装完成到系统登记存在延迟，未命中时短暂重试；只做追加不做移除，
  /// 避免安装进行中查询不到时把按钮错误地改回「安装」，卸载状态由前台复查统一刷新。
  Future<void> markInstalled(String? packageName) async {
    if (packageName == null || packageName.isEmpty) return;
    _candidates.add(packageName);

    var installed = await _query([packageName]);
    for (var attempt = 0; attempt < 4 && !installed.containsKey(packageName); attempt++) {
      await Future<void>.delayed(const Duration(milliseconds: 700));
      installed = await _query([packageName]);
    }

    if (!installed.containsKey(packageName)) return;
    final next = Set<String>.from(packages.value)..add(packageName);
    packages.value = next;
    versions.value = {...versions.value, ...installed};
  }

  /// 打开已安装应用；没有启动入口时返回 false，由调用方回退到详情页。
  Future<bool> launch(String packageName) =>
      InstallService.instance.launchApp(packageName);

  /// 查询全部登记包名的已安装版本号并同步到监听器。
  Future<void> _refreshAll() async {
    final installed = await _query(_candidates.toList());
    packages.value = installed.keys.toSet();
    versions.value = installed;
  }

  /// 查询指定包名的已安装版本号，异常时返回空映射。
  Future<Map<String, int>> _query(List<String> names) async {
    try {
      return await InstallService.instance.installedVersionCodes(names);
    } catch (_) {
      return const {};
    }
  }
}
