import 'dart:async';

import 'package:flutter/material.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../../core/app_config.dart';
import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../core/glass.dart';
import '../../data/app_repository.dart';
import '../../services/device_name_service.dart';
import '../../services/download_service.dart';
import '../../services/install_service.dart';
import '../../services/installed_apps_service.dart';
import '../../services/update_scanner.dart';
import '../widgets/brand_mark.dart';
import '../widgets/glass_kit.dart';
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

  /// 应用私有数据目录总占用字节数，与系统 /data/data 中看到的一致。
  int? _dataBytes;

  /// 本机型号，用于 profile 卡问候语。
  String? _deviceModel;

  @override
  void initState() {
    super.initState();
    _loadMeta();
  }

  /// 读取应用版本、安装权限、缓存占用与仓库应用总数。
  Future<void> _loadMeta() async {
    unawaited(_loadStorage());

    try {
      final info = await PackageInfo.fromPlatform();
      final allowed = await InstallService.instance.canInstallPackages();
      final device = await InstallService.instance.deviceInfo();
      // 市场名属性缺失时按型号查内置设备库，避免直接显示 23127PN0CC 这类代号
      final deviceName = await DeviceNameService.instance.resolve(
        marketName: device['marketName'] ?? '',
        model: device['model'] ?? '',
        manufacturer: device['manufacturer'] ?? '',
      );
      if (!mounted) return;
      setState(() {
        _packageInfo = info;
        _canInstall = allowed;
        _deviceModel = deviceName;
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

  /// 读取下载缓存与整个应用数据目录的占用。
  ///
  /// 下载缓存统计 `files/downloads` 全部产物与标记；应用数据统计
  /// `/data/data/<包名>` 全目录，两项都与文件管理器/系统设置一致。
  Future<void> _loadStorage() async {
    try {
      final download = await DownloadService.instance.cacheSize();
      final total = await DownloadService.instance.appDataSize();
      if (!mounted) return;
      setState(() {
        _cacheBytes = download;
        _dataBytes = total;
      });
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
              : '将删除全部安装包与增量补丁临时文件\n'
                    '预计释放 ${formatBytes(bytes)}\n'
                    '清理后下次更新会重新下载完整安装包',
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
    await DownloadService.instance.scanCompleted();
    await _loadStorage();
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text('已释放 ${formatBytes(freed)}')));
  }

  /// 展示应用私有目录占用明细，数字与系统 /data/data 一致。
  Future<void> _showStorageInfo() async {
    await _loadStorage();
    if (!mounted) return;
    final package = _packageInfo?.packageName ?? 'com.appstore.appstore_client';
    final total = _dataBytes == null ? '—' : formatBytes(_dataBytes!);
    final download = _cacheBytes == null ? '—' : formatBytes(_cacheBytes!);
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('应用数据'),
        content: Text(
          '应用私有目录总占用：$total\n'
          '其中安装包缓存：$download\n'
          '其余为数据库、偏好设置与运行缓存\n'
          '路径：/data/data/$package',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('知道了'),
          ),
        ],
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

  @override
  Widget build(BuildContext context) {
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
            const PageTitle(text: '我\u2009的'),
            const SizedBox(height: 14),
            _ProfileCard(info: info, model: _deviceModel),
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
                  label: '安装包缓存',
                  value: _cacheBytes == null ? '—' : formatBytes(_cacheBytes!),
                  onTap: _clearCache,
                ),
                (
                  label: '应用数据',
                  value: _dataBytes == null ? '—' : formatBytes(_dataBytes!),
                  onTap: _showStorageInfo,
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
          ],
        ),
      ),
    );
  }
}

/// profile 卡：品牌 Logo 头像、名称与一句话状态。
class _ProfileCard extends StatelessWidget {
  const _ProfileCard({required this.info, this.model});

  /// 应用版本信息，未读取完成时为空。
  final PackageInfo? info;

  /// 本机型号，未知时显示通用问候。
  final String? model;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final version = info == null
        ? '版本读取中…'
        : 'v${info!.version}（${info!.buildNumber}）';
    final model = this.model?.trim() ?? '';
    final greeting = model.isEmpty ? '尊敬的用户' : '尊敬的 $model 用户';

    return GlassPanel(
      padding: const EdgeInsets.all(14),
      child: ValueListenableBuilder<Map<String, int>>(
        valueListenable: InstalledAppsService.instance.versions,
        builder: (context, versions, _) {
          return Row(
            children: [
              // 本机用户直接用商店自己的应用图标，放大展示，不再套圆形头像
              const BrandMark(size: 56),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      greeting,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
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
            return GlassPanel(
              padding: EdgeInsets.zero,
              child: SizedBox(
                height: 64,
                child: Row(
                  children: [
                    _StatCell(value: '${versions.length}', label: '已安装'),
                    _StatDivider(),
                    _StatCell(value: '$updates', label: '可更新'),
                    _StatDivider(),
                    _StatCell(
                      value: storeCount == null ? '—' : '$storeCount',
                      label: '已上架',
                    ),
                  ],
                ),
              ),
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
    final c = GlassColors.of(context);

    return Expanded(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w600,
              letterSpacing: -0.32,
              color: c.text,
            ),
          ),
          const SizedBox(height: 1),
          Text(label, style: TextStyle(fontSize: 10, color: c.textFaint)),
        ],
      ),
    );
  }
}

/// 统计卡内部的竖向发丝分隔线。
class _StatDivider extends StatelessWidget {
  const _StatDivider();

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);
    return Container(width: 1, height: 28, color: c.border);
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
    final c = GlassColors.of(context);

    return Container(
      decoration: BoxDecoration(
        color: c.surfaceRaised,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(color: c.border),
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
                color: c.border,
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
