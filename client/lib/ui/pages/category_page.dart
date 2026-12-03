import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_sort.dart';
import '../../core/design.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../widgets/app_tile.dart';
import '../widgets/no_glow_scroll.dart';
import '../widgets/page_title.dart';
import '../widgets/section_head.dart';
import '../widgets/segmented.dart';
import '../widgets/state_views.dart';
import '../widgets/store_dropdown.dart';

/// 分类页：`TabBar` + `TabBarView`，分区与分类卡同屏，各页保留滚动位置。
class CategoryPage extends StatefulWidget {
  /// 创建分类页。
  const CategoryPage({super.key});

  @override
  State<CategoryPage> createState() => _CategoryPageState();
}

class _CategoryPageState extends State<CategoryPage>
    with TickerProviderStateMixin {
  /// 分区接口不可用时使用的兜底分区。
  static const List<AppSection> _fallbackSections = [
    AppSection(key: 'ANDROID', name: 'Android', mode: 'RELEASE'),
    AppSection(key: 'WEB', name: '网页作品', mode: 'WEB'),
  ];

  /// 分类色点，按名称顺序轮换，只取低饱和的品牌相邻色。
  static const List<Color> _dotColors = [
    Color(0xFF0066CC),
    Color(0xFF34C759),
    Color(0xFFFF9500),
    Color(0xFFAF52DE),
    Color(0xFFFF3B30),
    Color(0xFF30B0C7),
    Color(0xFFFF2D55),
    Color(0xFF5856D6),
  ];

  List<AppSummary> _apps = const [];
  List<AppSection> _sections = _fallbackSections;
  late TabController _tabs = TabController(
    length: _sections.length + 1,
    vsync: this,
  );
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  /// 拉取全部应用与分区；分区数量变化时同步重建分页控制器。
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
      _syncTabs(sections ?? _sections);
      setState(() {
        _apps = apps;
        if (sections != null) _sections = sections;
        _loading = false;
      });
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

  /// 重建分页控制器：`TabBarView` 的页面数必须与控制器长度一致。
  void _syncTabs(List<AppSection> sections) {
    final length = sections.length + 1;
    if (_tabs.length == length) return;
    final old = _tabs;
    _tabs = TabController(length: length, vsync: this);
    old.dispose();
  }

  /// 打开分类下的应用列表页。
  void _openList({required String title, required String category}) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => CategoryAppsPage(title: title, category: category),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(pageInset, 6, pageInset, 0),
              child: Column(
                children: [
                  const PageTitle(text: '分类'),
                  const SizedBox(height: 14),
                  StoreTabBar(
                    controller: _tabs,
                    labels: ['全部', for (final section in _sections) section.name],
                  ),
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

  /// 按加载状态构建主体。
  Widget _buildBody() {
    if (_loading && _apps.isEmpty) {
      return const LoadingView(message: '正在加载分类…');
    }
    if (_error != null && _apps.isEmpty) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }
    if (_apps.isEmpty) {
      return const EmptyView(
        title: '暂无可浏览的分类',
        subtitle: '等待管理员发布应用后自动生成',
        icon: Icons.category_outlined,
      );
    }

    return NoGlowScroll(
      child: TabBarView(
        controller: _tabs,
        children: [
          for (var i = 0; i <= _sections.length; i++)
            _SectionPage(
              key: ValueKey(i == 0 ? 'all' : _sections[i - 1].key),
              sectionKey: i == 0 ? null : _sections[i - 1].key,
              apps: _apps,
              dotColors: _dotColors,
              onRefresh: _load,
              onOpenList: _openList,
            ),
        ],
      ),
    );
  }
}

/// 单个分区页：分类卡网格 + 该分区全部应用行。
class _SectionPage extends StatefulWidget {
  const _SectionPage({
    super.key,
    required this.sectionKey,
    required this.apps,
    required this.dotColors,
    required this.onRefresh,
    required this.onOpenList,
  });

  /// 分区标识，为空表示全部。
  final String? sectionKey;

  /// 全量应用。
  final List<AppSummary> apps;

  /// 分类色点。
  final List<Color> dotColors;

  /// 下拉刷新回调。
  final Future<void> Function() onRefresh;

  /// 打开分类列表回调。
  final void Function({required String title, required String category})
  onOpenList;

  @override
  State<_SectionPage> createState() => _SectionPageState();
}

class _SectionPageState extends State<_SectionPage>
    with AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final scoped = widget.sectionKey == null
        ? widget.apps
        : widget.apps
              .where((app) => app.section.key == widget.sectionKey)
              .toList();

    if (scoped.isEmpty) {
      return const EmptyView(
        title: '该分区暂无应用',
        subtitle: '换个分区看看，或等待新作品上架',
        icon: Icons.inbox_outlined,
      );
    }

    final counts = <String, int>{};
    for (final app in scoped) {
      if (app.category.isEmpty) continue;
      counts[app.category] = (counts[app.category] ?? 0) + 1;
    }
    final keys = counts.keys.toList()..sort();
    final apps = sortApps(scoped, 'recent');

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          pageInset,
          2,
          pageInset,
          bottomNavInset(context),
        ),
        children: [
          if (keys.isEmpty)
            Text(
              '该范围下的应用暂未设置分类，可直接浏览下方全部应用。',
              style: TextStyle(
                fontSize: 11.5,
                color: Theme.of(context).colorScheme.outline,
              ),
            )
          else
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              padding: EdgeInsets.zero,
              itemCount: keys.length,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                crossAxisSpacing: 9,
                mainAxisSpacing: 9,
                mainAxisExtent: 62,
              ),
              itemBuilder: (context, i) {
                final name = keys[i];
                return _CategoryCard(
                  name: name,
                  count: counts[name]!,
                  color: widget.dotColors[i % widget.dotColors.length],
                  onTap: () =>
                      widget.onOpenList(title: name, category: name),
                );
              },
            ),
          const SizedBox(height: 18),
          SectionHead(title: '全部应用', trailing: '按最近更新'),
          const SizedBox(height: 12),
          for (var i = 0; i < apps.length; i++) ...[
            AppTile(app: apps[i]),
            if (i != apps.length - 1) const SizedBox(height: 12),
          ],
        ],
      ),
    );
  }
}

