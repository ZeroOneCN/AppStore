import 'package:flutter/foundation.dart';

import 'install_failure.dart';
import 'install_service.dart';

/// 下载源能力位：集中描述当前构建可用的下载、校验与安装能力。
///
/// 客户端按能力位决定走哪条链路：分段失败自动回退单连接、Shizuku 未授权
/// 自动回退系统安装；这里把结果暴露给「我的 → 下载与安装能力」，
/// 用户可据此确认静默安装、断点续传等能力是否在当前设备上生效。
@immutable
class SourceCapabilities {
  /// 创建能力位快照。
  const SourceCapabilities({
    required this.segmentedDownload,
    required this.resumeDownload,
    required this.incrementalPatch,
    required this.sha256Verify,
    required this.notifications,
    required this.installBackends,
  });

  /// 是否支持分段并发下载（服务端忽略 Range 时自动回退单连接）。
  final bool segmentedDownload;

  /// 是否支持断点续传。
  final bool resumeDownload;

  /// 是否支持增量补丁（需要本地保留旧版本安装包）。
  final bool incrementalPatch;

  /// 是否强制 SHA-256 校验安装包。
  final bool sha256Verify;

  /// 是否支持系统通知展示下载进度（Android）。
  final bool notifications;

  /// 当前设备可用的安装后端，按尝试优先级排列。
  final List<InstallerBackend> installBackends;

  /// 是否存在免确认安装后端（Shizuku / Dhizuku / Root）。
  bool get silentInstall => installBackends.any(
    (backend) => backend != InstallerBackend.standard,
  );

  /// 免确认安装后端名称，如「Shizuku」；没有时返回 null。
  String? get silentBackendLabel {
    for (final backend in installBackends) {
      if (backend == InstallerBackend.standard) continue;
      switch (backend) {
        case InstallerBackend.shizuku:
          return 'Shizuku';
        case InstallerBackend.dhizuku:
          return 'Dhizuku';
        case InstallerBackend.root:
          return 'Root';
        case InstallerBackend.thirdParty:
          return '第三方安装器';
        case InstallerBackend.system:
          return '系统安装器';
        case InstallerBackend.standard:
          break;
      }
    }
    return null;
  }

  /// 探测当前能力位。
  ///
  /// 下载与校验能力由客户端固定提供；安装后端来自原生能力表，
  /// Shizuku 未运行或未授权时表中只保留 standard。
  static Future<SourceCapabilities> probe() async {
    final backends = await InstallService.instance.installerCapabilities();
    return SourceCapabilities(
      segmentedDownload: true,
      resumeDownload: true,
      incrementalPatch: true,
      sha256Verify: true,
      notifications: defaultTargetPlatform == TargetPlatform.android,
      installBackends: backends,
    );
  }
}
