import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../core/design.dart';
import '../../data/models.dart';
import '../../data/update_repository.dart';
import '../../services/batch_update_service.dart';
import '../../services/install_task_service.dart';
import '../../services/update_scanner.dart';
import '../widgets/app_icon.dart';
import '../widgets/inline_install.dart';
import '../widgets/page_title.dart';
import '../widgets/state_views.dart';
import 'app_detail_page.dart';
import 'batch_update_page.dart';

/// 更新页：大标题 + 「全部更新」轻蓝胶囊 + 更新行卡片。
///
/// 这一屏唯一的实心蓝给第一个更新项，其余更新项用浅蓝胶囊，
/// 「全部更新」本身只用 8% 底色。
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

  /// 更新单个应用：在按钮上直接显示进度，不再跳转下载页。
  ///
  /// 下载与安装由 [InstallTaskService] 后台推进，安装器拉起后这里稍后重扫列表。
  Future<void> _updateOne(UpdateItem item) async {
    final key = item.packageName;
    await InstallTaskService.instance.start(
      key: key,
      name: item.appName,
      packageName: item.packageName,
      iconUrl: item.iconUrl,
      slug: item.slug,
      fileKey: '${item.packageName}-${item.latest?.versionCode ?? item.installedVersionCode}',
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
    );
    // 安装器拉起后安装尚未完成，稍后再检测；回到前台时也会重新检测
    Future<void>.delayed(const Duration(seconds: 3), () {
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
    return Scaffold(body: SafeArea(bottom: false, child: _buildBody()));
  }

  /// 按加载与错误状态构建主体。
  Widget _buildBody() {
    if (_loading && _items.isEmpty) {
      return const LoadingView(message: '正在检测更新…');
    }
    if (_error != null && _items.isEmpty) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }

    final scheme = Theme.of(context).colorScheme;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          pageInset,
          6,
          pageInset,
          bottomNavInset(context),
        ),
        children: [
          const PageTitle(text: '更新'),
          const SizedBox(height: 12),
          if (_items.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 48),
              child: EmptyView(
                title: '所有应用都是最新版本',
                subtitle: '下拉可重新检测更新',
                icon: Icons.check_circle_outline_rounded,
              ),
            )
          else ...[
            _AllUpdateButton(
              count: _items.length,
              busy: _busy,
              onTap: _updateAll,
            ),
            const SizedBox(height: 12),
            for (var i = 0; i < _items.length; i++) ...[
              _UpdateCard(
                item: _items[i],
                solid: i == 0,
                onUpdate: _busy ? null : () => _updateOne(_items[i]),
                onTap: () => _openDetail(_items[i]),
              ),
              if (i != _items.length - 1) const SizedBox(height: 12),
            ],
          ],
          if (_items.isNotEmpty) ...[
            const SizedBox(height: 14),
            Center(
              child: Text(
                '下拉可重新检测更新',
                style: TextStyle(fontSize: 11, color: scheme.outline),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// 全部更新：34 高浅蓝胶囊，整行铺满。
class _AllUpdateButton extends StatelessWidget {
  const _AllUpdateButton({
    required this.count,
    required this.busy,
    required this.onTap,
  });

  /// 可更新数量。
  final int count;

  /// 是否正在批量更新。
  final bool busy;

  /// 点击回调。
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: busy ? null : onTap,
      child: Container(
        height: 34,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: scheme.primary.withValues(
            alpha: AppColors.tintAlpha(Theme.of(context).brightness),
          ),
          borderRadius: BorderRadius.circular(AppRadius.pill),
        ),
        child: Text(
          busy ? '批量更新中…' : '全部更新 · $count 个',
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            letterSpacing: -0.1,
            color: scheme.primary,
          ),
        ),
      ),
    );
  }
}

/// 单个更新项：纸面卡、44 图标、名称 / 版本 / 两行日志与右侧更新胶囊。
class _UpdateCard extends StatelessWidget {
  const _UpdateCard({
    required this.item,
    required this.solid,
    required this.onUpdate,
    required this.onTap,
  });

  final UpdateItem item;

  /// 是否使用实心蓝动作。
  final bool solid;

  /// 更新回调，为空时按钮不可点。
  final VoidCallback? onUpdate;

  /// 查看详情回调。
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    // 实心胶囊与浅蓝胶囊的底色都按明暗取值，深色下不再出现蓝底黑字
    final fill = AppColors.actionFill(theme.brightness);
    final tint = AppColors.tintAlpha(theme.brightness);
    final latest = item.latest;

    final version = latest == null
        ? '已是最新'
        : 'v${latest.versionName}（${latest.versionCode}）'
              '${item.forceUpdate ? ' · 强制更新' : ''}';

    return DecoratedBox(
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 11, 12, 11),
            child: Row(
              children: [
                AppIcon(name: item.appName, iconUrl: item.iconUrl, size: 44),
                const SizedBox(width: 11),
                Expanded(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: Text(
                              item.appName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                                letterSpacing: -0.13,
                                color: scheme.onSurface,
                              ),
                            ),
                          ),
                          if (item.isSelf) ...[
                            const SizedBox(width: 6),
                            Text(
                              '商店自身',
                              style: TextStyle(
                                fontSize: 10,
                                color: scheme.primary,
                              ),
                            ),
                          ],
                        ],
                      ),
                      const SizedBox(height: 1),
                      Text(
                        version,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 10.5,
                          color: scheme.outline,
                        ),
                      ),
                      if (latest != null && latest.changelog.isNotEmpty) ...[
                        const SizedBox(height: 3),
                        Text(
                          latest.changelog,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 10.5,
                            height: 1.4,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                // 下载/安装进度直接落在这一颗胶囊上，不再跳转下载页
                ValueListenableBuilder<InstallTask?>(
                  valueListenable: InstallTaskService.instance.watch(
                    item.packageName,
                  ),
                  builder: (context, task, _) {
                    final busy = task?.busy ?? false;
                    final active =
                        busy || task?.phase == InstallPhase.needPermission;
                    final foreground = solid
                        ? AppColors.onActionFill
                        : scheme.primary;
                    return SizedBox(
                      height: 27,
                      child: FilledButton(
                        onPressed: busy
                            ? null
                            : installTapAction(task, item.packageName, () {
                                    onUpdate?.call();
                                  }) ??
                                  () {},
                        style: FilledButton.styleFrom(
                          backgroundColor: solid
                              ? fill
                              : scheme.primary.withValues(alpha: tint),
                          foregroundColor: foreground,
                          disabledBackgroundColor: solid
                              ? fill
                              : scheme.primary.withValues(alpha: tint),
                          disabledForegroundColor: foreground,
                          padding: EdgeInsets.symmetric(
                            horizontal: active ? 9 : 13,
                          ),
                          minimumSize: Size(active ? 66 : 0, 27),
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          elevation: 0,
                          shape: const StadiumBorder(),
                          textStyle: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            letterSpacing: -0.1,
                          ),
                        ),
                        child: InstallPillContent(
                          task: task,
                          idleLabel: item.forceUpdate ? '立即' : '更新',
                          color: foreground,
                        ),
                      ),
                    );
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
