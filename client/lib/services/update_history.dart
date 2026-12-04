import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// 一条更新完成记录。
@immutable
class UpdateCompletion {
  const UpdateCompletion({
    required this.packageName,
    required this.appName,
    required this.versionName,
    required this.versionCode,
    required this.completedAt,
  });

  /// 从本地 JSON 还原记录。
  factory UpdateCompletion.fromJson(Map<String, dynamic> json) {
    return UpdateCompletion(
      packageName: json['packageName'] as String? ?? '',
      appName: json['appName'] as String? ?? '',
      versionName: json['versionName'] as String? ?? '',
      versionCode: (json['versionCode'] as num?)?.toInt() ?? 0,
      completedAt:
          DateTime.tryParse(json['completedAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }

  /// 包名，作为去重键。
  final String packageName;

  /// 应用名称。
  final String appName;

  /// 完成安装的版本名。
  final String versionName;

  /// 完成安装的版本号。
  final int versionCode;

  /// 完成时间。
  final DateTime completedAt;

  /// 序列化为本地 JSON。
  Map<String, dynamic> toJson() => {
    'packageName': packageName,
    'appName': appName,
    'versionName': versionName,
    'versionCode': versionCode,
    'completedAt': completedAt.toIso8601String(),
  };
}

/// 更新完成历史：记录成功拉起安装的更新，供「最近完成 / 全部记录」展示。
///
/// 只保留最近 30 条，同一应用重复更新时覆盖旧记录并置顶。
class UpdateHistory extends ChangeNotifier {
  UpdateHistory._();

  /// 全局单例。
  static final UpdateHistory instance = UpdateHistory._();

  /// 本地存储键。
  static const String _storageKey = 'update_history_v1';

  /// 最多保留的记录条数。
  static const int _limit = 30;

  /// 按完成时间倒序排列的记录。
  final List<UpdateCompletion> _entries = <UpdateCompletion>[];

  /// 是否已从本地读取过。
  bool _loaded = false;

  /// 全部完成记录（只读）。
  List<UpdateCompletion> get entries => List.unmodifiable(_entries);

  /// 最近几条完成记录。
  ///
  /// [count] 为最多返回的条数。
  List<UpdateCompletion> recent([int count = 6]) =>
      _entries.take(count).toList(growable: false);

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
      _entries
        ..clear()
        ..addAll(
          decoded
              .whereType<Map<String, dynamic>>()
              .map(UpdateCompletion.fromJson)
              .where((item) => item.packageName.isNotEmpty),
        );
      notifyListeners();
    } catch (_) {
      // 本地记录损坏时按空表处理，不影响更新流程
    }
  }

  /// 记录一次完成的更新；同一应用只保留最新一条。
  Future<void> record({
    required String packageName,
    required String appName,
    required String versionName,
    required int versionCode,
  }) async {
    _entries.removeWhere((item) => item.packageName == packageName);
    _entries.insert(
      0,
      UpdateCompletion(
        packageName: packageName,
        appName: appName,
        versionName: versionName,
        versionCode: versionCode,
        completedAt: DateTime.now(),
      ),
    );
    if (_entries.length > _limit) {
      _entries.removeRange(_limit, _entries.length);
    }
    notifyListeners();
    await _persist();
  }

  /// 清空全部完成记录。
  Future<void> clear() async {
    if (_entries.isEmpty) return;
    _entries.clear();
    notifyListeners();
    await _persist();
  }

  /// 把记录写回本地存储。
  Future<void> _persist() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final payload = jsonEncode(
        _entries.map((item) => item.toJson()).toList(growable: false),
      );
      await prefs.setString(_storageKey, payload);
    } catch (_) {
      // 写入失败只影响下次启动展示，不阻断更新
    }
  }
}
