import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';

import '../core/api_exception.dart';
import '../data/app_repository.dart';
import '../data/models.dart';
import '../data/update_repository.dart';
import 'analytics_service.dart';
import 'download_service.dart';
import 'install_service.dart';
import 'installed_apps_service.dart';
import 'local_install_registry.dart';
import 'patch_service.dart';

/// 批量更新中单个任务的状态。
enum BatchTaskStatus {
  /// 排队等待下载。
  queued,

  /// 正在下载或合并增量补丁。
  downloading,

  /// 安装包已就绪，等待调起安装。
  ready,

  /// 已调起系统安装器，等待用户确认。
  installing,

  /// 已确认安装成功。
  completed,

  /// 下载或安装失败。
  failed,

  /// 被取消跳过。
  skipped,
}

/// 批量更新队列中的单个任务。
class BatchUpdateTask {
  /// 创建批量更新任务。
  BatchUpdateTask({
    required this.appName,
    required this.packageName,
    required this.installedVersionCode,
    required this.release,
    this.slug,
    this.iconUrl,
    this.isSelf = false,
  });

  /// 应用名称。
  final String appName;

  /// 应用包名。
  final String packageName;

  /// 本机已安装版本号。
  final int installedVersionCode;

  /// 目标版本信息。
  final ReleaseInfo release;

  /// 应用访问标识。
  final String? slug;

  /// 应用图标地址。
  final String? iconUrl;

  /// 是否为商店自身；自身放在队列最后，避免安装后进程退出打断其余任务。
  final bool isSelf;

  /// 当前状态。
  BatchTaskStatus status = BatchTaskStatus.queued;

  /// 已接收字节数。
  int received = 0;

  /// 总字节数。
  int total = 0;

  /// 本次是否通过增量补丁构建。
  bool incremental = false;

  /// 失败原因。
  String? error;

  /// 就绪的安装包文件。
  File? file;

  /// 是否已进入终态。
  bool get isSettled =>
      status == BatchTaskStatus.completed ||
      status == BatchTaskStatus.failed ||
      status == BatchTaskStatus.skipped;
}

/// 批量更新调度器：并发下载安装包，按完成顺序串行调起系统安装。
///
/// 下载阶段最多同时进行 [maxConcurrentDownloads] 个任务，谁的包先就绪就先装谁；
/// 每次安装调起后等待应用回到前台并校验安装结果，再自动进入下一个待安装任务，
/// 因此用户只需在系统弹窗中确认，不需要回到列表逐个点击。
class BatchUpdateService extends ChangeNotifier with WidgetsBindingObserver {
  BatchUpdateService._();

  /// 全局单例。
  static final BatchUpdateService instance = BatchUpdateService._();

  /// 同时下载的任务数上限。
  static const int maxConcurrentDownloads = 3;

  final List<BatchUpdateTask> _tasks = [];
  CancelToken? _token;
  bool _active = false;
  bool _downloadsDone = false;
  bool _notifyScheduled = false;
  Completer<void>? _resumeCompleter;
  bool _observing = false;

  /// 当前队列任务（只读）。
  List<BatchUpdateTask> get tasks => List.unmodifiable(_tasks);

  /// 是否正在批量更新。
  bool get active => _active;

  /// 已完成数量。
  int get completedCount =>
      _tasks.where((task) => task.status == BatchTaskStatus.completed).length;

  /// 已就绪与安装中的数量。
  int get pendingInstallCount => _tasks
      .where((task) =>
          task.status == BatchTaskStatus.ready ||
          task.status == BatchTaskStatus.installing)
      .length;

  /// 全部任务是否都已进入终态。
  bool get settled => _tasks.isNotEmpty && _tasks.every((task) => task.isSettled);

  /// 启动批量更新。
  ///
  /// 非商店自身的任务优先，商店自身排在最后：自身安装完成后进程会被系统替换，
  /// 放在末尾可避免中途打断其余应用。
  void start(List<BatchUpdateTask> tasks) {
    if (_active || tasks.isEmpty) return;

    _tasks
      ..clear()
      ..addAll(tasks)
      ..sort((a, b) => (a.isSelf ? 1 : 0) - (b.isSelf ? 1 : 0));
    _token = CancelToken();
    _active = true;
    _downloadsDone = false;
    _resumeCompleter = null;
    if (!_observing) {
      WidgetsBinding.instance.addObserver(this);
      _observing = true;
    }
    notifyListeners();

    unawaited(_runDownloads());
    unawaited(_pumpInstalls());
  }