/// 分类卡：纸面底、发丝线、左侧色点，名称与数量两行横向排布。
class _CategoryCard extends StatelessWidget {
  const _CategoryCard({
    required this.name,
    required this.count,
    required this.color,
    required this.onTap,
  });

  /// 分类名称。
  final String name;

  /// 该分类下的应用数量。
  final int count;

  /// 分类色点颜色。
  final Color color;

  /// 点击回调。
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;
    // 深色下低饱和的品牌色贴在黑底上会发闷，向白色提亮一档再铺 30% 底
    final dot = isDark ? Color.lerp(color, Colors.white, 0.24)! : color;

    return DecoratedBox(
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(14),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
            child: Row(
              children: [
                Container(
                  width: 24,
                  height: 24,
                  decoration: BoxDecoration(
                    color: dot.withValues(alpha: isDark ? 0.42 : 0.3),
                    borderRadius: BorderRadius.circular(7),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                          letterSpacing: -0.1,
                          color: scheme.onSurface,
                        ),
                      ),
                      const SizedBox(height: 1),
                      Text(
                        '$count 个应用',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 10.5, color: scheme.outline),
                      ),
                    ],
                  ),
                ),
                Icon(
                  Icons.chevron_right_rounded,
                  size: 16,
                  color: scheme.outlineVariant,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 分类应用列表页：按分类与排序查看全部应用。
class CategoryAppsPage extends StatefulWidget {
  /// 创建分类应用列表页。
  const CategoryAppsPage({
    super.key,
    required this.title,
    this.category = '',
    this.sectionKey,
  });

  /// 页面标题，通常是分类名。
  final String title;

  /// 分类名，为空表示不限分类。
  final String category;

  /// 分区标识，为空表示不限分区。
  final String? sectionKey;

  @override
  State<CategoryAppsPage> createState() => _CategoryAppsPageState();
}

class _CategoryAppsPageState extends State<CategoryAppsPage> {
  List<AppSummary> _apps = const [];
  String _sort = 'recent';
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// 按分区、分类与排序条件拉取应用列表。
  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final apps = await AppRepository.instance.listApps(
        type: widget.sectionKey,
        category: widget.category,
        sort: _sort,
      );
      if (!mounted) return;
      setState(() {
        // 服务端已按排序键返回，这里再统一置顶前置
        _apps = pinnedFirst(apps);
        _loading = false;
      });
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

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: _buildBody(),
    );
  }

  /// 按加载状态构建主体。
  Widget _buildBody() {
    final theme = Theme.of(context);

    if (_loading && _apps.isEmpty) {
      return const LoadingView(message: '正在加载应用…');
    }
    if (_error != null && _apps.isEmpty) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }
    if (_apps.isEmpty) {
      return const EmptyView(
        title: '该分类暂无应用',
        subtitle: '换个分类看看，或等待新作品上架',
        icon: Icons.inbox_outlined,
      );
    }

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          pageInset,
          8,
          pageInset,
          bottomNavInset(context),
        ),
        children: [
          Row(
            children: [
              Text(
                '共 ${_apps.length} 款',
                style: TextStyle(
                  fontSize: 12,
                  color: theme.colorScheme.outline,
                ),
              ),
              const Spacer(),
              StoreDropdown<String>(
                value: _sort,
                options: [
                  for (final option in appSortOptions)
                    StoreDropdownOption(value: option.key, label: option.label),
                ],
                onChanged: (value) {
                  setState(() => _sort = value);
                  _load();
                },
                icon: Icons.swap_vert_rounded,
                tooltip: '排序方式',
              ),
            ],
          ),
          const SizedBox(height: 10),
          for (var i = 0; i < _apps.length; i++) ...[
            AppTile(app: _apps[i]),
            if (i != _apps.length - 1) const SizedBox(height: 12),
          ],
        ],
      ),
    );
  }
}
