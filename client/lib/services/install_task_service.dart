import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import '../core/api_exception.dart';
import '../core/app_messenger.dart';
import '../data/app_repository.dart';
import '../data/models.dart';
import 'analytics_service.dart';
import 'download_service.dart';
import 'install_service.dart';
import 'installed_apps_service.dart';
import 'local_install_registry.dart';
import 'patch_service.dart';

/// 安装任务阶段。
enum InstallPhase {
  /// 正在获取版本信息与下载票据。
  preparing,

  /// 正在下载（含增量补丁）。
  downloading,

  /// 已下载完成，正在调起系统安装程序。
  installing,

  /// 安装包就绪，但缺少「安装未知应用」权限。
  needPermission,

  /// 安装程序已拉起，等待系统登记。
  done,

  /// 失败，可重试。
  failed,
}

/// 单个应用的下载安装任务快照。
@immutable
class InstallTask {
  /// 创建任务快照。
  const InstallTask({
    required this.key,
    required this.name,
    required this.phase,
    this.received = 0,
    this.total = 0,
    this.incremental = false,
    this.resumed = false,
    this.error,
  });

  /// 任务键，通常为包名，网页作品退回 slug。
  final String key;

  /// 应用名称，用于提示文案。
  final String name;

  /// 当前阶段。
  final InstallPhase phase;

  /// 已接收字节。
  final int received;

  /// 总字节，未知时为 0。
  final int total;

  /// 是否走增量补丁。
  final bool incremental;

  /// 是否从断点续传。
  final bool resumed;

  /// 失败原因。
  final String? error;

  /// 下载进度 0–1，总量未知时为 null（界面显示不确定进度）。
  double? get progress {
    if (total <= 0) return null;
    final value = received / total;
    return value.clamp(0.0, 1.0);
  }

  /// 是否处于进行中（按钮应显示进度且不可点）。
  bool get busy =>
      phase == InstallPhase.preparing ||
      phase == InstallPhase.downloading ||
      phase == InstallPhase.installing;

  /// 复制并覆盖指定字段。
  InstallTask copyWith({
    InstallPhase? phase,
    int? received,
    int? total,
    bool? incremental,
    bool? resumed,
    String? error,
    bool clearError = false,
  }) {
    return InstallTask(
      key: key,
      name: name,
      phase: phase ?? this.phase,
      received: received ?? this.received,
      total: total ?? this.total,
      incremental: incremental ?? this.incremental,
      resumed: resumed ?? this.resumed,
      error: clearError ? null : (error ?? this.error),
    );
  }
}

/// 一次安装请求的参数，失败重试时原样复用。
class _Job {
  const _Job({
    required this.key,
    required this.name,
    required this.slug,
    required this.packageName,
    required this.iconUrl,
    required this.fileKey,
    required this.loadRelease,
  });

  final String key;
  final String name;
  final String? slug;
  final String? packageName;
  final String? iconUrl;
  final String? fileKey;
  final Future<ReleaseInfo> Function() loadRelease;
}

/// 下载安装任务中心：把原来「跳转下载页」的流程搬到后台，由按钮直接展示进度。
///
/// 每个应用一条任务，按任务键（包名 / slug）独立订阅，列表里只重建对应的按钮。
/// 下载、增量补丁、校验、未知来源授权与安装上报的逻辑与原下载页一致。
class InstallTaskService with WidgetsBindingObserver {
  InstallTaskService._() {
    WidgetsBinding.instance.addObserver(this);
    // 安装完成后立刻把按钮切成「打开」，不必等下一次前台刷新
    InstalledAppsService.instance.packages.addListener(_clearInstalledTasks);
  }

  /// 全局单例。
  static final InstallTaskService instance = InstallTaskService._();

  /// 每个任务键一个通知器，值为 null 表示空闲。
  final Map<String, ValueNotifier<InstallTask?>> _watchers =
      <String, ValueNotifier<InstallTask?>>{};

  /// 进行中的取消令牌。
  final Map<String, CancelToken> _tokens = <String, CancelToken>{};

  /// 已下载待安装的路径，等待授权后继续。
  final Map<String, String> _pendingPaths = <String, String>{};

  /// 待安装对应的版本与包信息。
  final Map<String, _Job> _jobs = <String, _Job>{};

  /// 待安装对应的版本信息。
  final Map<String, ReleaseInfo> _pendingReleases = <String, ReleaseInfo>{};

  /// 任务收尾定时器，避免「已安装」状态长期挂着。
  final Map<String, Timer> _timers = <String, Timer>{};

  /// 订阅某个应用的任务状态；没有任务时值为 null。
  ValueListenable<InstallTask?> watch(String key) => _watchers.putIfAbsent(
    key,
    () => ValueNotifier<InstallTask?>(null),
  );

  /// 读取某个应用的当前任务。
  InstallTask? taskOf(String key) => _watchers[key]?.value;

