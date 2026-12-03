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

/// 分类页：分段切换分区，两列分类卡浏览分类，下方直接铺全部应用行。
class CategoryPage extends StatefulWidget {
  /// 创建分类页。
  const CategoryPage({super.key});

  @override
  State<CategoryPage> createState() => _CategoryPageState();
}

class _CategoryPageState extends State<CategoryPage> {
  /// 分区接口不可用时使用的兜底分区。
  static const List<AppSection> _fallbackSections = [
    AppSection(key: 'ANDROID', name: 'Android', mode: 'RELEASE'),
    AppSection(key: 'WEB', name: '网页作品', mode: 'WEB'),
  ];

  /// 分类色点底色，按索引循环取用，统一 16% 透明度。
  static const List<Color> _dotColors = [
    Color(0xFF0066CC),
    Color(0xFF30B158),
    Color(0xFFFF9500),
    Color(0xFF8E5CF7),
    Color(0xFFE5484D),
    Color(0xFF6B7684),
  ];

  final PageController _pageController = PageController();
  List<AppSummary> _apps = const [];
  List<AppSection> _sections = _fallbackSections;
  bool _loading = true;
  String? _error;
  String? _sectionKey;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  /// 拉取应用与分区数据。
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
        // 分区接口失败时沿用兜底分区
      }
      if (!mounted) return;
      // 分区被后台删除后回到「全部」，避免停留在不存在的页
      final missing =
          _sectionKey != null &&
          !(sections ?? _sections).any((item) => item.key == _sectionKey);
      setState(() {
        _apps = apps;
        if (sections != null) _sections = sections;
        _loading = false;
        if (missing) _sectionKey = null;
      });
      if (missing && _pageController.hasClients) {
        _pageController.jumpToPage(0);
      }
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

  /// 当前分段下标。
  int get _segmentIndex {
    if (_sectionKey == null) return 0;
    for (var i = 0; i < _sections.length; i++) {
      if (_sections[i].key == _sectionKey) return i + 1;
    }
    return 0;
  }

  /// 点分段切换分区：高亮即时更新，内容页平滑横移。
  void _selectSegment(int index) {
    if (index == _segmentIndex) return;
    setState(
      () => _sectionKey = index == 0 ? null : _sections[index - 1].key,
    );
    _pageController.animateToPage(
      index,
      duration: const Duration(milliseconds: 260),
      curve: Curves.easeOutCubic,
    );
  }

  /// 打开指定分区或分类的应用列表。
  void _openList({
    required String title,
    String? sectionKey,
    String? category,
  }) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => CategoryAppsPage(
          title: title,
          sectionKey: sectionKey,
          category: category,
        ),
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
                  StoreSegmented(
                    labels: [
                      '全部',
                      for (final section in _sections) section.name,
                    ],
                    index: _segmentIndex,
                    onChanged: _selectSegment,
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
      child: PageView.builder(
        physics: const PageScrollPhysics().applyTo(const ClampingScrollPhysics()),
        controller: _pageController,
        itemCount: _sections.length + 1,
        onPageChanged: (index) => setState(
          () => _sectionKey = index == 0 ? null : _sections[index - 1].key,
        ),
        itemBuilder: (context, index) => _buildSectionPage(index),
      ),
    );
  }

  /// 单页：分类卡网格 + 该分区全部应用行。
  Widget _buildSectionPage(int index) {
    final sectionKey = index == 0 ? null : _sections[index - 1].key;
    final scoped = sectionKey == null
        ? _apps
        : _apps.where((app) => app.section.key == sectionKey).toList();

    final counts = <String, int>{};
    for (final app in scoped) {
      if (app.category.isEmpty) continue;
      counts[app.category] = (counts[app.category] ?? 0) + 1;
    }
    final keys = counts.keys.toList()..sort();
    final apps = sortApps(scoped, 'recent');

    if (scoped.isEmpty) {
      return const EmptyView(
        title: '该分区暂无应用',
        subtitle: '换个分区看看，或等待新作品上架',
        icon: Icons.inbox_outlined,
      );
    }

    return RefreshIndicator(
      onRefresh: _load,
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
                  color: _dotColors[i % _dotColors.length],
                  onTap: () => _openList(title: name, category: name),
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

/// 分类卡：纸面底 + 发丝线，20 色点、名称与数量。
class _CategoryCard extends StatelessWidget {
  const _CategoryCard({
    required this.name,
    required this.count,
    required this.color,
    required this.onTap,
  });

  final String name;
  final int count;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;

    return DecoratedBox(
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.9)),
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(14),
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
                    color: color.withValues(alpha: 0.16),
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

/// 分类应用列表页：展示指定分区或分类下的应用，支持排序。
class CategoryAppsPage extends StatefulWidget {
  /// 创建分类应用列表页。
  const CategoryAppsPage({
    super.key,
    required this.title,
    this.sectionKey,
    this.category,
  });

  /// 页面标题。
  final String title;

  /// 分区筛选标识。
  final String? sectionKey;

  /// 分类筛选名称。
  final String? category;

  @override
  State<CategoryAppsPage> createState() => _CategoryAppsPageState();
}

class _CategoryAppsPageState extends State<CategoryAppsPage> {
  List<AppSummary> _apps = const [];
  bool _loading = true;
  String? _error;
  String _sort = 'recent';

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
