import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_sort.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../widgets/app_tile.dart';
import '../widgets/section_header.dart';
import '../widgets/state_views.dart';
import '../widgets/store_dropdown.dart';

/// 分类页：按分区与应用分类两个维度浏览全部作品。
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

  /// 分类宫格配色，按索引循环取用。
  static const List<Color> _categoryColors = [
    Color(0xFF1E51EE),
    Color(0xFF0F766E),
    Color(0xFFB45309),
    Color(0xFF7C3AED),
    Color(0xFFBE123C),
    Color(0xFF0369A1),
  ];

  List<AppSummary> _apps = const [];
  List<AppSection> _sections = _fallbackSections;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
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

  /// 统计各分区的应用数量。
  int _countOfSection(String key) =>
      _apps.where((app) => app.section.key == key).length;

  /// 按名称聚合分类及其应用数量，名称保持字典序。
  Map<String, int> get _categoryCounts {
    final counts = <String, int>{};
    for (final app in _apps) {
      if (app.category.isEmpty) continue;
      counts[app.category] = (counts[app.category] ?? 0) + 1;
    }
    final keys = counts.keys.toList()..sort();
    return {for (final key in keys) key: counts[key]!};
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
      appBar: AppBar(
        title: const Text('分类'),
        actions: [
          IconButton(
            onPressed: _load,
            icon: const Icon(Icons.refresh_rounded),
            tooltip: '刷新',
          ),
        ],
      ),
      body: _buildBody(),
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

    final counts = _categoryCounts;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
        children: [
          SectionHeader(
            title: '应用分区',
            subtitle: '按后台维护的分发方式浏览',
          ),
          for (final section in _sections) ...[
            _SectionEntry(
              section: section,
              count: _countOfSection(section.key),
              onTap: () => _openList(
                title: section.name,
                sectionKey: section.key,
              ),
            ),
            const SizedBox(height: 8),
          ],
          const SizedBox(height: 12),
          SectionHeader(
            title: '全部分类',
            subtitle: counts.isEmpty
                ? '尚未设置分类'
                : '共 ${counts.length} 个分类',
          ),
          if (counts.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                '应用暂未设置分类，可先通过上方分区浏览。',
                style: TextStyle(
                  fontSize: 12,
                  color: Theme.of(context).colorScheme.outline,
                ),
              ),
            )
          else
            GridView.count(
              crossAxisCount: 4,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              padding: EdgeInsets.zero,
              mainAxisSpacing: 6,
              crossAxisSpacing: 6,
              childAspectRatio: 0.78,
              children: [
                for (var i = 0; i < counts.length; i++)
                  _CategoryEntry(
                    name: counts.keys.elementAt(i),
                    count: counts.values.elementAt(i),
                    color: _categoryColors[i % _categoryColors.length],
                    onTap: () => _openList(
                      title: counts.keys.elementAt(i),
                      category: counts.keys.elementAt(i),
                    ),
                  ),
              ],
            ),
          const SizedBox(height: 16),
          Center(
            child: Text(
              '分类由应用资料中的分类字段自动汇总',
              style: TextStyle(
                fontSize: 11,
                color: Theme.of(context).colorScheme.outline,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// 分区条目：图标、名称、应用数量与进入箭头。
class _SectionEntry extends StatelessWidget {
  const _SectionEntry({
    required this.section,
    required this.count,
    required this.onTap,
  });

  final AppSection section;
  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Material(
      color: scheme.surface,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 13, 12, 13),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: scheme.outlineVariant.withValues(alpha: 0.4),
            ),
          ),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: scheme.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(13),
                ),
                child: Icon(
                  section.isWeb
                      ? Icons.public_rounded
                      : Icons.android_rounded,
                  size: 21,
                  color: scheme.primary,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      section.name,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      section.isWeb ? '网页作品 · $count 件' : '安装包应用 · $count 款',
                      style: theme.textTheme.labelSmall?.copyWith(
                        fontSize: 11,
                        color: scheme.outline,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(
                Icons.chevron_right_rounded,
                size: 20,
                color: scheme.outline,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 分类宫格项：浅色圆形图标 + 分类名 + 数量。
class _CategoryEntry extends StatelessWidget {
  const _CategoryEntry({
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
    final theme = Theme.of(context);

    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 50,
              height: 50,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.12),
                shape: BoxShape.circle,
              ),
              child: Text(
                name.substring(0, 1),
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w600,
                  color: color,
                ),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall?.copyWith(
                fontSize: 11.5,
                fontWeight: FontWeight.w500,
              ),
            ),
            Text(
              '$count 款',
              style: theme.textTheme.labelSmall?.copyWith(
                fontSize: 10,
                color: theme.colorScheme.outline,
              ),
            ),
          ],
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
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: _buildBody(theme),
    );
  }

  /// 按加载状态构建主体。
  Widget _buildBody(ThemeData theme) {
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
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
        children: [
          Row(
            children: [
              Text(
                '共 ${_apps.length} 款',
                style: theme.textTheme.labelMedium?.copyWith(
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
            if (i != _apps.length - 1) const SizedBox(height: 8),
          ],
        ],
      ),
    );
  }
}
