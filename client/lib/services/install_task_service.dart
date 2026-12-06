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
import 'download_notification_service.dart';
import 'download_service.dart';
import 'install_service.dart';
import 'installed_apps_service.dart';
import 'local_install_registry.dart';
import 'patch_service.dart';

/// 安装任务阶段。
enum InstallPhase {
  /// 在队列里等待，尚未开始下载。
  queued,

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

  /// 是否在队列里排队（按钮显示「排队中」且不可点）。
  bool get pending => phase == InstallPhase.queued;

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

/// 串行更新队列里的一步：一个待下载并安装的应用。
class InstallQueueEntry {
  /// 创建队列条目。
  const InstallQueueEntry({
    required this.key,
    required this.name,
    required this.loadRelease,
    this.slug,
    this.packageName,
    this.iconUrl,
    this.fileKey,
    this.expectedVersionCode = 0,
    this.versionName = '',
    this.isSelf = false,
  });

  /// 任务键，通常为包名。
  final String key;

  /// 应用名称。
  final String name;

  /// 应用访问标识。
  final String? slug;

  /// 包名，缺失时无法判断安装是否完成。
  final String? packageName;

  /// 图标地址，安装成功后写入本地记录。
  final String? iconUrl;

  /// 本地续传标识。
  final String? fileKey;

  /// 目标版本号：队列靠它判断「装的是不是新版本」，只看包是否存在会把旧版本当成装好。
  final int expectedVersionCode;

  /// 目标版本名，用于完成记录展示。
  final String versionName;

  /// 是否为商店自身：永远排在最后，避免自更新替换进程打断队列。
  final bool isSelf;

  /// 换取带签名的版本信息。
  final Future<ReleaseInfo> Function() loadRelease;
}

/// 串行队列进度，用于「全部更新」按钮的计数文案。
typedef InstallQueueState = ({int index, int total});

/// 下载安装任务中心：把原来「跳转下载页」的流程搬到后台，由按钮直接展示进度。
///
/// 每个应用一条任务，按任务键（包名 / slug）独立订阅，列表里只重建对应的按钮。
/// 下载、增量补丁、校验、未知来源授权与安装上报的逻辑与原下载页一致。
class InstallTaskService with WidgetsBindingObserver {
  InstallTaskService._() {
    WidgetsBinding.instance.addObserver(this);
    // 安装完成后立刻把按钮切成「打开」，不必等下一次前台刷新
    InstalledAppsService.instance.packages.addListener(_clearInstalledTasks);
    // 恢复上次已完整下载的包，取消系统安装后仍可显示「安装」
    unawaited(DownloadService.instance.scanCompleted());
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

  /// 串行队列进度；为空表示没有队列在跑。
  final ValueNotifier<InstallQueueState?> queue =
      ValueNotifier<InstallQueueState?>(null);

  /// 队列是否被用户停止。
  bool _queueStopped = false;

  /// 最近一次拉起安装器的时间。
  DateTime? _installerAt;

  /// 最近一次回到前台的时间，用于判断安装是否被取消。
  DateTime? _resumedAt;

  /// 订阅某个应用的任务状态；没有任务时值为 null。
  ValueListenable<InstallTask?> watch(String key) =>
      _watchers.putIfAbsent(key, () => ValueNotifier<InstallTask?>(null));

  /// 读取某个应用的当前任务。
  InstallTask? taskOf(String key) => _watchers[key]?.value;

  /// 该应用是否正在下载或安装。
  bool isBusy(String key) => taskOf(key)?.busy ?? false;

  /// 该应用是否在等待安装授权。
  bool needsPermission(String key) =>
      taskOf(key)?.phase == InstallPhase.needPermission;

  /// 是否有串行更新队列在跑。
  bool get queueRunning => queue.value != null;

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
    await _run(
      _Job(
        key: key,
        name: name,
        slug: slug,
        packageName: packageName,
        iconUrl: iconUrl,
        fileKey: fileKey,
        loadRelease: loadRelease,
      ),
    );
  }

