import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../core/glass.dart';
import '../../data/models.dart';
import '../../data/update_repository.dart';
import '../../services/analytics_service.dart';
import '../../services/download_service.dart';
import '../../services/install_task_service.dart';
import '../../services/release_channel.dart';
import '../../services/update_history.dart';
import '../../services/update_preferences.dart';
import '../../services/update_scanner.dart';
import '../widgets/app_icon.dart';
import '../widgets/inline_install.dart';
import '../widgets/no_glow_scroll.dart';
import '../widgets/page_title.dart';
import '../widgets/segmented.dart';
import '../widgets/state_views.dart';
import 'app_detail_page.dart';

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
    with WidgetsBindingObserver, SingleTickerProviderStateMixin {
  /// 四个分段的文案：待更新、已忽略、最近完成、全部记录。
  static const List<String> _tabLabels = ['待更新', '已忽略', '最近完成', '全部记录'];

  bool _loading = true;
  bool _scanning = false;
  String? _error;
  List<UpdateItem> _items = const [];

  /// 分段控制器，与 [StoreTabBar] 和 `TabBarView` 共用，支持点击与左右滑动。
  late final TabController _tabs = TabController(
    length: _tabLabels.length,
    vsync: this,
  );

  /// 完成通知的监听清理函数，页面销毁时统一移除。
  final List<VoidCallback> _completionWatchers = <VoidCallback>[];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    AppConfig.instance.addListener(_onConfigChanged);
    UpdatePreferences.instance.addListener(_onIgnoredChanged);
    UpdateHistory.instance.addListener(_onHistoryChanged);
    UpdatePreferences.instance.ensureLoaded();
    UpdateHistory.instance.ensureLoaded();
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    AppConfig.instance.removeListener(_onConfigChanged);
    UpdatePreferences.instance.removeListener(_onIgnoredChanged);
    UpdateHistory.instance.removeListener(_onHistoryChanged);
    for (final remove in _completionWatchers) {
      remove();
    }
    _tabs.dispose();
    super.dispose();
  }

  /// 完成记录变化后刷新「最近完成 / 全部记录」。
  void _onHistoryChanged() {
    if (mounted) setState(() {});
  }

  /// 忽略记录变化后重新扫描，列表与角标同步收敛。
  void _onIgnoredChanged() {
    if (mounted) _load();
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

  /// 读取当前发布通道与设备标识，重新换取下载票据时一并带上。
  Future<({String channel, String deviceId})> _releaseContext() async {
    await ReleaseChannelService.instance.ensureLoaded();
    final deviceId = await AnalyticsService.instance.deviceId();
    return (channel: ReleaseChannelService.instance.channel, deviceId: deviceId);
  }

  /// 监听任务进入安装/完成阶段后写入一条完成记录。
  ///
  /// 返回值用于移除监听；同一任务只记录一次。
  VoidCallback _watchCompletion({
    required String key,
    required String name,
    required String versionName,
    required int versionCode,
  }) {
    final notifier = InstallTaskService.instance.watch(key);
    var recorded = false;
    void listener() {
      final phase = notifier.value?.phase;
      if (recorded ||
          (phase != InstallPhase.installing && phase != InstallPhase.done)) {
        return;
      }
      recorded = true;
      notifier.removeListener(listener);
      UpdateHistory.instance.record(
        packageName: key,
        appName: name,
        versionName: versionName,
        versionCode: versionCode,
      );
    }

    notifier.addListener(listener);
    listener();
    return () => notifier.removeListener(listener);
  }

  /// 更新单个应用：在按钮上直接显示进度，不再跳转下载页。
  ///
  /// 下载与安装由 [InstallTaskService] 后台推进，安装器拉起后这里稍后重扫列表。
  Future<void> _updateOne(UpdateItem item) async {
    final key = item.packageName;
    final release = item.latest;
    final fileKey =
        '${item.packageName}-${release?.versionCode ?? item.installedVersionCode}';
    if (release != null) {
      _completionWatchers.add(
        _watchCompletion(
          key: key,
          name: item.appName,
          versionName: release.versionName,
          versionCode: release.versionCode,
        ),
      );
    }
    // 已完整下载过：直接复用本地安装包，不再重新下载
    if (release != null && DownloadService.instance.isCompleted(fileKey)) {
      await InstallTaskService.instance.installCached(
        key: key,
        name: item.appName,
        release: release,
        fileKey: fileKey,
        slug: item.slug,
        packageName: item.packageName,
        iconUrl: item.iconUrl,
      );
      return;
    }
    await InstallTaskService.instance.start(
      key: key,
      name: item.appName,
      packageName: item.packageName,
      iconUrl: item.iconUrl,
      slug: item.slug,
      fileKey: fileKey,
      loadRelease: () async {
        // 重新检查以获取最新的签名下载地址，通道与设备标识决定灰度结果
        final ctx = await _releaseContext();
        final check = await UpdateRepository.instance.check(
          item.packageName,
          item.installedVersionCode,
          channel: ctx.channel,
          deviceId: ctx.deviceId,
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

  /// 全部更新：串行队列，一个下载安装完再进入下一个，不再跳批量页。
  ///
  /// 下载与安装都由 [InstallTaskService] 在后台推进，列表里逐行显示
  /// 「排队中 / 百分比 / 安装中」，按钮同步显示队列进度。
  Future<void> _updateAll() async {
    if (_items.isEmpty) return;

    // 点一下就开始排队下载，不再二次确认；要中断随时点顶部按钮停止
    final entries = <InstallQueueEntry>[];
    for (final item in _items) {
      final release = item.latest;
      if (release == null) continue;
      entries.add(
        InstallQueueEntry(
          key: item.packageName,
          name: item.appName,
          packageName: item.packageName,
          iconUrl: item.iconUrl,
          slug: item.slug,
          fileKey: '${item.packageName}-${release.versionCode}',
          expectedVersionCode: release.versionCode,
          versionName: release.versionName,
          isSelf: item.isSelf,
          loadRelease: () async {
            // 每次下载前重新检查，拿到未过期的签名地址
            final ctx = await _releaseContext();
            final check = await UpdateRepository.instance.check(
              item.packageName,
              item.installedVersionCode,
              channel: ctx.channel,
              deviceId: ctx.deviceId,
            );
            final latest = check.latest;
            if (latest == null) throw const ApiException('该应用暂无可用更新');
            return latest;
          },
        ),
      );
    }
    if (entries.isEmpty) return;

    // 队列执行期间逐个监听安装阶段，完成后写入「最近完成」
    final removers = <VoidCallback>[];
    for (final entry in entries) {
      removers.add(
        _watchCompletion(
          key: entry.key,
          name: entry.name,
          versionName: entry.versionName,
          versionCode: entry.expectedVersionCode,
        ),
      );
    }
    _completionWatchers.addAll(removers);

    await InstallTaskService.instance.startQueue(entries);
    // 队列结束后清理未触发的监听，避免之后误记
    for (final remove in removers) {
      remove();
    }
    if (mounted) await _load();
  }

  /// 停止队列：正在下载的那一项也会被取消。
  Future<void> _stopQueue() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('停止更新'),
        content: const Text('正在下载与排队中的应用会被取消\n已完成的更新不受影响'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('继续更新'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('停止'),
          ),
        ],
      ),
    );
    if (confirmed == true) InstallTaskService.instance.stopQueue();
  }

  /// 弹出忽略选项：仅压住当前版本，或永久不再提示。
  Future<void> _showIgnoreActions(UpdateItem item) async {
    final latest = item.latest;
    if (latest == null) return;

    final action = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) {
        final c = GlassColors.of(sheetContext);
        final scheme = Theme.of(sheetContext).colorScheme;
        return SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 18),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '忽略更新',
                  style: TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w600,
                    letterSpacing: -0.2,
                    color: scheme.onSurface,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '「${item.appName}」v${latest.versionName}',
                  style: TextStyle(fontSize: 12, color: c.textFaint),
                ),
                const SizedBox(height: 16),
                _IgnoreAction(
                  icon: Icons.snooze_rounded,
                  title: '忽略本次版本',
                  subtitle: 'v${latest.versionName} 不再提示，下个版本照常提醒',
                  onTap: () => Navigator.of(sheetContext).pop('once'),
                ),
                const SizedBox(height: 8),
                _IgnoreAction(
                  icon: Icons.block_rounded,
                  title: '永久忽略',
                  subtitle: '除非在忽略列表恢复，否则不再检测',
                  onTap: () => Navigator.of(sheetContext).pop('forever'),
                ),
              ],
            ),
          ),
        );
      },
    );
    if (action == null) return;

    if (action == 'once') {
      await UpdatePreferences.instance.ignoreOnce(
        packageName: item.packageName,
        appName: item.appName,
        latestVersionCode: latest.versionCode,
      );
    } else {
      await UpdatePreferences.instance.ignoreForever(
        packageName: item.packageName,
        appName: item.appName,
      );
    }
    if (mounted) await _load();
  }

  @override
  Widget build(BuildContext context) {
    // 标题与分段固定在顶部，内容由 TabBarView 承载，可左右滑动切换
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(pageInset, 6, pageInset, 0),
              child: Column(
                children: [
                  const PageTitle(text: '更\u2009新'),
                  const SizedBox(height: 14),
                  StoreTabBar(controller: _tabs, labels: _tabLabels),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Expanded(child: _buildBody()),
          ],
        ),
      ),
    );
  }

  /// 加载与错误态之外渲染四个分段页。
  Widget _buildBody() {
    if (_loading && _items.isEmpty) {
      return const LoadingView(message: '正在检测更新…');
    }
    if (_error != null && _items.isEmpty) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }

    return NoGlowScroll(
      child: TabBarView(
        controller: _tabs,
        children: [
          _buildPendingTab(),
          _buildIgnoredTab(),
          _buildHistoryTab(
            title: '最近完成',
            entries: UpdateHistory.instance.recent(),
          ),
          _buildHistoryTab(
            title: '全部记录',
            entries: UpdateHistory.instance.entries,
            onClear: UpdateHistory.instance.entries.isEmpty
                ? null
                : () => UpdateHistory.instance.clear(),
          ),
        ],
      ),
    );
  }

  /// 待更新：汇总行 + 全部更新卡 + 逐条更新项。
  Widget _buildPendingTab() {
    final c = GlassColors.of(context);
    final totalBytes = _items.fold<int>(
      0,
      (sum, item) => sum + (item.latest?.fileSize ?? 0),
    );

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          pageInset,
          0,
          pageInset,
          bottomNavInset(context),
        ),
        children: [
          Padding(
            padding: const EdgeInsets.only(left: 2, bottom: 10),
            child: Text(
              _items.isEmpty
                  ? '全部应用已是最新版本'
                  : '${_items.length} 个应用可更新 · 共 ${formatBytes(totalBytes)}',
              style: TextStyle(fontSize: 11.5, color: c.textFaint),
            ),
          ),
          if (_items.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 36),
              child: EmptyView(
                title: '所有应用都是最新版本',
                subtitle: '下拉可重新检测更新',
                icon: Icons.check_circle_outline_rounded,
              ),
            )
          else ...[
            ValueListenableBuilder<InstallQueueState?>(
              valueListenable: InstallTaskService.instance.queue,
              builder: (context, queueState, _) {
                return _AllUpdateCard(
                  count: _items.length,
                  queue: queueState,
                  onTap: queueState == null ? _updateAll : _stopQueue,
                );
              },
            ),
            const SizedBox(height: 10),
            for (final item in _items)
              _UpdateCard(
                item: item,
                onUpdate: () => _updateOne(item),
                onTap: () => _openDetail(item),
                onIgnore: item.forceUpdate
                    ? null
                    : () => _showIgnoreActions(item),
              ),
          ],
        ],
      ),
    );
  }

  /// 已忽略：逐条恢复，恢复后重新参与检测。
  Widget _buildIgnoredTab() {
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          pageInset,
          0,
          pageInset,
          bottomNavInset(context),
        ),
        children: [
          _IgnoredList(
            onRestore: (packageName) async {
              await UpdatePreferences.instance.restore(packageName);
              if (mounted) await _load();
            },
          ),
        ],
      ),
    );
  }

  /// 更新记录：最近完成与全部记录共用，支持下拉刷新。
  Widget _buildHistoryTab({
    required String title,
    required List<UpdateCompletion> entries,
    Future<void> Function()? onClear,
  }) {
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          pageInset,
          0,
          pageInset,
          bottomNavInset(context),
        ),
        children: [
          _HistoryList(title: title, entries: entries, onClear: onClear),
        ],
      ),
    );
  }
}

