import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../core/app_sort.dart';
import '../../core/design.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../widgets/app_tile.dart';
import '../widgets/brand_mark.dart';
import '../widgets/feature_carousel.dart';
import '../widgets/section_header.dart';
import '../widgets/store_dropdown.dart';
import '../widgets/state_views.dart';
import 'search_page.dart';

/// 推荐首页：搜索入口、分区切换、焦点轮播、精品推荐、热门榜单与最近更新。
class HomePage extends StatefulWidget {
  /// 创建推荐首页。
  const HomePage({super.key, required this.onOpenTab});

  /// 切换底部标签回调：0 推荐、1 排行、2 分类、3 更新、4 我的。
  final ValueChanged<int> onOpenTab;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  /// 分区接口不可用时使用的兜底分区。
  static const List<AppSection> _fallbackSections = [
    AppSection(key: 'ANDROID', name: 'Android', mode: 'RELEASE'),
    AppSection(key: 'WEB', name: '网页作品', mode: 'WEB'),
  ];

  List<AppSummary> _apps = const [];
  List<AppSection> _sections = _fallbackSections;
  bool _loading = true;
  String? _error;
  String? _sectionKey;
  String _sort = 'recent';

  @override
  void initState() {
    super.initState();
    AppConfig.instance.addListener(_onConfigChanged);
    _load();
  }

  @override
  void dispose() {
    AppConfig.instance.removeListener(_onConfigChanged);
    super.dispose();
  }

  /// 基地址变更后重新拉取应用与分区。
  void _onConfigChanged() {
    if (mounted) _load();
  }

  /// 拉取全部公开应用与分区；筛选与排序都在本地完成，切页不再请求。
  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final apps = await AppRepository.instance.listApps();

      List<AppSection>? sections;
      try {
        final fetched = await AppRepository.instance.listSections();
        if (fetched.isNotEmpty) sections = fetched;
      } catch (_) {
        // 分区接口失败时沿用兜底分区，不影响应用展示
      }

