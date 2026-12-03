import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../core/app_sort.dart';
import '../../core/design.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../widgets/app_tile.dart';
import '../widgets/feature_carousel.dart';
import '../widgets/page_title.dart';
import '../widgets/section_head.dart';
import '../widgets/state_views.dart';
import 'search_page.dart';

/// 推荐首页：大标题、搜索入口、焦点 Banner 与编辑精选行列表。
///
/// 设计稿的推荐页只有一个实心蓝，就是 Banner 上的「获取」，因此页面里
/// 不再放金刚区、不再放带底色的卡片行，列表直接铺在画布上。
class HomePage extends StatefulWidget {
  /// 创建推荐首页。
  const HomePage({super.key, required this.onOpenTab});

  /// 切换底部标签回调：0 推荐、1 排行、2 分类、3 更新、4 我的。
  final ValueChanged<int> onOpenTab;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  List<AppSummary> _apps = const [];
  bool _loading = true;
  String? _error;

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

  /// 基地址变更后重新拉取应用。
  void _onConfigChanged() {
    if (mounted) _load();
  }

  /// 拉取全部公开应用；列表只在本地排序，切页不再请求。
  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final apps = await AppRepository.instance.listApps();
      if (!mounted) return;
      setState(() {
        _apps = apps;
        _loading = false;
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

  /// 编辑精选：置顶优先，其余按下载量。
  List<AppSummary> get _curated => sortApps(_apps, 'downloads');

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
            if (_loading && _apps.isNotEmpty)
              const LinearProgressIndicator(minHeight: 2),
            Expanded(child: _buildContent()),
          ],
        ),
      ),
    );
  }

  /// 按加载状态构建主体。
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

    return RefreshIndicator(onRefresh: _load, child: _buildRecommend());
  }

  /// 推荐主页：大标题、搜索、焦点 Banner、编辑精选行列表。
  Widget _buildRecommend() {
    final featured = _featured;
    final curated = _curated;

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.fromLTRB(
        pageInset,
        6,
        pageInset,
        bottomNavInset(context),
      ),
      children: [
        const PageTitle(text: '推荐'),
        const SizedBox(height: 12),
        _SearchField(onTap: _openSearch),
        const SizedBox(height: 14),
        if (featured.isNotEmpty) ...[
          FeatureCarousel(apps: featured),
          const SizedBox(height: 18),
        ],
        SectionHead(
          title: '编辑精选',
          trailing: '全部 ${curated.length} 个',
          onTap: () => widget.onOpenTab(1),
        ),
        const SizedBox(height: 12),
        for (var i = 0; i < curated.length; i++) ...[
          AppTile(app: curated[i]),
          if (i != curated.length - 1) const SizedBox(height: 12),
        ],
      ],
    );
  }
}

/// 搜索入口：38 高浅灰胶囊，只作导航，不承载输入。
class _SearchField extends StatelessWidget {
  const _SearchField({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Container(
        height: 38,
        padding: const EdgeInsets.symmetric(horizontal: 13),
        decoration: BoxDecoration(
          color: const Color(0xFF787880).withValues(alpha: isDark ? 0.2 : 0.1),
          borderRadius: BorderRadius.circular(AppRadius.pill),
        ),
        child: Row(
          children: [
            Icon(Icons.search_rounded, size: 15, color: scheme.outline),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                '搜索应用、开发者',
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
    );
  }
}
