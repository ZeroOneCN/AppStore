import 'dart:async';

import 'package:flutter/material.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../../core/app_config.dart';
import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../data/app_repository.dart';
import '../../services/download_service.dart';
import '../../services/install_failure.dart';
import '../../services/install_service.dart';
import '../../services/installed_apps_service.dart';
import '../../services/release_channel.dart';
import '../../services/source_capabilities.dart';
import '../../services/update_scanner.dart';
import '../widgets/brand_mark.dart';
import '../widgets/page_title.dart';

/// 我的页：品牌 profile 卡、三格统计与设置分组卡。
///
/// Logo 从导航与页头撤回后，只在这一页出现；设置项保持单行 + 右侧 chevron，
/// 具体表单收进底部弹窗，避免把设置页堆成一列卡片。
class MinePage extends StatefulWidget {
  /// 创建我的页。
  const MinePage({super.key, required this.onOpenUpdates});

  /// 切换到「更新」标签的回调。
  final VoidCallback onOpenUpdates;

  @override
  State<MinePage> createState() => _MinePageState();
}

class _MinePageState extends State<MinePage> {
  bool? _canInstall;
  PackageInfo? _packageInfo;
  int? _storeCount;

  /// 安装包缓存占用字节数，未读取完成时为空。
  int? _cacheBytes;

  @override
  void initState() {
    super.initState();
    _loadMeta();
    unawaited(
      ReleaseChannelService.instance.ensureLoaded().then((_) {
        if (mounted) setState(() {});
      }),
    );
  }

  /// 读取应用版本、安装权限、缓存占用与仓库应用总数。
  Future<void> _loadMeta() async {
    unawaited(_loadCacheSize());

    try {
      final info = await PackageInfo.fromPlatform();
      final allowed = await InstallService.instance.canInstallPackages();
      if (!mounted) return;
      setState(() {
        _packageInfo = info;
        _canInstall = allowed;
      });
    } catch (_) {
      // 读取失败时保持占位状态，不影响其他功能
    }

    try {
      final apps = await AppRepository.instance.listApps();
      if (!mounted) return;
      setState(() => _storeCount = apps.length);
    } catch (_) {
      // 服务端不可达时不展示上架数量
    }
  }

  /// 读取安装包缓存占用。
  Future<void> _loadCacheSize() async {
    try {
      final bytes = await DownloadService.instance.cacheSize();
      if (!mounted) return;
      setState(() => _cacheBytes = bytes);
    } catch (_) {
      // 读取失败时保留占位
    }
  }

  /// 清理安装包缓存：保留最近一个安装包供增量更新使用。
  Future<void> _clearCache() async {
    final bytes = _cacheBytes ?? 0;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('清理安装包缓存'),
        content: Text(
          bytes <= 0
              ? '当前没有可清理的安装包。'
              : '将删除全部安装包与增量补丁临时文件，释放约 ${formatBytes(bytes)}。'
                    '清理后下次更新会重新下载完整安装包。',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('取消'),
          ),
          FilledButton(
            onPressed: bytes <= 0
                ? null
                : () => Navigator.of(dialogContext).pop(true),
            child: const Text('清理'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    final freed = await DownloadService.instance.pruneCache(keep: 0);
    await _loadCacheSize();
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text('已释放 ${formatBytes(freed)}')));
  }

