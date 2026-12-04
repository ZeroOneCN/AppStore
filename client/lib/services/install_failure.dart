import 'package:flutter/services.dart';

/// 安装后端：按优先级从高到低排列。
enum InstallerBackend {
  /// 系统 Intent 安装（FileProvider + 未知来源授权）。
  standard,

  /// 系统级安装器（厂商私有接口）。
  system,

  /// 第三方安装器。
  thirdParty,

  /// Root 静默安装。
  root,

  /// Shizuku 授权安装。
  shizuku,

  /// Dhizuku 设备所有者安装。
  dhizuku,
}

/// 固定安装失败码，与用户可见文案一一对应。
enum InstallFailureCode {
  /// 网络异常。
  network,

  /// 安装包不存在或无法读取。
  storage,

  /// 安装包完整性校验失败。
  integrity,

  /// 下载票据或安装会话已过期。
  session,

  /// 用户取消。
  cancelled,

  /// 未获得 Root 权限。
  rootUnavailable,

  /// Shizuku 未授权。
  shizukuPermissionDenied,

  /// Dhizuku 不可用。
  dhizukuUnavailable,

  /// 未允许安装未知来源应用。
  unknownSourcesPermission,

  /// 系统没有可用的安装程序。
  noHandler,

  /// 其他未知失败。
  unknown,
}

/// 安装失败异常：固定失败码 + 可选细节 + 实际使用的后端。
class InstallFailure implements Exception {
  /// 创建安装失败异常。
  const InstallFailure(
    this.code, {
    this.detail,
    this.backend = InstallerBackend.standard,
  });

  /// 从原生 PlatformException 还原失败码。
  ///
  /// [error] 为方法通道抛出的异常，[backend] 为本次尝试的后端。
  factory InstallFailure.fromPlatform(
    PlatformException error, {
    InstallerBackend backend = InstallerBackend.standard,
  }) {
    return InstallFailure(
      parseCode(error.code),
      detail: error.message,
      backend: backend,
    );
  }

  /// 把原生错误码映射为固定失败码。
  ///
  /// [code] 为原生侧返回的字符串错误码。
  static InstallFailureCode parseCode(String? code) {
    switch (code) {
      case 'NETWORK':
        return InstallFailureCode.network;
      case 'STORAGE':
      case 'INVALID_PATH':
        return InstallFailureCode.storage;
      case 'INTEGRITY':
        return InstallFailureCode.integrity;
      case 'SESSION':
      case 'EXPIRED':
        return InstallFailureCode.session;
      case 'CANCELLED':
        return InstallFailureCode.cancelled;
      case 'ROOT_UNAVAILABLE':
        return InstallFailureCode.rootUnavailable;
      case 'SHIZUKU_PERMISSION_DENIED':
        return InstallFailureCode.shizukuPermissionDenied;
      case 'DHIZUKU_UNAVAILABLE':
        return InstallFailureCode.dhizukuUnavailable;
      case 'UNKNOWN_SOURCES_PERMISSION':
      case 'SECURITY':
        return InstallFailureCode.unknownSourcesPermission;
      case 'NO_HANDLER':
      case 'ACTIVITY_NOT_FOUND':
        return InstallFailureCode.noHandler;
      default:
        return InstallFailureCode.unknown;
    }
  }

  /// 固定失败码。
  final InstallFailureCode code;

  /// 原生返回的细节信息，仅用于日志。
  final String? detail;

  /// 失败时使用的后端。
  final InstallerBackend backend;

  /// 用户可见文案。
  String get message {
    switch (code) {
      case InstallFailureCode.network:
        return '网络异常，请检查连接后重试';
      case InstallFailureCode.storage:
        return '安装包不可用，请重新下载';
      case InstallFailureCode.integrity:
        return '安装包校验失败，请重新下载';
      case InstallFailureCode.session:
        return '下载链接已过期，请重试';
      case InstallFailureCode.cancelled:
        return '已取消安装';
      case InstallFailureCode.rootUnavailable:
        return '未获得 Root 权限，已回退系统安装';
      case InstallFailureCode.shizukuPermissionDenied:
        return 'Shizuku 未授权，已回退系统安装';
      case InstallFailureCode.dhizukuUnavailable:
        return 'Dhizuku 不可用，已回退系统安装';
      case InstallFailureCode.unknownSourcesPermission:
        return '请先允许「安装未知应用」';
      case InstallFailureCode.noHandler:
        return '系统没有可用的安装程序';
      case InstallFailureCode.unknown:
        return '安装失败，请重试';
    }
  }

  /// 该失败是否值得换下一个后端重试。
  ///
  /// 未知失败也继续尝试：Shizuku 等高级后端可能因系统限制失败，
  /// 回退系统安装通常仍能完成，最终失败由最后一个后端决定。
  bool get retryableOnOtherBackend =>
      code == InstallFailureCode.rootUnavailable ||
      code == InstallFailureCode.shizukuPermissionDenied ||
      code == InstallFailureCode.dhizukuUnavailable ||
      code == InstallFailureCode.noHandler ||
      code == InstallFailureCode.unknown;

  @override
  String toString() => message;
}

/// 安装后端选择器：按能力表与固定优先级决定尝试顺序。
class InstallerBackendSelector {
  InstallerBackendSelector._();

  /// 固定优先级：越靠前越优先，取不到能力时回退系统安装。
  static const List<InstallerBackend> _priority = [
    InstallerBackend.shizuku,
    InstallerBackend.dhizuku,
    InstallerBackend.root,
    InstallerBackend.thirdParty,
    InstallerBackend.system,
    InstallerBackend.standard,
  ];

  /// 把原生能力表转成可尝试的后端顺序。
  ///
  /// [available] 为原生上报的可用后端名称，大小写不敏感；
  /// 结果至少包含 [InstallerBackend.standard]，保证永远有回退路径。
  static List<InstallerBackend> resolve(Iterable<String> available) {
    final names = available.map((item) => item.toLowerCase()).toSet();
    final order = _priority
        .where((backend) => names.contains(backend.name))
        .toList(growable: true);
    if (!order.contains(InstallerBackend.standard)) {
      order.add(InstallerBackend.standard);
    }
    return order;
  }
}
