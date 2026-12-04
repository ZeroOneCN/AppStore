import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../core/app_sort.dart';
import '../../core/design.dart';
import '../../core/glass.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../widgets/app_tile.dart';
import '../widgets/feature_carousel.dart';
import '../widgets/glass_kit.dart';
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
        const SizedBox(height: 14),
        if (featured.isNotEmpty) ...[
          GlassReveal(index: 1, child: FeatureCarousel(apps: featured)),
          const SizedBox(height: 18),
        ],
        SectionHead(
          title: '编辑精选',
          trailing: '全部 ${curated.length} 个',
          onTap: () => widget.onOpenTab(1),
        ),
        const SizedBox(height: 10),
        // 只给首屏前 6 项做入场揭示，长列表其余项直接渲染，避免堆积动画控制器
        for (var i = 0; i < curated.length; i++)
          if (i < 6)
            GlassReveal(
              index: i + 2,
              child: AppTile(app: curated[i]),
            )
          else
            AppTile(app: curated[i]),
      ],
    );
  }
}

/// 首页 Hero：玻璃芯片、标题、副文与收录统计，右上角一团主色光斑。
class _HomeHero extends StatelessWidget {
  const _HomeHero({required this.total, required this.featured});

  /// 收录应用总数。
  final int total;

  /// 当前推荐位数量。
  final int featured;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);

    return GlassPanel(
      raised: true,
      radius: GlassRadius.lg,
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 16),
      child: Stack(
        children: [
          Positioned(
            top: -80,
            right: -60,
            child: IgnorePointer(
              child: Container(
                width: 220,
                height: 220,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      c.accent.withValues(alpha: 0.3),
                      c.accent.withValues(alpha: 0),
                    ],
                    stops: const [0, 0.72],
                  ),
                ),
              ),
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  GlassTag(text: '应用仓库', color: c.accent),
                  const Spacer(),
                  Text(
                    '$total 个作品',
                    style: TextStyle(fontSize: 12, color: c.textFaint),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Text(
                '发现值得安装的应用',
                style: TextStyle(
                  fontSize: 26,
                  fontWeight: FontWeight.w700,
                  letterSpacing: -0.7,
                  height: 1.2,
                  color: c.text,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                '精选独立开发者作品，安装后自动检查更新',
                style: TextStyle(fontSize: 13, height: 1.45, color: c.textDim),
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  _HeroStat(value: '$total', label: '收录应用'),
                  const SizedBox(width: 10),
                  _HeroStat(value: '$featured', label: '今日推荐'),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Hero 内的单个统计块：数值用主色，标签用元信息色。
class _HeroStat extends StatelessWidget {
  const _HeroStat({required this.value, required this.label});

  /// 数值文案。
  final String value;

  /// 说明文案。
  final String label;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(GlassRadius.sm),
        border: Border.all(color: c.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.baseline,
        textBaseline: TextBaseline.alphabetic,
        children: [
          Text(
            value,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: c.accent,
            ),
          ),
          const SizedBox(width: 5),
          Text(label, style: TextStyle(fontSize: 11.5, color: c.textFaint)),
        ],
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
