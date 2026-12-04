import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// 一条更新忽略记录。
///
/// 「本次忽略」记到当前最新版本号为止：应用下次再发新版时会重新提示；
/// 「永久忽略」则不再参与检测，直到用户在忽略列表里手动恢复。
@immutable
class IgnoredUpdate {
  const IgnoredUpdate({
    required this.packageName,
    required this.appName,
    required this.untilVersionCode,
    required this.permanent,
  });

  /// 从本地 JSON 还原记录。
  factory IgnoredUpdate.fromJson(Map<String, dynamic> json) {
    return IgnoredUpdate(
      packageName: json['packageName'] as String? ?? '',
      appName: json['appName'] as String? ?? '',
      untilVersionCode: (json['untilVersionCode'] as num?)?.toInt() ?? 0,
      permanent: json['permanent'] as bool? ?? false,
    );
  }

  /// 包名，作为记录主键。
  final String packageName;

  /// 应用名称，用于忽略列表展示。
  final String appName;

  /// 本次忽略覆盖到的版本号。
  final int untilVersionCode;

  /// 是否永久忽略。
  final bool permanent;

  /// 序列化为本地 JSON。
  Map<String, dynamic> toJson() => {
    'packageName': packageName,
    'appName': appName,
    'untilVersionCode': untilVersionCode,
    'permanent': permanent,
  };

  /// 判断该记录是否应拦住指定最新版本。
  ///
  /// [latestVersionCode] 为服务端返回的最新版本号。
  bool blocks(int latestVersionCode) =>
      permanent || latestVersionCode <= untilVersionCode;
}

/// 更新忽略设置：一次忽略、永久忽略与恢复，全部落在本地。
class UpdatePreferences extends ChangeNotifier {
  UpdatePreferences._();

  /// 全局单例。
  static final UpdatePreferences instance = UpdatePreferences._();

  /// 本地存储键。
  static const String _storageKey = 'ignored_updates_v1';

  /// 包名到忽略记录的映射。
  final Map<String, IgnoredUpdate> _ignored = <String, IgnoredUpdate>{};

  /// 是否已从本地读取过，避免重复 IO。
  bool _loaded = false;

  /// 已忽略的记录列表，按应用名排序。
  List<IgnoredUpdate> get ignored {
    final list = _ignored.values.toList(growable: false);
    return list..sort((a, b) => a.appName.compareTo(b.appName));
  }

  /// 确保本地记录已加载。
  Future<void> ensureLoaded() async {
    if (_loaded) return;
    _loaded = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_storageKey);
      if (raw == null || raw.isEmpty) return;
      final decoded = jsonDecode(raw);
      if (decoded is! List) return;
      for (final entry in decoded.whereType<Map<String, dynamic>>()) {
        final record = IgnoredUpdate.fromJson(entry);
        if (record.packageName.isNotEmpty) {
          _ignored[record.packageName] = record;
        }
      }
      notifyListeners();
    } catch (_) {
      // 本地记录损坏时按空表处理，不影响更新检测
    }
  }

  /// 指定版本是否被忽略。
  ///
  /// [packageName] 为应用包名，[latestVersionCode] 为最新版本号。
  bool isIgnored(String packageName, int latestVersionCode) {
    final record = _ignored[packageName];
    return record != null && record.blocks(latestVersionCode);
  }

  /// 本次忽略：只压住当前最新版本，下个版本会再次提示。
  ///
  /// [latestVersionCode] 为当前最新版本号。
  Future<void> ignoreOnce({
    required String packageName,
    required String appName,
    required int latestVersionCode,
  }) {
    return _save(
      IgnoredUpdate(
        packageName: packageName,
        appName: appName,
        untilVersionCode: latestVersionCode,
        permanent: false,
      ),
    );
  }

  /// 永久忽略：不再检测该应用的更新，需手动恢复。
  Future<void> ignoreForever({
    required String packageName,
    required String appName,
  }) {
    return _save(
      IgnoredUpdate(
        packageName: packageName,
        appName: appName,
        untilVersionCode: 0,
        permanent: true,
      ),
    );
  }

  /// 恢复某个应用的更新提示。
  Future<void> restore(String packageName) async {
    if (_ignored.remove(packageName) == null) return;
    await _persist();
    notifyListeners();
  }

  /// 写入单条记录并持久化。
  Future<void> _save(IgnoredUpdate record) async {
    _ignored[record.packageName] = record;
    await _persist();
    notifyListeners();
  }

  /// 把当前映射写回本地存储。
  Future<void> _persist() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final payload = jsonEncode(
        _ignored.values.map((item) => item.toJson()).toList(growable: false),
      );
      await prefs.setString(_storageKey, payload);
    } catch (_) {
      // 写入失败只影响下次启动，不阻断当前操作
    }
  }
}
