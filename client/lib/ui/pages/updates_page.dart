import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../core/formatters.dart';
import '../../data/models.dart';
import '../../data/update_repository.dart';
import '../../services/batch_update_service.dart';
import '../../services/installed_apps_service.dart';
import '../../services/update_scanner.dart';
import '../widgets/app_icon.dart';
import '../widgets/state_views.dart';
import 'app_detail_page.dart';
import 'batch_update_page.dart';
import 'download_install_page.dart';

/// 更新页：自动检测商店自身与仓库内全部已安装应用的可更新版本。
class UpdatesPage extends StatefulWidget {
  /// 创建更新页。
  const UpdatesPage({super.key});

  @override
  State<UpdatesPage> createState() => _UpdatesPageState();
}

class _UpdatesPageState extends State<UpdatesPage>
    with WidgetsBindingObserver {
  bool _loading = true;
  bool _scanning = false;
  String? _error;
  List<UpdateItem> _items = const [];
  String _selfVersionName = '';
  int _selfVersionCode = 0;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    AppConfig.instance.addListener(_onConfigChanged);
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    AppConfig.instance.removeListener(_onConfigChanged);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // 从系统安装器返回时重新检测，避免刚更新完仍显示可更新
    if (state == AppLifecycleState.resumed) _load();
  }

  /// 基地址变化后重新检测更新。
  void _onConfigChanged() {
    if (mounted) _load();
  }

  /// 扫描可更新项：商店自身与仓库内全部已安装应用共用统一扫描逻辑。
  Future<void> _load() async {
    if (_scanning) return;
    _scanning = true;
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final result = await UpdateScanner.instance.scan(force: true);
      if (!mounted) return;
      setState(() {
        _items = result.items;
        _selfVersionName = result.selfVersionName;
        _selfVersionCode = result.selfVersionCode;
        _loading = false;
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.message;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = '检测更新失败：$error';
      });
    } finally {
      _scanning = false;
    }
  }

  /// 更新单个应用：进入下载安装页并在返回后刷新列表。
  Future<void> _updateOne(UpdateItem item) async {
    final latest = item.latest;
    await Navigator.of(context).push(
      MaterialPageRoute<bool>(
        builder: (_) => DownloadInstallPage(
          appName: item.appName,
          packageName: item.packageName,
          iconUrl: item.iconUrl,
          slug: item.slug,
          fileKey:
              '${item.packageName}-${latest?.versionCode ?? item.installedVersionCode}',
          loadRelease: () async {
            // 重新检查以获取最新的签名下载地址
            final check = await UpdateRepository.instance.check(
              item.packageName,
              item.installedVersionCode,
            );
            final release = check.latest;
            if (release == null) throw const ApiException('该应用暂无可用更新');
            return release;
          },
        ),
      ),
    );
    // 安装器拉起后安装尚未完成，稍后再检测；回到前台时也会自动重新检测
    await InstalledAppsService.instance.markInstalled(item.packageName);
    Future<void>.delayed(const Duration(seconds: 2), () {
      if (mounted) _load();
    });
  }

  /// 打开更新项对应的应用详情页，便于查看介绍、截图与历史版本。
  void _openDetail(UpdateItem item) {
    final slug = item.slug;
    if (slug == null || slug.isEmpty) return;
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => AppDetailPage(slug: slug, initialName: item.appName),
      ),
    );
  }

  /// 批量更新：并发下载全部安装包，按就绪顺序自动串行调起安装。
  ///
  /// 点击即入队，下载在后台并行进行，安装阶段由系统弹窗逐个确认。
  Future<void> _updateAll() async {
    if (_items.isEmpty || _busy) return;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        content: Text('将下载 ${_items.length} 个更新'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('取消'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('开始'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    final tasks = <BatchUpdateTask>[];
    for (final item in _items) {
      final release = item.latest;
      if (release == null) continue;
      tasks.add(
        BatchUpdateTask(
          appName: item.appName,
          packageName: item.packageName,
          installedVersionCode: item.installedVersionCode,
          release: release,
          slug: item.slug,
          iconUrl: item.iconUrl,
          isSelf: item.isSelf,
        ),
      );
    }
    if (tasks.isEmpty) return;

    BatchUpdateService.instance.start(tasks);
    setState(() => _busy = true);
    await Navigator.of(context).push(
      MaterialPageRoute<bool>(builder: (_) => const BatchUpdatePage()),
    );
    if (!mounted) return;
    setState(() => _busy = false);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('更新'),
        actions: [
          IconButton(
            onPressed: _loading ? null : _load,
            icon: const Icon(Icons.refresh_rounded),
            tooltip: '重新检测',
          ),
        ],
      ),
      body: _buildBody(),
    );
  }

  /// 按加载与错误状态构建主体。
  Widget _buildBody() {
    if (_loading && _items.isEmpty) {
      return const LoadingView(message: '正在检测更新…');
    }
    if (_error != null && _items.isEmpty) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }

    final theme = Theme.of(context);

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: theme.colorScheme.surface,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(
                color: theme.colorScheme.outlineVariant.withValues(alpha: 0.9),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '商店版本 v$_selfVersionName（$_selfVersionCode）',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  _items.isEmpty ? '已安装应用均为最新版本' : '发现 ${_items.length} 个可更新项',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.outline,
                  ),
                ),
                if (_items.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: _busy ? null : _updateAll,
                      icon: const Icon(Icons.system_update_alt_rounded),
                      label: Text(_busy ? '批量更新中…' : '全部更新'),
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (_items.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 48),
              child: EmptyView(
                title: '所有应用都是最新版本',
                subtitle: '下拉可重新检测更新',
                icon: Icons.check_circle_outline_rounded,
              ),
            )
          else
            ..._items.map(
              (item) => _UpdateCard(
                item: item,
                onUpdate: _busy ? null : () => _updateOne(item),
                onTap: () => _openDetail(item),
              ),
            ),
        ],
      ),
    );
  }
}