  /// 安装已完整下载的安装包：跳过下载与增量补丁，直接调起系统安装程序。
  ///
  /// 用于「下载完成后取消了系统安装，返回更新页再次点击」的场景：
  /// 本地包已通过 SHA-256 校验，直接复用，避免重复下载。
  /// 本地包已被清理时自动回退到正常下载流程。
  Future<void> installCached({
    required String key,
    required String name,
    required ReleaseInfo release,
    required String fileKey,
    String? slug,
    String? packageName,
    String? iconUrl,
  }) async {
    if (isBusy(key)) return;

    final cached = await _findCompletedApk(fileKey);
    if (cached == null) {
      await start(
        key: key,
        name: name,
        slug: slug,
        packageName: packageName,
        iconUrl: iconUrl,
        fileKey: fileKey,
        loadRelease: () async => release,
      );
      return;
    }

    _timers.remove(key)?.cancel();
    _jobs[key] = _Job(
      key: key,
      name: name,
      slug: slug,
      packageName: packageName,
      iconUrl: iconUrl,
      fileKey: fileKey,
      loadRelease: () async => release,
    );
    _emit(
      key,
      InstallTask(key: key, name: name, phase: InstallPhase.installing),
    );
    try {
      await _install(key, cached.path, release);
    } catch (error) {
      _fail(key, _friendlyError(error));
    }
  }

  /// 查找已完整下载并通过校验的安装包。
  ///
  /// [fileKey] 命中下载完成标记且文件仍存在时返回该文件，否则返回 null。
  Future<File?> _findCompletedApk(String fileKey) async {
    if (!DownloadService.instance.isCompleted(fileKey)) return null;
    final dir = await DownloadService.instance.ensureDownloadsDir();
    final file = File(
      '${dir.path}/${DownloadService.sanitizeKey(fileKey)}.apk',
    );
    // 文件可能在 exists 与 length 之间被并发安装/清理收走，按未命中处理
    try {
      if (!await file.exists() || await file.length() <= 0) return null;
    } catch (_) {
      return null;
    }
    return file;
  }

