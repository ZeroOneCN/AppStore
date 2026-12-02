import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/formatters.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/analytics_service.dart';
import '../../services/download_service.dart';
import '../../services/install_service.dart';
import '../../services/local_install_registry.dart';
import '../../services/patch_service.dart';

/// 下载并安装页面：展示进度、校验结果与未知来源授权引导。
class DownloadInstallPage extends StatefulWidget {
  /// 创建下载安装页。
  const DownloadInstallPage({
    super.key,
    required this.appName,
    required this.fileKey,
    required this.loadRelease,
    this.packageName,
    this.iconUrl,
    this.slug,
  });

  /// 应用名称，用于标题与提示。
  final String appName;

  /// 目标应用包名，用于安装上报与本地安装记录；未知时为空。
  final String? packageName;

  /// 应用图标地址，安装成功后写入本地记录用于更新列表展示。
  final String? iconUrl;

  /// 应用访问标识，安装成功后写入本地记录。
  final String? slug;

  /// 本地文件名标识，同一标识支持断点续传。
  final String fileKey;

  /// 加载最新版本信息，调用时可获取新的签名下载地址。
  final Future<ReleaseInfo> Function() loadRelease;

  @override
  State<DownloadInstallPage> createState() => _DownloadInstallPageState();
}

/// 页面阶段。
enum _Phase { downloading, verified, needPermission, error }

class _DownloadInstallPageState extends State<DownloadInstallPage> {
  _Phase _phase = _Phase.downloading;
  CancelToken? _cancelToken;
  int _received = 0;
  int _total = 0;
  String? _error;
  String? _filePath;
  bool _installing = false;
  ReleaseInfo? _release;

  /// 本次是否走增量补丁构建（界面文案与进度含义随之变化）。
  bool _incremental = false;

  /// 本地已存在的半成品字节数，用于续传时展示真实起点。
  int _cachedBytes = 0;

  /// 本次下载是否从断点继续。
  bool _resumed = false;

  @override
  void initState() {
    super.initState();
    _start();
  }

  @override
  void dispose() {
    _cancelToken?.cancel('页面已关闭');
    super.dispose();
  }

