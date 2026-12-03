import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_sort.dart';
import '../../core/design.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../store_actions.dart';
import '../widgets/app_icon.dart';
import '../widgets/app_tile.dart';
import '../widgets/no_glow_scroll.dart';
import '../widgets/page_title.dart';
import '../widgets/segmented.dart';
import '../widgets/state_views.dart';

/// 排行榜页：`TabBar` + `TabBarView` 共用同一个控制器，指示器与内容天然同步。
///
/// 三个榜单各自保留滚动位置（`AutomaticKeepAliveClientMixin`），左右滑动由
/// `TabBarView` 驱动，指示器跟随手指连续移动，不再出现高亮与内容错位。
class RankPage extends StatefulWidget {
  /// 创建排行榜页。
  const RankPage({super.key});

  @override
  State<RankPage> createState() => _RankPageState();
}

class _RankPageState extends State<RankPage>
    with SingleTickerProviderStateMixin {
  /// 榜单定义：排序标识、名称与说明。
  static const List<({String key, String label, String hint})> _boards = [
    (key: 'downloads', label: '热门下载', hint: '按累计下载量排序，实时更新'),
    (key: 'recent', label: '最新上架', hint: '按版本发布时间排序，优先展示新作'),
    (key: 'name', label: '全部应用', hint: '按名称排序，便于按首字查找'),
  ];

  late final TabController _tabs = TabController(
    length: _boards.length,
    vsync: this,
  );

  List<AppSummary> _apps = const [];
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

  /// 拉取全部应用，榜单排序在本地完成。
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
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(pageInset, 6, pageInset, 0),
              child: Column(
                children: [
                  const PageTitle(text: '排行'),
                  const SizedBox(height: 14),
                  StoreTabBar(
                    controller: _tabs,
                    labels: [for (final board in _boards) board.label],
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

  /// 加载与错误态之外渲染三页榜单。
  Widget _buildBody() {
    if (_loading && _apps.isEmpty) {
      return const LoadingView(message: '正在生成榜单…');
    }
    if (_error != null && _apps.isEmpty) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }

    return NoGlowScroll(
      child: TabBarView(
        controller: _tabs,
        children: [
          for (final board in _boards)
            _BoardView(
              boardKey: board.key,
              hint: board.hint,
              apps: _apps,
              onRefresh: _load,
            ),
        ],
      ),
    );
  }
}

/// 单个榜单页：领奖台 + 第 4 名起的行列表，切走再切回保留滚动位置。
class _BoardView extends StatefulWidget {
  const _BoardView({
    required this.boardKey,
    required this.hint,
    required this.apps,
    required this.onRefresh,
  });

  /// 排序标识。
  final String boardKey;

  /// 榜单说明文案。
  final String hint;

  /// 全量应用。
  final List<AppSummary> apps;

  /// 下拉刷新回调。
  final Future<void> Function() onRefresh;

  @override
  State<_BoardView> createState() => _BoardViewState();
}

class _BoardViewState extends State<_BoardView>
    with AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final ranked = sortApps(widget.apps, widget.boardKey);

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
          if (ranked.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 48),
              child: EmptyView(
                title: '榜单暂无应用',
                subtitle: '等待管理员发布应用后自动上榜',
                icon: Icons.emoji_events_outlined,
              ),
            )
          else ...[
            _Podium(apps: ranked.take(3).toList(growable: false)),
            const SizedBox(height: 16),
            for (var i = 3; i < ranked.length; i++) ...[
              AppTile(app: ranked[i], rank: i + 1),
              if (i != ranked.length - 1) const SizedBox(height: 12),
            ],
          ],
          const SizedBox(height: 18),
          Center(
            child: Text(
              widget.hint,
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

/// 领奖台：三列 1fr / 1.12fr / 1fr，中间第一名略高，卡片底边对齐。
class _Podium extends StatelessWidget {
  const _Podium({required this.apps});

  /// 前三名应用，允许少于 3 个。
  final List<AppSummary> apps;

  @override
  Widget build(BuildContext context) {
    if (apps.isEmpty) return const SizedBox.shrink();

    // 展示顺序 2 / 1 / 3，缺位时用空列补齐，保持中间一列始终最高
    final order = <int?>[1, 0, 2];
    final flex = <int>[100, 112, 100];

    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        for (var slot = 0; slot < order.length; slot++) ...[
          if (slot > 0) const SizedBox(width: 8),
          Expanded(
            flex: flex[slot],
            child: order[slot] != null && order[slot]! < apps.length
                ? _PodiumColumn(
                    app: apps[order[slot]!],
                    rank: order[slot]! + 1,
                    tall: slot == 1,
                  )
                : const SizedBox.shrink(),
          ),
        ],
      ],
    );
  }
}

/// 领奖台单列：纸面卡、序号、38 图标与单行名称。
class _PodiumColumn extends StatelessWidget {
  const _PodiumColumn({
    required this.app,
    required this.rank,
    required this.tall,
  });

  /// 应用数据。
  final AppSummary app;

  /// 名次，1 起。
  final int rank;

  /// 是否为中间一列，增加顶部内边距。
  final bool tall;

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
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: () => openAppDetail(context, app),
          child: Padding(
            padding: EdgeInsets.fromLTRB(8, tall ? 16 : 10, 8, 10),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  rank.toString().padLeft(2, '0'),
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.66,
                    color: scheme.outline,
                  ),
                ),
                const SizedBox(height: 6),
                AppIcon(name: app.name, iconUrl: app.iconUrl, size: 38),
                const SizedBox(height: 5),
                Text(
                  app.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    letterSpacing: -0.1,
                    color: scheme.onSurface,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