  /// 真正执行一次下载安装。
  ///
  /// 队列里直接调用它，绕开 `isBusy` 早退：上一项残留的任务状态不该让队列停住。
  Future<void> _run(_Job job) async {
    final key = job.key;
    _timers.remove(key)?.cancel();
    _jobs[key] = job;

    final token = CancelToken();
    _tokens[key] = token;
    _emit(
      key,
      InstallTask(key: key, name: job.name, phase: InstallPhase.preparing),
    );

    try {
      final release = await job.loadRelease();
      if (release.downloadUrl.isEmpty) {
        throw const ApiException('该版本暂无下载地址');
      }
      final localKey =
          job.fileKey ?? '${job.slug ?? key}-${release.versionCode}';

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

      // 目标版本已完整下载并校验过：直接复用，跳过增量补丁与重复下载
      File? file = await _findCompletedApk(localKey);
      if (token.isCancelled) return;

      // 已装旧版且本地留包时优先走增量补丁，失败自动回退全量
      file ??= await _tryPatch(job, release, localKey, token);
      if (token.isCancelled) return;

      // 增量补丁重建出的全量包不走 download，这里补写完成标记：
      // 安装器被取消后返回更新页，按钮直接显示「安装」，不会重新下载。
      if (file != null && !DownloadService.instance.isCompleted(localKey)) {
        await DownloadService.instance.markCompleted(localKey);
      }

      if (file == null) {
        _emit(
          key,
          InstallTask(
            key: key,
            name: job.name,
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
          refreshUrl: () async => (await job.loadRelease()).downloadUrl,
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
      // 清理放在 _install 里：授权后恢复的那条路径也要清，不能只在首次下载后清。
      await _install(key, file.path, release);
    } on ApiException catch (error) {
      if (token.isCancelled) return;
      _fail(key, error.message);
    } catch (error) {
      if (token.isCancelled) return;
      _fail(key, _friendlyError(error));
    } finally {
      _tokens.remove(key);
    }
  }

  /// 把底层异常转换成可读提示，避免把 `OS Error: errno = 2` 直接抛给用户。
  ///
  /// @param error 原始异常
  /// @return 用于界面展示的错误文案
  String _friendlyError(Object error) {
    if (error is FileSystemException) {
      return '安装包缓存已被清理，请重试';
    }
    return error.toString().replaceFirst('Exception: ', '');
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
  void cancel(String key) {
    _tokens.remove(key)?.cancel('用户取消');
    _pendingPaths.remove(key);
    _pendingReleases.remove(key);
    _timers.remove(key)?.cancel();
    _emit(key, null);
    showAppMessage('已取消下载');
  }

  /// 串行更新队列：一个下载完、装完，再开始下一个。
  ///
  /// 不做并行下载——多个安装包同时下载会抢带宽，用户也看不清哪个在装。
  /// 每个应用先下载并拉起安装器，等系统真正装好（或判定取消）再进入下一个；
  /// 商店自身永远排在最后，避免自更新替换进程打断剩余任务。
  Future<void> startQueue(List<InstallQueueEntry> entries) async {
    if (queueRunning || entries.isEmpty) return;

    final ordered = <InstallQueueEntry>[
      ...entries.where((entry) => !entry.isSelf),
      ...entries.where((entry) => entry.isSelf),
    ];

    _queueStopped = false;
    queue.value = (index: 0, total: ordered.length);

    // 先把所有条目置为排队，列表上能立刻看到「排队中」
    for (final entry in ordered) {
      _emit(
        entry.key,
        InstallTask(
          key: entry.key,
          name: entry.name,
          phase: InstallPhase.queued,
        ),
      );
    }

    try {
      for (var i = 0; i < ordered.length; i++) {
        if (_queueStopped) break;
        final entry = ordered[i];
        queue.value = (index: i + 1, total: ordered.length);
        debugPrint('[Queue] ${i + 1}/${ordered.length} 开始 ${entry.key}');

        try {
          // 清掉上一轮可能残留的状态，保证这一项一定真正跑起来
          _emit(entry.key, null);
          await _run(
            _Job(
              key: entry.key,
              name: entry.name,
              slug: entry.slug,
              packageName: entry.packageName,
              iconUrl: entry.iconUrl,
              fileKey: entry.fileKey,
              loadRelease: entry.loadRelease,
            ),
          );
        } catch (error) {
          // 单项异常不打断队列，继续下一项
          debugPrint('[Queue] ${entry.key} 异常：$error');
          _fail(entry.key, _friendlyError(error));
        }

        debugPrint('[Queue] ${entry.key} 阶段=${taskOf(entry.key)?.phase}');

        if (_queueStopped) break;
        final task = taskOf(entry.key);
        // 下载失败或等待授权：跳过这一项，别把整条队列卡死
        if (task == null ||
            task.phase == InstallPhase.failed ||
            task.phase == InstallPhase.needPermission) {
          continue;
        }
        await _awaitInstalled(entry);
      }
    } finally {
      // 收尾：清掉仍停在排队/完成的条目，按钮回到「更新」或「打开」
      for (final entry in ordered) {
        final task = taskOf(entry.key);
        if (task == null) continue;
        if (task.phase == InstallPhase.queued ||
            task.phase == InstallPhase.done) {
          _emit(entry.key, null);
        }
      }
      queue.value = null;
    }
  }

  /// 停止串行队列：正在下载的那一项也会被取消。
  void stopQueue() {
    if (!queueRunning) return;
    _queueStopped = true;
    for (final key in _tokens.keys.toList(growable: false)) {
      _tokens.remove(key)?.cancel('队列已停止');
    }
    for (final watcher in _watchers.values) {
      final task = watcher.value;
      if (task == null) continue;
      if (task.phase == InstallPhase.queued ||
          task.phase == InstallPhase.downloading ||
          task.phase == InstallPhase.preparing) {
        watcher.value = null;
      }
    }
    queue.value = null;
    showAppMessage('已停止更新队列');
  }

  /// 等待系统真正装好这一项，再进入下一个。
  ///
  /// 用户在安装器上点取消时，回到前台 8 秒后仍查不到安装记录就判定为放弃，
  /// 继续下一项；最长等待 3 分钟，避免异常场景把队列挂住。
  Future<void> _awaitInstalled(InstallQueueEntry entry) async {
    final packageName = entry.packageName;
    if (packageName == null || packageName.isEmpty) return;

    final deadline = DateTime.now().add(const Duration(minutes: 3));
    while (DateTime.now().isBefore(deadline)) {
      if (_queueStopped) return;
      final installed = await InstallService.instance.installedVersionCodes([
        packageName,
      ]);
      final currentCode = installed[packageName] ?? 0;
      if (currentCode >= entry.expectedVersionCode) {
        debugPrint('[Queue] $packageName 已更新到 $currentCode，进入下一项');
        await InstalledAppsService.instance.markInstalled(packageName);
        // 队列确认装好后再收一遍：覆盖「拉起安装器时清理失败」的边界。
        // 只有明确知道本地文件名时才清，避免误删刚装好的增量基线包。
        if (entry.fileKey != null) {
          await _cleanupDownloads(entry.fileKey);
        }
        _emit(entry.key, null);
        return;
      }
      // 安装器已拉起且已回到前台一段时间还没有安装记录：视为用户取消
      final resumedAt = _resumedAt;
      final installerAt = _installerAt;
      if (resumedAt != null &&
          installerAt != null &&
          resumedAt.isAfter(installerAt) &&
          DateTime.now().difference(resumedAt) > const Duration(seconds: 8)) {
        return;
      }
      await Future<void>.delayed(const Duration(milliseconds: 1200));
    }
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
    _resumedAt = DateTime.now();
    // 从系统安装器返回时重扫一次，确认取消安装后安装包是否还在
    unawaited(DownloadService.instance.scanCompleted());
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

    _installerAt = DateTime.now();
    _resumedAt = null;
    // 按原生能力表依次尝试 Shizuku / Dhizuku / 系统等后端，失败码统一映射
    await InstallService.instance.installApkAuto(path);

    // 安装程序已接手：下载产物不再需要留在私有目录。
    // 只保留刚装完的这一份做增量基线，其余 APK 与所有 .patch 临时文件都清掉。
    final localKey = job.fileKey ?? '${job.slug ?? key}-${release.versionCode}';
    unawaited(_cleanupDownloads(localKey));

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
    // 队列运行时保留「已下载」状态：队列还要等安装结果，此时按钮回到「更新」
    // 会让人以为卡住了，也可能被再点一次而重复下载
    if (!queueRunning) {
      _timers[key] = Timer(const Duration(seconds: 8), () {
        final task = taskOf(key);
        if (task?.phase == InstallPhase.done) _emit(key, null);
      });
    }
  }

  /// 清理下载目录，失败只写日志：清理不该影响已经拉起的安装。
  Future<void> _cleanupDownloads(String? keepKey) async {
    try {
      // 保留刚装的包做增量基线，同时保留其它已下载待安装的包；
      // 只按总容量回收最旧的，避免以前 keep=0 把别的更新包一起删掉。
      final freed = await DownloadService.instance.pruneCache(
        keepKey: keepKey,
        keep: 99,
        maxBytes: 300 * 1024 * 1024,
      );
      if (freed > 0) {
        debugPrint('[Cache] 安装完成，已清理 $freed 字节下载产物');
      }
      // 清理后同步已下载集合，避免按钮继续显示「安装」
      await DownloadService.instance.scanCompleted();
    } catch (error) {
      debugPrint('[Cache] 下载产物清理失败：$error');
    }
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
    _watchers.putIfAbsent(key, () => ValueNotifier<InstallTask?>(null)).value =
        task;
    _syncDownloadNotification();
  }

  /// 上次通知内容签名，内容不变时不重复刷新通知栏。
  String? _lastNotificationSignature;

  /// 把当前进行中的任务汇总成一条常驻通知，空闲时移除。
  ///
  /// 下载与安装共用一条通知：下载中显示百分比，安装中提示等待系统安装；
  /// 内容未变化时跳过刷新，避免每个数据块都触发跨端调用。
  void _syncDownloadNotification() {
    var downloading = 0;
    var installing = 0;
    var queued = 0;
    var received = 0;
    var total = 0;
    var indeterminate = false;
    String? current;

    for (final notifier in _watchers.values) {
      final task = notifier.value;
      if (task == null) continue;
      switch (task.phase) {
        case InstallPhase.downloading:
          downloading++;
          current ??= task.name;
          received += task.received;
          if (task.total > 0) {
            total += task.total;
          } else {
            indeterminate = true;
          }
        case InstallPhase.preparing:
          downloading++;
          current ??= task.name;
          indeterminate = true;
        case InstallPhase.installing:
          installing++;
          current ??= task.name;
        case InstallPhase.queued:
          queued++;
        case InstallPhase.needPermission:
        case InstallPhase.done:
        case InstallPhase.failed:
          break;
      }
    }

    if (downloading == 0 && installing == 0 && queued == 0) {
      if (_lastNotificationSignature != null) {
        _lastNotificationSignature = null;
        DownloadNotificationService.instance.clear();
      }
      return;
    }

    final progress = indeterminate || total <= 0
        ? -1
        : (received * 100 ~/ total).clamp(0, 100).toInt();

    final String title;
    if (downloading > 0) {
      title = downloading > 1
          ? '正在下载 $downloading 个应用'
          : '正在下载 ${current ?? '应用'}';
    } else if (installing > 0) {
      title = installing > 1
          ? '正在安装 $installing 个应用'
          : '正在安装 ${current ?? '应用'}';
    } else {
      title = '等待下载';
    }

    final String text;
    if (downloading > 0) {
      if (progress < 0) {
        text = '正在连接服务器';
      } else {
        text = downloading > 1 ? '${current ?? '应用'} · $progress%' : '$progress%';
      }
    } else if (installing > 0) {
      text = '等待系统安装';
    } else {
      text = '即将开始';
    }

    final signature = '$title|$text|$progress';
    if (signature == _lastNotificationSignature) return;
    _lastNotificationSignature = signature;
    DownloadNotificationService.instance.show(
      title: title,
      text: text,
      progress: progress,
    );
  }
}