  /// 取消尚未开始的下载与后续安装。
  void cancel() {
    if (!_active) return;
    _token?.cancel('批量更新已取消');
    _active = false;
    for (final task in _tasks) {
      if (task.status == BatchTaskStatus.queued ||
          task.status == BatchTaskStatus.downloading ||
          task.status == BatchTaskStatus.ready) {
        task.status = BatchTaskStatus.skipped;
      }
    }
    _detachObserver();
    notifyListeners();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // 从系统安装器返回时唤醒安装泵，继续下一个任务
    if (state == AppLifecycleState.resumed) {
      final completer = _resumeCompleter;
      if (completer != null && !completer.isCompleted) completer.complete();
    }
  }

  /// 并发下载全部安装包，按完成顺序置为待安装。
  Future<void> _runDownloads() async {
    var next = 0;

    /// 单个下载工作协程，循环领取下一个任务。
    Future<void> worker() async {
      while (_active && next < _tasks.length) {
        final task = _tasks[next];
        next += 1;
        await _downloadTask(task);
      }
    }

    final workers = <Future<void>>[];
    final count = _tasks.length < maxConcurrentDownloads
        ? _tasks.length
        : maxConcurrentDownloads;
    for (var i = 0; i < count; i += 1) {
      workers.add(worker());
    }
    await Future.wait(workers);

    _downloadsDone = true;
    _notifySoon();
  }

  /// 下载单个任务的安装包，优先尝试增量补丁。
  Future<void> _downloadTask(BatchUpdateTask task) async {
    if (!_active || !_tasks.contains(task)) return;

    task.status = BatchTaskStatus.downloading;
    task.received = 0;
    task.total = task.release.fileSize;
    _notifySoon();

    final fileKey = '${task.packageName}-${task.release.versionCode}';
    File? file;

    try {
      // 增量补丁只在本地留有旧版本安装包时命中，任何异常都回退全量下载
      try {
        file = await PatchService.instance.tryApplyIncremental(
          release: task.release,
          fileKey: fileKey,
          installedVersionCode: task.installedVersionCode,
          packageName: task.packageName,
          slug: task.slug,
          loadInfo: () => AppRepository.instance.patchInfo(
            task.release.id,
            task.installedVersionCode,
          ),
          onPatchStart: (size) {
            task.incremental = true;
            task.received = 0;
            task.total = size;
            _notifySoon();
          },
          onProgress: (received, total) {
            task.received = received;
            task.total = total > 0 ? total : task.total;
            _notifySoon();
          },
          cancelToken: _token,
        );
      } catch (error) {
        if (_token?.isCancelled ?? false) rethrow;
        file = null;
      }

      file ??= await DownloadService.instance.download(
        url: task.release.downloadUrl,
        fileKey: fileKey,
        expectedSize: task.release.fileSize,
        expectedSha256: task.release.sha256,
        cancelToken: _token,
        refreshUrl: () async {
          final latest = await _reload(task);
          return latest?.downloadUrl ?? task.release.downloadUrl;
        },
        onProgress: (received, total) {
          final nextTotal = total > 0 ? total : task.release.fileSize;
          task.received = received;
          task.total = nextTotal;
          _notifySoon();
        },
      );

      if (!_active) {
        task.status = BatchTaskStatus.skipped;
        return;
      }

      task.file = file;
      task.received = task.release.fileSize > 0 ? task.release.fileSize : task.received;
      task.total = task.release.fileSize > 0 ? task.release.fileSize : task.total;
      task.status = BatchTaskStatus.ready;
      _notifySoon();
    } on ApiException catch (error) {
      task.status = (_token?.isCancelled ?? false)
          ? BatchTaskStatus.skipped
          : BatchTaskStatus.failed;
      task.error = error.message;
      _notifySoon();
    } catch (error) {
      task.status = (_token?.isCancelled ?? false)
          ? BatchTaskStatus.skipped
          : BatchTaskStatus.failed;
      task.error = error.toString().replaceFirst('Exception: ', '');
      _notifySoon();
    }
  }