/// 全部更新汇总卡：左侧标题、数量胶囊与右侧开始按钮。
///
/// 队列运行时按钮显示「2/5 停止」，点按即停止。
class _AllUpdateCard extends StatelessWidget {
  const _AllUpdateCard({
    required this.count,
    required this.queue,
    required this.onTap,
  });

  /// 可更新数量。
  final int count;

  /// 队列进度，为空表示空闲。
  final InstallQueueState? queue;

  /// 空闲时开始更新，运行中为停止。
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final c = GlassColors.of(context);
    final running = queue != null;

    // 整卡即按钮：去掉内嵌「开始」，点卡片任意位置开始或停止队列
    return Material(
      color: c.surfaceRaised,
      borderRadius: BorderRadius.circular(AppRadius.card),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: c.surface,
                  shape: BoxShape.circle,
                  border: Border.all(color: c.border),
                ),
                child: Icon(
                  running
                      ? Icons.stop_rounded
                      : Icons.system_update_alt_rounded,
                  size: 19,
                  color: scheme.onSurface,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '全部更新',
                      style: TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w600,
                        letterSpacing: -0.2,
                        color: c.text,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      running
                          ? '正在更新 ${queue!.index}/${queue!.total} · 点击停止'
                          : '一键更新 $count 个应用',
                      style: TextStyle(fontSize: 11, color: c.textFaint),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              if (running)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                    border: Border.all(color: c.border),
                  ),
                  child: Text(
                    '停止',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: c.textDim,
                    ),
                  ),
                )
              else
                Icon(
                  Icons.arrow_forward_rounded,
                  size: 18,
                  color: c.textFaint,
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 忽略弹窗里的单个操作：图标、标题、说明与右侧箭头。
class _IgnoreAction extends StatelessWidget {
  const _IgnoreAction({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  /// 左侧图标。
  final IconData icon;

  /// 操作标题。
  final String title;

  /// 操作说明。
  final String subtitle;

  /// 点击回调。
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);
    final scheme = Theme.of(context).colorScheme;

    return Material(
      // 弹层本身是实色，操作卡用抬起实色才拉得开层次
      color: c.solidRaised,
      borderRadius: BorderRadius.circular(GlassRadius.md),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 11, 12, 11),
          child: Row(
            children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: c.solid,
                  shape: BoxShape.circle,
                  border: Border.all(color: c.border),
                ),
                child: Icon(icon, size: 18, color: scheme.onSurface),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w600,
                        letterSpacing: -0.14,
                        color: scheme.onSurface,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      style: TextStyle(
                        fontSize: 11,
                        height: 1.35,
                        color: c.textFaint,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(
                Icons.chevron_right_rounded,
                size: 18,
                color: c.textFaint,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 已忽略列表：逐条恢复，恢复后重新参与更新检测。
class _IgnoredList extends StatelessWidget {
  const _IgnoredList({required this.onRestore});

  /// 恢复指定包名的忽略记录。
  final Future<void> Function(String packageName) onRestore;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);
    final records = UpdatePreferences.instance.ignored;
    if (records.isEmpty) {
      return const Padding(
        padding: EdgeInsets.only(top: 40),
        child: EmptyView(
          title: '暂无忽略项',
          subtitle: '在更新行右侧选择忽略后会出现在这里',
          icon: Icons.visibility_off_outlined,
        ),
      );
    }

    return Column(
      children: [
        for (final record in records)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Container(
              padding: const EdgeInsets.fromLTRB(14, 10, 8, 10),
              decoration: BoxDecoration(
                color: c.surfaceRaised,
                borderRadius: BorderRadius.circular(AppRadius.card),
                border: Border.all(color: c.border),
              ),
              child: Row(
                children: [
                  Icon(
                    Icons.visibility_off_outlined,
                    size: 18,
                    color: c.textFaint,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          record.appName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w600,
                            color: c.text,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          record.permanent
                              ? '永久忽略'
                              : '忽略到版本 ${record.untilVersionCode}',
                          style: TextStyle(fontSize: 10.5, color: c.textFaint),
                        ),
                      ],
                    ),
                  ),
                  TextButton(
                    onPressed: () => onRestore(record.packageName),
                    child: const Text('恢复'),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// 更新完成记录列表：最近完成与全部记录共用。
class _HistoryList extends StatelessWidget {
  const _HistoryList({
    required this.title,
    required this.entries,
    this.onClear,
  });

  /// 列表标题，用于空态与清空按钮的语境。
  final String title;

  /// 完成记录。
  final List<UpdateCompletion> entries;

  /// 清空回调，为空时不显示清空按钮。
  final Future<void> Function()? onClear;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final c = GlassColors.of(context);

    if (entries.isEmpty) {
      return Padding(
        padding: const EdgeInsets.only(top: 40),
        child: EmptyView(
          title: '还没有更新记录',
          subtitle: '$title会在完成更新后自动生成',
          icon: Icons.history_rounded,
        ),
      );
    }

    return Column(
      children: [
        if (onClear != null)
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              onPressed: onClear,
              child: const Text('清空记录'),
            ),
          ),
        for (final entry in entries)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Container(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
              decoration: BoxDecoration(
                color: c.surfaceRaised,
                borderRadius: BorderRadius.circular(AppRadius.card),
                border: Border.all(color: c.border),
              ),
              child: Row(
                children: [
                  Icon(
                    Icons.check_circle_rounded,
                    size: 18,
                    color: scheme.primary,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          entry.appName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w600,
                            color: c.text,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'v${entry.versionName} · ${_formatTime(entry.completedAt)}',
                          style: TextStyle(fontSize: 10.5, color: c.textFaint),
                        ),
                      ],
                    ),
                  ),
                  Text(
                    '已完成',
                    style: TextStyle(fontSize: 10.5, color: scheme.primary),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }

  /// 把完成时间格式化为 MM-dd HH:mm。
  String _formatTime(DateTime time) {
    String two(int value) => value.toString().padLeft(2, '0');
    return '${two(time.month)}-${two(time.day)} '
        '${two(time.hour)}:${two(time.minute)}';
  }
}

/// 单个更新项：纸面卡、44 图标、名称 / 版本 / 两行日志与右侧更新胶囊。
class _UpdateCard extends StatelessWidget {
  const _UpdateCard({
    required this.item,
    required this.onUpdate,
    required this.onTap,
    this.onIgnore,
  });

  final UpdateItem item;

  /// 更新回调，为空时按钮不可点。
  final VoidCallback? onUpdate;

  /// 查看详情回调。
  final VoidCallback onTap;

  /// 忽略回调，强制更新时为空。
  final VoidCallback? onIgnore;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final c = GlassColors.of(context);
    // 所有更新项统一浅蓝胶囊：不再让第一项单独用实心蓝，颜色差异只会干扰判断
    final tint = AppColors.tintAlpha(theme.brightness);
    final latest = item.latest;

    final version = latest == null
        ? '已是最新'
        : 'v${latest.versionName}（${latest.versionCode}）'
              '${item.forceUpdate ? ' · 强制更新' : ''}';

    // 更新项回归无底色行，与推荐/排行共用同一套列表语法
    return DecoratedBox(
      decoration: BoxDecoration(
        border: Border(bottom: BorderSide(color: c.border)),
      ),
      child: InkWell(
        onTap: onTap,
        overlayColor: const WidgetStatePropertyAll(Colors.transparent),
        highlightColor: Colors.transparent,
        splashColor: Colors.transparent,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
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
                              fontSize: 13.5,
                              fontWeight: FontWeight.w600,
                              letterSpacing: -0.14,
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
                      style: TextStyle(fontSize: 10.5, color: scheme.outline),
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
              if (onIgnore != null)
                GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: onIgnore,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 4,
                      vertical: 4,
                    ),
                    child: Icon(
                      Icons.more_horiz_rounded,
                      size: 18,
                      color: c.textFaint,
                    ),
                  ),
                ),
              // 下载/安装进度直接落在这一颗胶囊上，不再跳转下载页
              ValueListenableBuilder<Set<String>>(
                valueListenable: DownloadService.instance.completedKeys,
                builder: (context, completed, _) {
                  final fileKey =
                      '${item.packageName}-'
                      '${latest?.versionCode ?? item.installedVersionCode}';
                  // 已完整下载但取消了系统安装：按钮改为「安装」，点击复用本地包
                  final downloaded =
                      latest != null &&
                      completed.contains(DownloadService.sanitizeKey(fileKey));
                  return ValueListenableBuilder<InstallTask?>(
                    valueListenable: InstallTaskService.instance.watch(
                      item.packageName,
                    ),
                    builder: (context, task, _) {
                      // 排队、下载、安装中都不接受点按，缺权限与失败各自可点
                      final busy =
                          (task?.busy ?? false) || (task?.pending ?? false);
                      final active =
                          busy ||
                          task?.phase == InstallPhase.needPermission ||
                          task?.phase == InstallPhase.failed;
                      return SizedBox(
                        height: 27,
                        child: FilledButton(
                          onPressed:
                              installTapAction(task, item.packageName, () {
                                onUpdate?.call();
                              }) ??
                              () {},
                          style: FilledButton.styleFrom(
                            backgroundColor: scheme.primary.withValues(
                              alpha: tint,
                            ),
                            foregroundColor: scheme.primary,
                            disabledBackgroundColor: scheme.primary.withValues(
                              alpha: tint,
                            ),
                            disabledForegroundColor: scheme.primary,
                            padding: EdgeInsets.symmetric(
                              horizontal: active ? 9 : 13,
                            ),
                            minimumSize: Size(active ? 70 : 0, 27),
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
                            idleLabel: downloaded
                                ? '安装'
                                : (item.forceUpdate ? '立即' : '更新'),
                            color: scheme.primary,
                          ),
                        ),
                      );
                    },
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}