      if (!mounted) return;
      setState(() {
        _apps = apps;
        if (sections != null) _sections = sections;
        _loading = false;
        // 分区被后台删除后回到推荐页，避免停留在空分区
        if (_sectionKey != null &&
            !_sections.any((item) => item.key == _sectionKey)) {
          _sectionKey = null;
        }
      });
      // 同步本机安装状态，已安装应用的按钮显示「打开」
      InstalledAppsService.instance.refreshFrom(
        apps.map((app) => app.packageName),
      );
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
        _error = '加载失败：$error';
      });
    }
  }

  /// 轮播数据：后台推荐位优先且按序号排列，其余置顶应用次之，再按下载量补齐，最多 6 张。
  List<AppSummary> get _featured {
    final sorted = sortApps(_apps, 'downloads');
    final recommended = sorted.where((app) => app.recommendPosition != null).toList()
      ..sort((a, b) => a.recommendPosition!.compareTo(b.recommendPosition!));
    final pinned = sorted.where(
      (app) => app.recommendPosition == null && app.pinned,
    );
    final rest = sorted.where(
      (app) => app.recommendPosition == null && !app.pinned,
    );
    return [...recommended, ...pinned, ...rest].take(6).toList(growable: false);
  }

  /// 精品推荐：统一按卡片排序（置顶优先，其余按下载量）。
  List<AppSummary> get _curated => sortApps(_apps, 'downloads');

  /// 热门榜单：按下载量取前 5 个应用，置顶仍在最前。
  List<AppSummary> get _hottest =>
      sortApps(_apps, 'downloads').take(5).toList(growable: false);

  /// 打开搜索页。
  void _openSearch() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const SearchPage()),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            _buildTopBar(),
            _buildSectionTabs(),
            if (_loading) const LinearProgressIndicator(minHeight: 2),
            Expanded(child: _buildContent()),
          ],
        ),
      ),
    );
  }

  /// 顶部栏：品牌标志、搜索入口与刷新按钮。
  Widget _buildTopBar() {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 6, 8, 2),
      child: Row(
        children: [
          const BrandMark(size: 26),
          const SizedBox(width: 8),
          Expanded(
            child: InkWell(
              borderRadius: BorderRadius.circular(AppRadius.pearl),
              onTap: _openSearch,
              child: Container(
                height: 38,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                decoration: BoxDecoration(
                  color: theme.brightness == Brightness.dark
                      ? const Color(0xFF1C1C1E)
                      : AppColors.parchment,
                  borderRadius: BorderRadius.circular(AppRadius.pearl),
                ),
                child: Row(
                  children: [
                    Icon(
                      Icons.search_rounded,
                      size: 17,
                      color: scheme.onSurfaceVariant,
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        '搜索应用、网页作品',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 13.5,
                          letterSpacing: -0.1,
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          IconButton(
            onPressed: _load,
            icon: const Icon(Icons.refresh_rounded, size: 20),
            tooltip: '刷新',
            visualDensity: VisualDensity.compact,
          ),
        ],
      ),
    );
  }

  /// 分区标签：推荐 + 后台维护的分区，选中态平滑过渡。
  Widget _buildSectionTabs() {
    final scheme = Theme.of(context).colorScheme;
    final items = <({String? key, String label})>[
      (key: null, label: '推荐'),
      for (final section in _sections) (key: section.key, label: section.name),
    ];

    return SizedBox(
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: items.length,
        separatorBuilder: (context, index) => const SizedBox(width: 20),
        itemBuilder: (context, index) {
          final item = items[index];
          final selected = _sectionKey == item.key;
          return GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () {
              if (selected) return;
              setState(() => _sectionKey = item.key);
            },
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 2),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  AnimatedDefaultTextStyle(
                    duration: const Duration(milliseconds: 220),
                    curve: Curves.easeOutCubic,
                    style: TextStyle(
                      fontSize: selected ? 16 : 14.5,
                      fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
                      letterSpacing: selected ? -0.3 : -0.1,
                      color: selected
                          ? scheme.onSurface
                          : scheme.onSurfaceVariant,
                    ),
                    child: Text(item.label),
                  ),
                  const SizedBox(height: 5),
                  AnimatedContainer(
                    duration: const Duration(milliseconds: 240),
                    curve: Curves.easeOutCubic,
                    width: selected ? 18 : 0,
                    height: 3,
                    decoration: BoxDecoration(
                      color: scheme.primary,
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  /// 按加载状态与当前分区构建主体。
  Widget _buildContent() {
    if (_loading && _apps.isEmpty) {
      return const LoadingView(message: '正在加载应用…');
    }
    if (_error != null && _apps.isEmpty) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }
    if (_apps.isEmpty) {
      return RefreshIndicator(
        onRefresh: _load,
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            child: SizedBox(
              height: constraints.maxHeight,
              child: const EmptyView(
                title: '还没有上架的应用',
                subtitle: '等待管理员在后台发布作品',
                icon: Icons.apps_rounded,
              ),
            ),
          ),
        ),
      );
    }

    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 260),
      switchInCurve: Curves.easeOutCubic,
      switchOutCurve: Curves.easeInCubic,
      transitionBuilder: (child, animation) => FadeTransition(
        opacity: animation,
        child: SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0, 0.015),
            end: Offset.zero,
          ).animate(animation),
          child: child,
        ),
      ),
      child: _sectionKey == null
          ? RefreshIndicator(
              key: const ValueKey('recommend'),
              onRefresh: _load,
              child: _buildRecommend(),
            )
          : RefreshIndicator(
              key: ValueKey('section-$_sectionKey'),
              onRefresh: _load,
              child: _buildSectionList(),
            ),
    );
  }

  /// 推荐主页：轮播、快捷入口、精品推荐、热门榜单与最近更新。
  Widget _buildRecommend() {
    final featured = _featured;
    final curated = _curated;
    final hottest = _hottest;
    final latest = sortApps(_apps, 'recent');

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
      children: [
        if (featured.isNotEmpty) ...[
          FeatureCarousel(apps: featured),
          const SizedBox(height: 18),
        ],
        _buildQuickEntries(),
        const SizedBox(height: 22),
        SectionHeader(
          title: '精品推荐',
          subtitle: '${curated.length} 款 · 置顶优先',
        ),
        for (var i = 0; i < curated.length; i++) ...[
          AppTile(app: curated[i]),
          if (i != curated.length - 1) const SizedBox(height: 8),
        ],
        if (hottest.isNotEmpty) ...[
          const SizedBox(height: 22),
          SectionHeader(
            title: '热门榜单',
            subtitle: '按累计下载量排序',
            trailing: TextButton(
              onPressed: () => widget.onOpenTab(1),
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                minimumSize: const Size(0, 28),
                textStyle: const TextStyle(fontSize: 12),
              ),
              child: const Text('完整榜单'),
            ),
          ),
          for (var i = 0; i < hottest.length; i++) ...[
            AppTile(app: hottest[i], rank: i + 1),
            if (i != hottest.length - 1) const SizedBox(height: 8),
          ],
        ],
        const SizedBox(height: 22),
        SectionHeader(
          title: '最近更新',
          subtitle: '共 ${latest.length} 款 · 置顶优先',
        ),
        for (var i = 0; i < latest.length; i++) ...[
          AppTile(app: latest[i]),
          if (i != latest.length - 1) const SizedBox(height: 8),
        ],
        const SizedBox(height: 18),
        Center(
          child: Text(
            '已展示全部 ${_apps.length} 款作品',
            style: TextStyle(
              fontSize: 11,
              color: Theme.of(context).colorScheme.outline,
            ),
          ),
        ),
      ],
    );
  }

  /// 金刚区：排行榜、分类、更新与网页作品的快捷入口。
  Widget _buildQuickEntries() {
    final scheme = Theme.of(context).colorScheme;
    final webSections = _sections.where((item) => item.isWeb).toList();

    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 4),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(
          color: scheme.outlineVariant.withValues(alpha: 0.9),
        ),
      ),
      child: Row(
        children: [
          Expanded(
            child: _QuickEntry(
              icon: Icons.leaderboard_rounded,
              label: '排行榜',
              onTap: () => widget.onOpenTab(1),
            ),
          ),
          Expanded(
            child: _QuickEntry(
              icon: Icons.grid_view_rounded,
              label: '分类',
              onTap: () => widget.onOpenTab(2),
            ),
          ),
          Expanded(
            child: _QuickEntry(
              icon: Icons.system_update_alt_rounded,
              label: '更新',
              onTap: () => widget.onOpenTab(3),
            ),
          ),
          Expanded(
            child: _QuickEntry(
              icon: webSections.isEmpty
                  ? Icons.person_rounded
                  : Icons.public_rounded,
              label: webSections.isEmpty ? '我的' : webSections.first.name,
              onTap: () {
                if (webSections.isEmpty) {
                  widget.onOpenTab(4);
                  return;
                }
                setState(() => _sectionKey = webSections.first.key);
              },
            ),
          ),
        ],
      ),
    );
  }

  /// 分区列表：分区内应用按当前排序展示，置顶始终在最前。
  Widget _buildSectionList() {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final apps = sortApps(
      _apps.where((app) => app.section.key == _sectionKey),
      _sort,
    );
    var name = '全部应用';
    for (final item in _sections) {
      if (item.key == _sectionKey) {
        name = item.name;
        break;
      }
    }

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 28),
      children: [
        Row(
          children: [
            Text(
              name,
              style: theme.textTheme.titleLarge?.copyWith(fontSize: 20),
            ),
            const SizedBox(width: 8),
            Text(
              '共 ${apps.length} 款',
              style: theme.textTheme.labelSmall?.copyWith(
                color: scheme.outline,
              ),
            ),
            const Spacer(),
            StoreDropdown<String>(
              value: _sort,
              options: [
                for (final option in appSortOptions)
                  StoreDropdownOption(value: option.key, label: option.label),
              ],
              onChanged: (value) => setState(() => _sort = value),
              icon: Icons.swap_vert_rounded,
              tooltip: '排序方式',
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (apps.isEmpty)
          const Padding(
            padding: EdgeInsets.only(top: 60),
            child: EmptyView(
              title: '该分区暂无应用',
              subtitle: '试试切换到其他分区',
              icon: Icons.inbox_outlined,
            ),
          )
        else
          for (var i = 0; i < apps.length; i++) ...[
            AppTile(app: apps[i]),
            if (i != apps.length - 1) const SizedBox(height: 8),
          ],
        if (apps.isNotEmpty) ...[
          const SizedBox(height: 16),
          Center(
            child: Text(
              '已展示 ${apps.length} 款作品',
              style: TextStyle(fontSize: 11, color: scheme.outline),
            ),
          ),
        ],
      ],
    );
  }
}

/// 金刚区单项：浅色圆角图标 + 文案。
class _QuickEntry extends StatelessWidget {
  const _QuickEntry({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                color: scheme.primary.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(13),
              ),
              child: Icon(icon, size: 20, color: scheme.primary),
            ),
            const SizedBox(height: 6),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11.5,
                letterSpacing: -0.06,
                color: scheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
