import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// 本地记录的本仓库安装应用。
class LocalInstalledApp {
  /// 创建安装记录。
  const LocalInstalledApp({
    required this.packageName,
    required this.name,
    this.iconUrl,
    this.slug,
  });

  /// 从 JSON 解析安装记录。
  factory LocalInstalledApp.fromJson(Map<String, dynamic> json) {
    return LocalInstalledApp(
      packageName: json['packageName'] as String? ?? '',
      name: json['name'] as String? ?? '',
      iconUrl: json['iconUrl'] as String?,
      slug: json['slug'] as String?,
    );
  }

  /// 应用包名。
  final String packageName;

  /// 应用名称，用于更新列表展示。
  final String name;

  /// 图标相对地址。
  final String? iconUrl;

  /// 访问标识。
  final String? slug;

  /// 转为可持久化的 JSON。
  Map<String, dynamic> toJson() => {
    'packageName': packageName,
    'name': name,
    if (iconUrl != null) 'iconUrl': iconUrl,
    if (slug != null) 'slug': slug,
  };
}

/// 本地安装记录：记住从本仓库安装过的应用包名。
///
/// 私有应用不会出现在公开列表里，依靠本地记录仍能检测更新；
/// 公开应用同样记录，便于后续改为私有时继续跟踪。
class LocalInstallRegistry {
  LocalInstallRegistry._();

  /// 全局单例。
  static final LocalInstallRegistry instance = LocalInstallRegistry._();

  static const String _key = 'local_installed_apps';

  /// 读取全部本地安装记录。
  Future<List<LocalInstalledApp>> load() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key);
    if (raw == null || raw.isEmpty) return const [];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List) return const [];
      return decoded
          .whereType<Map<String, dynamic>>()
          .map(LocalInstalledApp.fromJson)
          .where((item) => item.packageName.isNotEmpty)
          .toList(growable: false);
    } catch (_) {
      return const [];
    }
  }

  /// 记录一次安装或更新，按包名覆盖已有记录。
  Future<void> remember({
    required String packageName,
    required String name,
    String? iconUrl,
    String? slug,
  }) async {
    if (packageName.isEmpty) return;
    final items = (await load()).toList();
    items.removeWhere((item) => item.packageName == packageName);
    items.add(
      LocalInstalledApp(
        packageName: packageName,
        name: name,
        iconUrl: iconUrl,
        slug: slug,
      ),
    );
    await _save(items);
  }

  /// 移除指定包名的记录。
  Future<void> removeAll(Iterable<String> packageNames) async {
    final targets = packageNames.toSet();
    if (targets.isEmpty) return;
    final items = (await load()).where(
      (item) => !targets.contains(item.packageName),
    ).toList();
    await _save(items);
  }

  /// 写入记录列表。
  Future<void> _save(List<LocalInstalledApp> items) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _key,
      jsonEncode(items.map((item) => item.toJson()).toList()),
    );
  }
}
