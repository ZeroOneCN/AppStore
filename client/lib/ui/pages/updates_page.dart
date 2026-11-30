import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../core/formatters.dart';
import '../../data/models.dart';
import '../../data/update_repository.dart';
import '../../services/update_scanner.dart';
import '../widgets/app_icon.dart';
import '../widgets/state_views.dart';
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
    Future<void>.delayed(const Duration(seconds: 2), () {
      if (mounted) _load();
    });
  }

  /// 依次更新全部可更新项。
  Future<void> _updateAll() async {
    if (_items.isEmpty || _busy) return;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('全部更新'),
        content: Text('将依次下载并安装 ${_items.length} 个更新，安装时需要在系统弹窗中确认。'),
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

    setState(() => _busy = true);
    try {
      for (final item in List<UpdateItem>.from(_items)) {
        if (!mounted) return;
        await _updateOne(item);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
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
                      label: Text(_busy ? '正在更新…' : '全部更新'),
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
              ),
            ),
        ],
      ),
    );
  }
}

/// 单个更新项卡片。
class _UpdateCard extends StatelessWidget {
  const _UpdateCard({required this.item, required this.onUpdate});

  final UpdateItem item;
  final VoidCallback? onUpdate;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final latest = item.latest;

    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: theme.colorScheme.outlineVariant.withValues(alpha: 0.45),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              AppIcon(name: item.appName, iconUrl: item.iconUrl, size: 44),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            item.appName,
                            style: theme.textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        if (item.isSelf) ...[
                          const SizedBox(width: 6),
                          Text(
                            '商店自身',
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: theme.colorScheme.primary,
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      '已安装 ${item.installedVersionCode} → 最新 v${latest?.versionName ?? ''}（${latest?.versionCode ?? ''}）',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.outline,
                      ),
                    ),
                    if (latest != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        formatBytes(latest.fileSize),
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.outline,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
          if (latest != null && latest.changelog.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              latest.changelog,
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall,
            ),
          ],
          const SizedBox(height: 8),
          Row(
            children: [
              if (item.forceUpdate)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.errorContainer,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    '强制更新',
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: theme.colorScheme.onErrorContainer,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              const Spacer(),
              FilledButton(
                onPressed: onUpdate,
                child: Text(item.forceUpdate ? '立即更新' : '更新'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
