import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../core/app_sort.dart';
import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../core/glass.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../widgets/app_tile.dart';
import '../widgets/feature_carousel.dart';
import '../widgets/glass_kit.dart';
import '../widgets/section_head.dart';
import '../widgets/state_views.dart';
import 'app_detail_page.dart';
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
    final recommended =
        sorted.where((app) => app.recommendPosition != null).toList()..sort(
          (a, b) => a.recommendPosition!.compareTo(b.recommendPosition!),
        );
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

  /// 今日更新：近 24 小时发布过新版本的应用，按发布时间倒序。
  List<AppSummary> get _todayUpdates {
    final now = DateTime.now();
    final items = _apps.where((app) {
      final published = DateTime.tryParse(
        app.currentVersion?.publishedAt ?? '',
      )?.toLocal();
      if (published == null) return false;
      final diff = now.difference(published);
      return !diff.isNegative && diff < const Duration(hours: 24);
    }).toList();
    items.sort((a, b) {
      final left =
          DateTime.tryParse(a.currentVersion?.publishedAt ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0);
      final right =
          DateTime.tryParse(b.currentVersion?.publishedAt ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0);
      return right.compareTo(left);
    });
    return items;
  }

  /// 打开搜索页。
  void _openSearch() {
    Navigator.of(context)
        .push(MaterialPageRoute<void>(builder: (_) => const SearchPage()));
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
    final today = _todayUpdates;

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.fromLTRB(
        pageInset,
        6,
        pageInset,
        bottomNavInset(context),
      ),
      children: [
        GlassReveal(
          child: _HomeHero(total: _apps.length, featured: featured.length),
        ),
        const SizedBox(height: 12),
        _SearchField(onTap: _openSearch),
        const SizedBox(height: 18),
        if (featured.isNotEmpty) ...[
          FeatureCarousel(apps: featured),
          const SizedBox(height: 16),
        ],
        if (today.isNotEmpty) ...[
          SectionHead(
            title: '今日更新',
            trailing: '近 24 小时 ${today.length} 个',
          ),
          const SizedBox(height: 4),
          for (final app in today.take(3)) _TodayRow(app: app),
          const SizedBox(height: 14),
        ],
        SectionHead(
          title: '编辑精选',
          trailing: '全部 ${curated.length} 个',
          onTap: () => widget.onOpenTab(1),
        ),
        const SizedBox(height: 10),
        // 列表回归内容本身：去掉卡片外框与逐项入场，只留一行一条
        for (final app in curated) AppTile(app: app),
      ],
    );
  }
}

/// 首页 Hero：整宽渐变区，不再套卡片，减少一层容器。
///
/// 玻璃材质只留给轮播与导航；页面主体靠留白与字号建立层级。
class _HomeHero extends StatelessWidget {
  const _HomeHero({required this.total, required this.featured});

  /// 收录应用总数。
  final int total;

  /// 当前推荐位数量。
  final int featured;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);

    return Padding(
      padding: const EdgeInsets.fromLTRB(2, 8, 2, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 6,
                height: 6,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: c.accent,
                ),
              ),
              const SizedBox(width: 7),
              Text(
                '应用仓库',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  letterSpacing: 0.4,
                  color: c.accent,
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Text(
            '发现值得安装的应用',
            style: TextStyle(
              fontSize: 30,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.9,
              height: 1.16,
              color: c.text,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            '精选独立开发者作品，安装后自动检查更新',
            style: TextStyle(fontSize: 13.5, height: 1.45, color: c.textDim),
          ),
          const SizedBox(height: 12),
          Text(
            '$featured 个今日推荐 · $total 个作品在架',
            style: TextStyle(fontSize: 11.5, color: c.textFaint),
          ),
        ],
      ),
    );
  }
}

/// 今日更新一行：应用名 + 新版本 + 发布时间，点击进入详情。
///
/// 不套卡片、不加底色，与「编辑精选」共用同一套列表语言。
class _TodayRow extends StatelessWidget {
  const _TodayRow({required this.app});

  /// 今日发布过新版本的应用。
  final AppSummary app;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);
    final version = app.currentVersion;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () {
        Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => AppDetailPage(slug: app.slug, initialName: app.name),
          ),
        );
      },
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 9),
        child: Row(
          children: [
            Container(
              width: 5,
              height: 5,
              decoration: BoxDecoration(shape: BoxShape.circle, color: c.accent),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                '${app.name} 更新到 v${version?.versionName ?? ''}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 13, color: c.text),
              ),
            ),
            const SizedBox(width: 10),
            Text(
              formatDateTime(version?.publishedAt),
              style: TextStyle(fontSize: 11, color: c.textFaint),
            ),
          ],
        ),
      ),
    );
  }
}

/// 搜索入口：38 高浅灰胶囊，只作导航，不承载输入。
class _SearchField extends StatelessWidget {
  const _SearchField({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Container(
        height: 38,
        padding: const EdgeInsets.symmetric(horizontal: 13),
        decoration: BoxDecoration(
          color: c.surfaceRaised,
          borderRadius: BorderRadius.circular(AppRadius.pill),
          border: Border.all(color: c.border),
        ),
        child: Row(
          children: [
            Icon(Icons.search_rounded, size: 15, color: c.textFaint),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                '搜索应用、开发者',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13.5,
                  letterSpacing: -0.1,
                  color: c.textDim,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