  /// 安装泵：按就绪顺序逐个调起系统安装器，并在返回后继续下一个。
  Future<void> _pumpInstalls() async {
    while (_active) {
      final task = _firstReady();
      if (task == null) {
        if (_downloadsDone) break;
        await Future<void>.delayed(const Duration(milliseconds: 300));
        continue;
      }
      await _installTask(task);
    }

    if (_downloadsDone && settled) {
      _active = false;
      _detachObserver();
    }
    _notifySoon();
  }

  /// 取出第一个待安装任务。
  BatchUpdateTask? _firstReady() {
    for (final task in _tasks) {
      if (task.status == BatchTaskStatus.ready) return task;
    }
    return null;
  }

  /// 调起安装并等待用户返回，随后校验安装结果。
  Future<void> _installTask(BatchUpdateTask task) async {
    final file = task.file;
    if (file == null || !await file.exists()) {
      task.status = BatchTaskStatus.failed;
      task.error = '安装包不存在';
      _notifySoon();
      return;
    }

    final allowed = await InstallService.instance.canInstallPackages();
    if (!allowed) {
      task.status = BatchTaskStatus.failed;
      task.error = '未授予「安装未知应用」权限';
      _notifySoon();
      return;
    }

    try {
      final completer = Completer<void>();
      _resumeCompleter = completer;
      final launched = await InstallService.instance.installApk(file.path);
      if (!launched) {
        _resumeCompleter = null;
        task.status = BatchTaskStatus.failed;
        task.error = '无法调起安装程序';
        _notifySoon();
        return;
      }

      task.status = BatchTaskStatus.installing;
      _notifySoon();

      await AnalyticsService.instance.recordPendingInstall(
        packageName: task.packageName,
        versionCode: task.release.versionCode,
        isUpdate: true,
      );
      await LocalInstallRegistry.instance.remember(
        packageName: task.packageName,
        name: task.appName,
        iconUrl: task.iconUrl,
        slug: task.slug,
      );

      await _waitInstallReturn(completer);
      _resumeCompleter = null;
      // 给系统安装服务一点落盘时间，避免刚返回前台就校验导致误判失败
      await Future<void>.delayed(const Duration(milliseconds: 600));
      final installed = await _confirmInstalled(task);

      task.status =
          installed ? BatchTaskStatus.completed : BatchTaskStatus.failed;
      task.error = installed ? null : '安装未完成，可稍后重试';
      if (installed) {
        await InstalledAppsService.instance.markInstalled(task.packageName);
      }
      _notifySoon();
    } catch (error) {
      _resumeCompleter = null;
      task.status = BatchTaskStatus.failed;
      task.error = error.toString().replaceFirst('Exception: ', '');
      _notifySoon();
    }
  }

  /// 等待应用回到前台。
  ///
  /// 系统安装器会把应用切到后台，用户确认后返回即触发 resume；
  /// 若安装器未弹出（应用一直处于前台），3 秒后直接继续，避免卡住队列。
  Future<void> _waitInstallReturn(Completer<void> completer) async {
    final fallback = Timer(const Duration(seconds: 3), () {
      if (!completer.isCompleted &&
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
        completer.complete();
      }
    });
    try {
      await completer.future.timeout(const Duration(minutes: 10), onTimeout: () {});
    } finally {
      fallback.cancel();
    }
  }

  /// 校验目标版本是否已安装，短暂重试避免安装落盘延迟。
  Future<bool> _confirmInstalled(BatchUpdateTask task) async {
    for (var attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) {
        await Future<void>.delayed(const Duration(milliseconds: 800));
      }
      final installed =
          await InstallService.instance.installedVersionCodes([task.packageName]);
      final code = installed[task.packageName];
      if (code != null && code >= task.release.versionCode) return true;
    }
    return false;
  }

  /// 重新检查更新以换取不过期的签名下载地址。
  Future<ReleaseInfo?> _reload(BatchUpdateTask task) async {
    final check = await UpdateRepository.instance.check(
      task.packageName,
      task.installedVersionCode,
    );
    return check.latest;
  }

  /// 合并高频进度通知，最多每 150 毫秒刷新一次界面。
  void _notifySoon() {
    if (_notifyScheduled) return;
    _notifyScheduled = true;
    Timer(const Duration(milliseconds: 150), () {
      _notifyScheduled = false;
      notifyListeners();
    });
  }

  /// 解除生命周期监听。
  void _detachObserver() {
    if (!_observing) return;
    WidgetsBinding.instance.removeObserver(this);
    _observing = false;
  }
}