  /// 该应用是否正在下载或安装。
  bool isBusy(String key) => taskOf(key)?.busy ?? false;

  /// 该应用是否在等待安装授权。
  bool needsPermission(String key) =>
      taskOf(key)?.phase == InstallPhase.needPermission;

  /// 开始（或重试）一次安装。
  ///
  /// [loadRelease] 每次调用都应换取新的签名下载地址，续传与重试都依赖它。
  /// [fileKey] 为本地断点续传标识，缺省用「slug-版本号」。
  Future<void> start({
    required String key,
    required String name,
    required Future<ReleaseInfo> Function() loadRelease,
    String? slug,
    String? packageName,
    String? iconUrl,
    String? fileKey,
  }) async {
    if (isBusy(key)) return;
    _timers.remove(key)?.cancel();

    final job = _Job(
      key: key,
      name: name,
      slug: slug,
      packageName: packageName,
      iconUrl: iconUrl,
      fileKey: fileKey,
      loadRelease: loadRelease,
    );
    _jobs[key] = job;

    final token = CancelToken();
    _tokens[key] = token;
    _emit(
      key,
      InstallTask(key: key, name: name, phase: InstallPhase.preparing),
    );

    try {
      final release = await loadRelease();
      if (release.downloadUrl.isEmpty) {
        throw const ApiException('该版本暂无下载地址');
      }
      final localKey = fileKey ?? '${slug ?? key}-${release.versionCode}';

      // 续传前读取本地半成品大小，按钮一上来就显示真实百分比
      final cached = await DownloadService.instance.cachedBytes(localKey);
      final hasCache =
          cached > 0 && (release.fileSize <= 0 || cached < release.fileSize);
      if (hasCache) {
        _emit(
          key,
          taskOf(key)!.copyWith(
            phase: InstallPhase.downloading,
            received: cached,
            total: release.fileSize > 0 ? release.fileSize : cached,
            resumed: true,
          ),
        );
      }

      // 已装旧版且本地留包时优先走增量补丁，失败自动回退全量
      var file = await _tryPatch(job, release, localKey, token);
      if (token.isCancelled) return;

      if (file == null) {
        _emit(
          key,
          InstallTask(
            key: key,
            name: name,
            phase: InstallPhase.downloading,
            received: hasCache ? cached : 0,
            total: release.fileSize > 0
                ? release.fileSize
                : (hasCache ? cached : 0),
            resumed: hasCache,
          ),
        );
        file = await DownloadService.instance.download(
          url: release.downloadUrl,
          fileKey: localKey,
          expectedSize: release.fileSize,
          expectedSha256: release.sha256,
          cancelToken: token,
          // 断网或链接过期自动重试时重新换取签名地址，半成品继续续传
          refreshUrl: () async => (await loadRelease()).downloadUrl,
          onProgress: (received, total) {
            final current = taskOf(key);
            if (current == null || current.phase == InstallPhase.installing) {
              return;
            }
            final nextTotal = total > 0 ? total : release.fileSize;
            _emit(
              key,
              current.copyWith(
                phase: InstallPhase.downloading,
                incremental: false,
                received: received,
                total: nextTotal,
              ),
            );
          },
        );
      }

      if (token.isCancelled) return;
      await _install(key, file.path, release);
    } on ApiException catch (error) {
      if (token.isCancelled) return;
      _fail(key, error.message);
    } catch (error) {
      if (token.isCancelled) return;
      _fail(key, error.toString().replaceFirst('Exception: ', ''));
    } finally {
      _tokens.remove(key);
    }
  }

  /// 失败后重试：沿用上一次的请求参数，重新换取票据并从断点继续。
  Future<void> retry(String key) async {
    final job = _jobs[key];
    if (job == null) return;
    await start(
      key: job.key,
      name: job.name,
      slug: job.slug,
      packageName: job.packageName,
      iconUrl: job.iconUrl,
      fileKey: job.fileKey,
      loadRelease: job.loadRelease,
    );
  }

  /// 取消进行中的任务并清理半成品之外的界面状态。
  void cancel(String key) {    _tokens.remove(key)?.cancel('用户取消');
    _pendingPaths.remove(key);
    _pendingReleases.remove(key);
    _timers.remove(key)?.cancel();
    _emit(key, null);
    showAppMessage('已取消下载');
  }

  /// 打开「安装未知应用」授权页；回到前台后自动继续安装。
  Future<void> openPermissionSettings(String key) async {
    await InstallService.instance.openInstallSettings();
    if (!needsPermission(key)) return;
    showAppMessage('授权后返回应用，会自动继续安装');
  }