  /// 切换测试版更新通道，切换后立即重扫让角标与更新列表同步。
  ///
  /// 服务端 beta 通道无可用版本时会自动回落 stable，因此开启测试版
  /// 不会漏掉正式更新；扫描失败不影响已保存的通道选择。
  Future<void> _toggleBetaChannel() async {
    final enabled = !ReleaseChannelService.instance.isBeta;
    await ReleaseChannelService.instance.setBeta(enabled);
    if (!mounted) return;
    setState(() {});
    try {
      await UpdateScanner.instance.scan(force: true);
    } catch (_) {
      // 网络不可用时保持原列表，下次回到更新页会重新扫描
    }
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(enabled ? '已开启测试版更新' : '已切换回正式版更新'),
      ),
    );
  }

  /// 跳转系统「安装未知应用」授权页，返回后刷新权限状态。
  Future<void> _openInstallSettings() async {
    await InstallService.instance.openInstallSettings();
    await Future<void>.delayed(const Duration(milliseconds: 600));
    final allowed = await InstallService.instance.canInstallPackages();
    if (!mounted) return;
    setState(() => _canInstall = allowed);
  }

  /// 使用系统浏览器打开商店网页版。
  Future<void> _openWebStore() async {
    final opened = await InstallService.instance.openUrl(
      AppConfig.instance.baseUrl,
    );
    if (!mounted) return;
    if (!opened) {
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('无法打开浏览器')));
    }
  }

  /// 打开来源与服务器设置弹窗。
  /// 打开关于弹窗：版本与浏览器入口。
  Future<void> _openAboutSheet() async {
    final info = _packageInfo;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) => Padding(
        padding: const EdgeInsets.fromLTRB(pageInset, 0, pageInset, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '关于应用仓库',
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w600,
                letterSpacing: -0.34,
                color: scheme.onSurface,
              ),
            ),
            const SizedBox(height: 12),
            _InfoRow(
              label: '版本',
              value: info == null
                  ? '—'
                  : 'v${info.version}（${info.buildNumber}）',
            ),
            _InfoRow(
              label: '已上架',
              value: _storeCount == null ? '—' : '$_storeCount 款应用',
            ),
            const SizedBox(height: 14),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: _openWebStore,
                icon: const Icon(Icons.public_rounded),
                label: const Text('在浏览器中打开商店'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// 打开「下载与安装能力」弹窗：展示当前设备的能力位与回退策略。
  ///
  /// 能力位来自原生安装后端探测；分段下载、断点续传、增量补丁与校验
  /// 由客户端固定提供，失败时按回退链降级。
  Future<void> _openCapabilitiesSheet() async {
    final caps = await SourceCapabilities.probe();
    if (!mounted) return;
    final scheme = Theme.of(context).colorScheme;
    final silent = caps.silentBackendLabel;

    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) => Padding(
        padding: const EdgeInsets.fromLTRB(pageInset, 0, pageInset, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '下载与安装能力',
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w600,
                letterSpacing: -0.34,
                color: scheme.onSurface,
              ),
            ),
            const SizedBox(height: 12),
            _InfoRow(
              label: '分段并发下载',
              value: caps.segmentedDownload ? '已启用' : '未启用',
            ),
            _InfoRow(
              label: '断点续传',
              value: caps.resumeDownload ? '已启用' : '未启用',
            ),
            _InfoRow(
              label: '增量更新',
              value: caps.incrementalPatch ? '已启用' : '未启用',
            ),
            _InfoRow(
              label: 'SHA-256 校验',
              value: caps.sha256Verify ? '已启用' : '未启用',
            ),
            _InfoRow(
              label: '进度通知',
              value: caps.notifications ? '已启用' : '未启用',
            ),
            _InfoRow(
              label: '静默安装',
              value: silent == null ? '未启用（回退系统安装）' : '已启用（$silent）',
            ),
            _InfoRow(
              label: '安装后端',
              value: caps.installBackends.map(_backendName).join(' → '),
            ),
            const SizedBox(height: 10),
            Text(
              '下载链路自动回退：分段失败转单连接，高级安装后端不可用时转系统安装。',
              style: TextStyle(fontSize: 11, height: 1.45, color: scheme.outline),
            ),
          ],
        ),
      ),
    );
  }

  /// 安装后端的中文名称。
  String _backendName(InstallerBackend backend) {
    switch (backend) {
      case InstallerBackend.standard:
        return '系统';
      case InstallerBackend.system:
        return '系统安装器';
      case InstallerBackend.thirdParty:
        return '第三方安装器';
      case InstallerBackend.root:
        return 'Root';
      case InstallerBackend.shizuku:
        return 'Shizuku';
      case InstallerBackend.dhizuku:
        return 'Dhizuku';
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final info = _packageInfo;

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: EdgeInsets.fromLTRB(
            pageInset,
            6,
            pageInset,
            bottomNavInset(context),
          ),
          children: [
            const PageTitle(text: '我的'),
            const SizedBox(height: 14),
            _ProfileCard(info: info),
            const SizedBox(height: 9),
            _StatsRow(storeCount: _storeCount),
            const SizedBox(height: 14),
            _SettingsCard(
              rows: [
                (
                  label: '安装与更新',
                  value: _canInstall == true ? '已授权' : '去授权',
                  onTap: _openInstallSettings,
                ),
                (
                  label: '应用更新',
                  value: '${UpdateScanner.updateCount.value} 个可更新',
                  onTap: widget.onOpenUpdates,
                ),
                (
                  label: '更新通道',
                  value: ReleaseChannelService.instance.isBeta ? '测试版' : '正式版',
                  onTap: _toggleBetaChannel,
                ),
                (
                  label: '下载与安装能力',
                  value: '查看',
                  onTap: _openCapabilitiesSheet,
                ),
                (
                  label: '安装包缓存',
                  value: _cacheBytes == null ? '—' : formatBytes(_cacheBytes!),
                  onTap: _clearCache,
                ),
                (
                  label: '关于应用仓库',
                  value: info == null
                      ? '—'
                      : 'v${info.version}（${info.buildNumber}）',
                  onTap: _openAboutSheet,
                ),
              ],
            ),
            const SizedBox(height: 14),
            Center(
              child: Text(
                '下载的安装包来自自建商店服务端，安装前校验 SHA-256',
                style: TextStyle(fontSize: 10.5, color: scheme.outline),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// profile 卡：品牌 Logo 头像、名称与一句话状态。
class _ProfileCard extends StatelessWidget {
  const _ProfileCard({required this.info});

  /// 应用版本信息，未读取完成时为空。
  final PackageInfo? info;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final version = info == null
        ? '版本读取中…'
        : 'v${info!.version}（${info!.buildNumber}）';

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: ValueListenableBuilder<Map<String, int>>(
        valueListenable: InstalledAppsService.instance.versions,
        builder: (context, versions, _) {
          return Row(
            children: [
              ClipOval(
                child: Container(
                  width: 46,
                  height: 46,
                  color: scheme.onSurface.withValues(alpha: 0.05),
                  alignment: Alignment.center,
                  child: const BrandMark(size: 32),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '本机用户',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        letterSpacing: -0.14,
                        color: scheme.onSurface,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '已安装 ${versions.length} 个应用 · $version',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 11, color: scheme.outline),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

/// 三格统计：已安装、可更新与已上架。
class _StatsRow extends StatelessWidget {
  const _StatsRow({required this.storeCount});

  /// 仓库上架的应用总数，未知时为空。
  final int? storeCount;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<Map<String, int>>(
      valueListenable: InstalledAppsService.instance.versions,
      builder: (context, versions, _) {
        return ValueListenableBuilder<int>(
          valueListenable: UpdateScanner.updateCount,
          builder: (context, updates, _) {
            return Row(
              children: [
                _StatCell(value: '${versions.length}', label: '已安装'),
                const SizedBox(width: 9),
                _StatCell(value: '$updates', label: '可更新'),
                const SizedBox(width: 9),
                _StatCell(
                  value: storeCount == null ? '—' : '$storeCount',
                  label: '已上架',
                ),
              ],
            );
          },
        );
      },
    );
  }
}

/// 单格统计：数值 16、标签 10 ink-3。
class _StatCell extends StatelessWidget {
  const _StatCell({required this.value, required this.label});

  /// 数值文案。
  final String value;

  /// 标签文案。
  final String label;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;

    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 11),
        decoration: BoxDecoration(
          color: scheme.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: scheme.outlineVariant),
        ),
        child: Column(
          children: [
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                letterSpacing: -0.32,
                color: scheme.onSurface,
              ),
            ),
            const SizedBox(height: 1),
            Text(label, style: TextStyle(fontSize: 10, color: scheme.outline)),
          ],
        ),
      ),
    );
  }
}

/// 设置分组卡：单行设置项，行间发丝线，右侧取值与 chevron。
class _SettingsCard extends StatelessWidget {
  const _SettingsCard({required this.rows});

  /// 设置项：文案、右侧取值与点击回调。
  final List<({String label, String value, VoidCallback onTap})> rows;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;

    return Container(
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (var i = 0; i < rows.length; i++) ...[
            InkWell(
              onTap: rows[i].onTap,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(13, 11, 11, 11),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        rows[i].label,
                        style: TextStyle(
                          fontSize: 12.5,
                          letterSpacing: -0.1,
                          color: scheme.onSurface,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Flexible(
                      child: Text(
                        rows[i].value,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        textAlign: TextAlign.right,
                        style: TextStyle(fontSize: 11.5, color: scheme.outline),
                      ),
                    ),
                    Icon(
                      Icons.chevron_right_rounded,
                      size: 18,
                      color: scheme.outline,
                    ),
                  ],
                ),
              ),
            ),
            if (i != rows.length - 1)
              Container(
                height: 1,
                margin: const EdgeInsets.only(left: 13),
                color: scheme.outlineVariant,
              ),
          ],
        ],
      ),
    );
  }
}

/// 左标签右取值的单行信息。
class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 76,
            child: Text(
              label,
              style: TextStyle(fontSize: 12, color: scheme.outline),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: TextStyle(fontSize: 12, color: scheme.onSurface),
            ),
          ),
        ],
      ),
    );
  }
}