  /// 执行下载与校验流程。
  Future<void> _start() async {
    final token = CancelToken();
    _cancelToken = token;
    setState(() {
      _phase = _Phase.downloading;
      _received = 0;
      _total = 0;
      _error = null;
      _incremental = false;
      _cachedBytes = 0;
      _resumed = false;
    });

    try {
      final release = await widget.loadRelease();
      _release = release;
      if (!mounted) return;
      if (release.downloadUrl.isEmpty) {
        throw const ApiException('该版本暂无下载地址');
      }

      // 续传前先读取本地半成品大小，让界面一开始就显示真实进度而不是 0
      final cached = await DownloadService.instance.cachedBytes(widget.fileKey);
      if (!mounted) return;
      if (cached > 0 && (release.fileSize <= 0 || cached < release.fileSize)) {
        _cachedBytes = cached;
        setState(() {
          _resumed = true;
          _received = cached;
          _total = release.fileSize > 0 ? release.fileSize : cached;
        });
      }

      // 已安装旧版本且本地留存旧安装包时，先尝试差异补丁，失败回退全量下载
      final patched = await _tryApplyPatch(release, token);
      if (!mounted || token.isCancelled) return;
      if (patched != null) {
        _filePath = patched.path;
        await _install();
        return;
      }
      _restoreResumeState(release);

      final file = await DownloadService.instance.download(
        url: release.downloadUrl,
        fileKey: widget.fileKey,
        expectedSize: release.fileSize,
        expectedSha256: release.sha256,
        cancelToken: token,
        // 断网或链接过期自动重试时重新换取签名地址，本地半成品继续续传
        refreshUrl: () async => (await widget.loadRelease()).downloadUrl,
        onProgress: (received, total) {
          if (!mounted) return;
          setState(() {
            _incremental = false;
            // 任一来源给出的总量小于已下载时，回退到版本信息里的完整大小
            final nextTotal = total > 0 ? total : release.fileSize;
            _received = received;
            _total = nextTotal > 0 && received > nextTotal && release.fileSize > nextTotal
                ? release.fileSize
                : nextTotal;
          });
        },
      );

      if (!mounted || token.isCancelled) return;
      _filePath = file.path;
      await _install();
    } on ApiException catch (error) {
      if (!mounted || token.isCancelled) return;
      setState(() {
        _phase = _Phase.error;
        _error = error.message;
      });
    } catch (error) {
      if (!mounted || token.isCancelled) return;
      setState(() {
        _phase = _Phase.error;
        _error = error.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  /// 增量更新未命中时恢复断点续传的进度展示。
  ///
  /// 补丁流程会把进度切到补丁体积，回退全量下载时需要还原为「已下载 / 完整大小」。
  void _restoreResumeState(ReleaseInfo release) {
    if (!mounted) return;
    if (_cachedBytes <= 0) {
      // 没有半成品时清掉补丁阶段留下的进度，交给全量下载重新上报
      setState(() {
        _resumed = false;
        _received = 0;
        _total = 0;
      });
      return;
    }
    setState(() {
      _resumed = true;
      _incremental = false;
      _received = _cachedBytes;
      _total = release.fileSize > 0 ? release.fileSize : _cachedBytes;
    });
  }

  /// 已安装旧版本时尝试用增量补丁重建目标安装包。
  ///
  /// 返回重建并校验通过的文件；未安装、未命中补丁或任一环节异常时返回 `null`，
  /// 由调用方回退到全量下载。
  Future<File?> _tryApplyPatch(ReleaseInfo release, CancelToken token) async {
    final packageName = widget.packageName;
    if (packageName == null || packageName.isEmpty) return null;

    try {
      final installed = await InstallService.instance.installedVersionCodes([packageName]);
      final installedCode = installed[packageName];
      if (installedCode == null || installedCode >= release.versionCode) return null;

      final patched = await PatchService.instance.tryApplyIncremental(
        release: release,
        fileKey: widget.fileKey,
        installedVersionCode: installedCode,
        packageName: packageName,
        slug: widget.slug,
        loadInfo: () => AppRepository.instance.patchInfo(release.id, installedCode),
        onPatchStart: (size) {
          if (!mounted) return;
          setState(() {
            _incremental = true;
            _resumed = false;
            _received = 0;
            _total = size;
          });
        },
        onProgress: (received, total) {
          if (!mounted) return;
          setState(() {
            _received = received;
            _total = total > 0 ? total : _total;
          });
        },
        cancelToken: token,
      );

      if (patched == null && mounted) {
        setState(() => _incremental = false);
      }
      return patched;
    } catch (_) {
      // 增量更新任何异常都静默回退，不打断用户安装
      if (mounted) setState(() => _incremental = false);
      return null;
    }
  }

  /// 检查未知来源权限并调起系统安装程序。
  Future<void> _install() async {
    final path = _filePath;
    if (path == null) return;

    setState(() => _phase = _Phase.verified);
    final allowed = await InstallService.instance.canInstallPackages();
    if (!mounted) return;

    if (!allowed) {
      setState(() => _phase = _Phase.needPermission);
      return;
    }

    setState(() => _installing = true);
    try {
      final release = _release;
      final packageName = widget.packageName ?? '';
      // 安装前判断目标包是否已存在，用于区分首次安装与更新安装
      var isUpdate = false;
      if (packageName.isNotEmpty) {
        final installed = await InstallService.instance.installedVersionCodes([packageName]);
        isUpdate = installed.containsKey(packageName);
      }

      final launched = await InstallService.instance.installApk(path);
      if (launched && release != null && packageName.isNotEmpty) {
        // 写入待上报队列，下次启动确认安装成功后上报，避免中止安装造成高估
        await AnalyticsService.instance.recordPendingInstall(
          packageName: packageName,
          versionCode: release.versionCode,
          isUpdate: isUpdate,
        );
        // 记录从本仓库安装过的包名，私有应用也能参与后续更新检测
        await LocalInstallRegistry.instance.remember(
          packageName: packageName,
          name: widget.appName,
          iconUrl: widget.iconUrl,
          slug: widget.slug,
        );
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _phase = _Phase.error;
        _error = error.toString().replaceFirst('Exception: ', '');
      });
    } finally {
      if (mounted) setState(() => _installing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: Text('下载 ${widget.appName}')),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      color: theme.colorScheme.primary.withValues(alpha: 0.1),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      Icons.system_update_rounded,
                      size: 34,
                      color: theme.colorScheme.primary,
                    ),
                  ),
                  const SizedBox(height: 16),
                  ..._buildBody(context),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// 按当前阶段构建主体内容。
  List<Widget> _buildBody(BuildContext context) {
    final theme = Theme.of(context);

    switch (_phase) {
      case _Phase.downloading:
        // 展示层再夹一次，避免续传边界上出现「已下载大于总大小」的观感
        final shownReceived = _total > 0 && _received > _total ? _total : _received;
        final fraction = _total > 0
            ? (shownReceived / _total).clamp(0.0, 1.0)
            : null;
        return [
          Text(
            _incremental
                ? '正在增量更新 ${widget.appName}'
                : _resumed
                ? '正在继续下载 ${widget.appName}'
                : '正在下载 ${widget.appName}',
            style: theme.textTheme.titleMedium,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 16),
          LinearProgressIndicator(value: fraction),
          const SizedBox(height: 10),
          Text(
            '${formatPercent(shownReceived, _total)} · ${formatBytes(shownReceived)} / ${formatBytes(_total)}',
            style: theme.textTheme.bodyMedium,
            textAlign: TextAlign.center,
          ),
          if (_resumed && !_incremental) ...[
            const SizedBox(height: 6),
            Text(
              '已从 ${formatBytes(_cachedBytes)} 处断点续传，进度按完整安装包计算',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.primary,
              ),
              textAlign: TextAlign.center,
            ),
          ],
          const SizedBox(height: 6),
          Text(
            _incremental
                ? '仅下载差异补丁，与本地旧版本合并后自动校验 SHA-256'
                : '支持断点续传，断网或链接过期会自动续传并重新校验 SHA-256',
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.outline,
            ),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 20),
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('取消下载'),
          ),
        ];

      case _Phase.verified:
        return [
          Text(
            _installing ? '正在打开安装程序…' : '安装包已下载并通过 SHA-256 校验',
            style: theme.textTheme.titleMedium,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 16),
          const CircularProgressIndicator(),
        ];

      case _Phase.needPermission:
        return [
          Text(
            '需要允许安装未知应用',
            style: theme.textTheme.titleMedium,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 8),
          Text(
            '安装包已下载并通过校验，请在系统设置中允许本应用安装应用，然后返回重试。',
            style: theme.textTheme.bodyMedium,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: () => InstallService.instance.openInstallSettings(),
            child: const Text('去授权'),
          ),
          const SizedBox(height: 8),
          OutlinedButton(onPressed: _install, child: const Text('我已授权，继续安装')),
        ];

      case _Phase.error:
        return [
          Text(
            '下载失败',
            style: theme.textTheme.titleMedium,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 8),
          Text(
            _error ?? '未知错误',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.error,
            ),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 20),
          FilledButton(onPressed: _start, child: const Text('重试')),
        ];
    }
  }
}
