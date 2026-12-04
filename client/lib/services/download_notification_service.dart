import 'package:flutter/services.dart';

/// 下载任务的系统通知桥接。
///
/// 下载进行中在通知栏保持一条常驻进度通知，退出应用也能看到进度；
/// 全部任务结束后移除。Android 13 起首次展示前会申请通知权限，
/// 拒绝后静默降级为应用内进度，不影响下载。
class DownloadNotificationService {
  DownloadNotificationService._();

  /// 全局单例。
  static final DownloadNotificationService instance =
      DownloadNotificationService._();

  /// 与原生 MainActivity 的通知通道名。
  static const MethodChannel _channel = MethodChannel(
    'com.appstore.client/notifications',
  );

  /// 汇总通知 ID，同一时刻只维护一条。
  static const int _notificationId = 9101;

  /// 是否已经申请过通知权限，避免每次刷新都弹授权框。
  bool _permissionRequested = false;

  /// 是否已确认可以发通知；为 false 时不再尝试，减少无效调用。
  bool _enabled = true;

  /// 展示或刷新下载进度通知。
  ///
  /// [title] 为通知标题，[text] 为副标题，[progress] 为 0–100，
  /// 传负数表示总量未知、使用不确定进度条。
  Future<void> show({
    required String title,
    required String text,
    required int progress,
  }) async {
    if (!_enabled) return;
    await _ensurePermission();
    if (!_enabled) return;
    try {
      final shown = await _channel.invokeMethod<bool>('showProgress', {
        'id': _notificationId,
        'title': title,
        'text': text,
        'progress': progress,
      });
      if (shown == false) _enabled = false;
    } catch (_) {
      // 非 Android 环境或原生不可用时静默降级
      _enabled = false;
    }
  }

  /// 移除下载进度通知，任务结束时调用。
  Future<void> clear() async {
    if (!_enabled) return;
    try {
      await _channel.invokeMethod<void>('cancel', {'id': _notificationId});
    } catch (_) {
      // 忽略通知取消失败
    }
  }

  /// 首次使用时申请通知权限，仅执行一次。
  Future<void> _ensurePermission() async {
    if (_permissionRequested) return;
    _permissionRequested = true;
    try {
      final granted =
          await _channel.invokeMethod<bool>('requestNotificationPermission');
      _enabled = granted ?? false;
    } catch (_) {
      _enabled = false;
    }
  }
}
