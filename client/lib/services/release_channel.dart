import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// 更新通道设置：正式版只接收 stable，测试版优先接收 beta。
///
/// 服务端 beta 通道没有可用版本时会回落到 stable，因此开启测试版不会漏掉正式更新；
/// 选择保存在本地，切换后由调用方触发一次强制扫描刷新角标。
class ReleaseChannelService extends ChangeNotifier {
  ReleaseChannelService._();

  /// 全局单例。
  static final ReleaseChannelService instance = ReleaseChannelService._();

  /// 本地存储键。
  static const String _storageKey = 'release_channel_v1';

  /// 正式通道。
  static const String stable = 'stable';

  /// 测试通道。
  static const String beta = 'beta';

  String _channel = stable;
  bool _loaded = false;

  /// 当前通道，取值为 [stable] 或 [beta]。
  String get channel => _channel;

  /// 是否已开启测试版更新。
  bool get isBeta => _channel == beta;

  /// 确保已从本地读取过通道设置。
  Future<void> ensureLoaded() async {
    if (_loaded) return;
    _loaded = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString(_storageKey);
      if (saved == beta) _channel = beta;
    } catch (_) {
      // 本地存储不可用时按正式通道处理
    }
    notifyListeners();
  }

  /// 切换通道：true 为测试版，false 为正式版。
  ///
  /// 切换后立即通知监听者，并尝试写入本地存储；写入失败不影响本次会话。
  Future<void> setBeta(bool enabled) async {
    final target = enabled ? beta : stable;
    if (_channel == target) return;
    _channel = target;
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_storageKey, target);
    } catch (_) {
      // 存储失败时仅在本次会话生效
    }
  }
}