  /// 回到前台：授权已给就继续安装，顺带复查安装状态。
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    unawaited(_resumePending());
  }

  /// 逐个处理等待授权的任务。
  Future<void> _resumePending() async {
    if (_pendingPaths.isEmpty) return;
    if (!await InstallService.instance.canInstallPackages()) return;

    for (final key in _pendingPaths.keys.toList(growable: false)) {
      final path = _pendingPaths.remove(key);
      final release = _pendingReleases.remove(key);
      if (path == null || release == null) continue;
      await _install(key, path, release);
    }
  }

  /// 尝试用增量补丁重建安装包；未命中或异常时返回 null。
  Future<File?> _tryPatch(
    _Job job,
    ReleaseInfo release,
    String localKey,
    CancelToken token,
  ) async {
    final packageName = job.packageName;
    if (packageName == null || packageName.isEmpty) return null;

    try {
      final installed = await InstallService.instance.installedVersionCodes([
        packageName,
      ]);
      final installedCode = installed[packageName];
      if (installedCode == null || installedCode >= release.versionCode) {
        return null;
      }

      return await PatchService.instance.tryApplyIncremental(
        release: release,
        fileKey: localKey,
        installedVersionCode: installedCode,
        packageName: packageName,
        slug: job.slug,
        loadInfo: () =>
            AppRepository.instance.patchInfo(release.id, installedCode),
        onPatchStart: (size) {
          final current = taskOf(job.key);
          if (current == null) return;
          _emit(
            job.key,
            current.copyWith(
              phase: InstallPhase.downloading,
              incremental: true,
              resumed: false,
              received: 0,
              total: size,
            ),
          );
        },
        onProgress: (received, total) {
          final current = taskOf(job.key);
          if (current == null) return;
          _emit(
            job.key,
            current.copyWith(
              phase: InstallPhase.downloading,
              incremental: true,
              received: received,
              total: total > 0 ? total : current.total,
            ),
          );
        },
        cancelToken: token,
      );
    } catch (_) {
      // 增量更新任何异常都静默回退到全量下载，不打断用户
      final current = taskOf(job.key);
      if (current != null) {
        _emit(job.key, current.copyWith(incremental: false));
      }
      return null;
    }
  }

  /// 检查授权、调起安装程序并记录上报。
  Future<void> _install(String key, String path, ReleaseInfo release) async {
    final job = _jobs[key];
    final current = taskOf(key);
    if (job == null || current == null) return;

    final allowed = await InstallService.instance.canInstallPackages();
    if (!allowed) {
      _pendingPaths[key] = path;
      _pendingReleases[key] = release;
      _emit(key, current.copyWith(phase: InstallPhase.needPermission));
      showAppMessage('已下载完成，授权「安装未知应用」后自动继续');
      return;
    }

    _emit(key, current.copyWith(phase: InstallPhase.installing));
    final packageName = job.packageName ?? '';
    var isUpdate = false;
    if (packageName.isNotEmpty) {
      final installed = await InstallService.instance.installedVersionCodes([
        packageName,
      ]);
      isUpdate = installed.containsKey(packageName);
    }

    final launched = await InstallService.instance.installApk(path);
    if (!launched) {
      throw const ApiException('无法调起安装程序');
    }

    if (packageName.isNotEmpty) {
      // 写入待上报队列：下次启动确认安装成功后再计入统计，避免中止安装被高估
      await AnalyticsService.instance.recordPendingInstall(
        packageName: packageName,
        versionCode: release.versionCode,
        isUpdate: isUpdate,
      );
      // 记录从本仓库装过的包名，私有应用也能参与更新检测
      await LocalInstallRegistry.instance.remember(
        packageName: packageName,
        name: job.name,
        iconUrl: job.iconUrl,
        slug: job.slug,
      );
    }
    await InstalledAppsService.instance.markInstalled(packageName);

    final latest = taskOf(key);
    if (latest != null) {
      _emit(key, latest.copyWith(phase: InstallPhase.done, clearError: true));
    }
    showAppMessage('已打开系统安装程序，完成后按钮会变为「打开」');
    _timers.remove(key)?.cancel();
    _timers[key] = Timer(const Duration(seconds: 8), () {
      final task = taskOf(key);
      if (task?.phase == InstallPhase.done) _emit(key, null);
    });
  }

  /// 任务失败：保留在界面上供用户点「重试」。
  void _fail(String key, String message) {
    final current = taskOf(key);
    if (current == null) return;
    _emit(key, current.copyWith(phase: InstallPhase.failed, error: message));
    showAppMessage('${current.name}：$message');
  }

  /// 已安装的应用立刻清空任务，按钮切回「打开」。
  void _clearInstalledTasks() {
    final installed = InstalledAppsService.instance.packages.value;
    for (final entry in _watchers.entries) {
      final task = entry.value.value;
      if (task == null) continue;
      if (task.phase == InstallPhase.done && installed.contains(task.key)) {
        _emit(entry.key, null);
      }
    }
  }

  /// 写入某个任务并通知该键的订阅者。
  void _emit(String key, InstallTask? task) {
    _watchers
            .putIfAbsent(key, () => ValueNotifier<InstallTask?>(null))
            .value =
        task;
  }
}