/// 单个更新项卡片：点击卡片查看详情，更新按钮收在卡片内部。
class _UpdateCard extends StatelessWidget {
  const _UpdateCard({
    required this.item,
    required this.onUpdate,
    required this.onTap,
  });

  final UpdateItem item;
  final VoidCallback? onUpdate;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final latest = item.latest;

    return Container(
      margin: const EdgeInsets.only(top: 12),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: scheme.outlineVariant.withValues(alpha: 0.9),
        ),
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(18),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              AppIcon(name: item.appName, iconUrl: item.iconUrl, size: 46),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            item.appName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.titleSmall?.copyWith(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        if (item.isSelf) ...[
                          const SizedBox(width: 6),
                          Text(
                            '商店自身',
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: scheme.primary,
                            ),
                          ),
                        ],
                        if (item.forceUpdate) ...[
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 6,
                              vertical: 1,
                            ),
                            decoration: BoxDecoration(
                              color: scheme.errorContainer,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              '强制',
                              style: theme.textTheme.labelSmall?.copyWith(
                                fontSize: 9.5,
                                color: scheme.onErrorContainer,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      '已安装 ${item.installedVersionCode} → v${latest?.versionName ?? ''}（${latest?.versionCode ?? ''}）'
                      '${latest != null ? ' · ${formatBytes(latest.fileSize)}' : ''}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontSize: 11.5,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              SizedBox(
                height: 32,
                child: FilledButton(
                  onPressed: onUpdate,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(64, 32),
                    fixedSize: const Size(64, 32),
                    padding: EdgeInsets.zero,
                    elevation: 0,
                    shape: const StadiumBorder(),
                    textStyle: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      letterSpacing: -0.1,
                    ),
                  ),
                  child: Text(item.forceUpdate ? '立即' : '更新'),
                ),
              ),
            ],
          ),
          if (latest != null && latest.changelog.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(
              latest.changelog,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall?.copyWith(
                fontSize: 11.5,
                height: 1.45,
                color: scheme.outline,
              ),
            ),
          ],
        ],
            ),
          ),
        ),
      ),
    );
  }
}
