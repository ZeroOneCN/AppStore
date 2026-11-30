import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/app_sort.dart';
import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../widgets/app_tile.dart';
import '../widgets/state_views.dart';

/// 排行榜页：按下载量、上架时间与名称对全部应用排序展示，置顶始终优先。
class RankPage extends StatefulWidget {
  /// 创建排行榜页。
  const RankPage({super.key});

  @override
  State<RankPage> createState() => _RankPageState();
}

class _RankPageState extends State<RankPage> {
  /// 榜单定义：排序标识、名称与说明。
  static const List<({String key, String label, String hint})> _boards = [
    (key: 'downloads', label: '热门下载', hint: '按累计下载量排序，实时更新'),
    (key: 'recent', label: '最新上架', hint: '按版本发布时间排序，优先展示新作'),
    (key: 'name', label: '全部应用', hint: '按名称排序，便于按首字查找'),
  ];

  List<AppSummary> _apps = const [];
  String _board = 'downloads';
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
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

  /// 当前榜单对应的说明文案。
  String get _hint {
    for (final board in _boards) {
      if (board.key == _board) return board.hint;
    }
    return _boards.first.hint;
  }

  /// 榜单名次列表：置顶应用固定在最前，其余按当前榜单排序。
  List<AppSummary> get _ranked => sortApps(_apps, _board);

  /// 全部应用下载量合计，用于榜单页头部统计。
  int get _totalDownloads =>
      _apps.fold<int>(0, (sum, app) => sum + app.downloadCount);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('排行榜'),
        actions: [
          IconButton(
            onPressed: _load,
            icon: const Icon(Icons.refresh_rounded, size: 20),
            tooltip: '刷新榜单',
          ),
        ],
      ),
      body: _buildBody(),
    );
  }

  /// 按加载状态构建主体。
  Widget _buildBody() {
    if (_loading && _apps.isEmpty) {
      return const LoadingView(message: '正在生成榜单…');
    }
    if (_error != null && _apps.isEmpty) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }

    final ranked = _ranked;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
        children: [
          _buildHeader(),
          const SizedBox(height: 14),
          _buildBoardTabs(),
          const SizedBox(height: 14),
          if (ranked.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 48),
              child: EmptyView(
                title: '榜单暂无应用',
                subtitle: '等待管理员发布应用后自动上榜',
                icon: Icons.emoji_events_outlined,
              ),
            )
          else
            for (var i = 0; i < ranked.length; i++) ...[
              AppTile(app: ranked[i], rank: i + 1),
              if (i != ranked.length - 1) const SizedBox(height: 8),
            ],
          const SizedBox(height: 18),
          Center(
            child: Text(
              _hint,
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

  /// 榜单头部：白色卡片，展示收录数量、累计下载与当前榜单说明。
  Widget _buildHeader() {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Container(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 16),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(
          color: scheme.outlineVariant.withValues(alpha: 0.9),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.emoji_events_rounded, size: 20, color: scheme.primary),
              const SizedBox(width: 8),
              Text(
                '应用仓库排行榜',
                style: theme.textTheme.titleMedium?.copyWith(
                  fontSize: 17,
                  fontWeight: FontWeight.w600,
                  letterSpacing: -0.3,
                  color: scheme.onSurface,
                ),
              ),
              const Spacer(),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                decoration: BoxDecoration(
                  color: scheme.primary.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                ),
                child: Text(
                  'TOP ${_apps.length < 3 ? _apps.length : 3}',
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w600,
                    letterSpacing: -0.06,
                    color: scheme.primary,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              _HeaderStat(label: '收录应用', value: '${_apps.length}'),
              Container(
                width: 1,
                height: 26,
                margin: const EdgeInsets.symmetric(horizontal: 18),
                color: scheme.outlineVariant,
              ),
              _HeaderStat(
                label: '累计下载',
                value: formatCount(_totalDownloads),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            _hint,
            style: TextStyle(
              fontSize: 11.5,
              height: 1.4,
              color: scheme.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }

  /// 榜单切换：Apple 分段控件，选中项为白色滑块。
  Widget _buildBoardTabs() {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      height: 38,
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1C1C1E) : AppColors.parchment,
        borderRadius: BorderRadius.circular(AppRadius.pill),
      ),
      child: Row(
        children: [
          for (final board in _boards)
            Expanded(
              child: GestureDetector(
                onTap: () => setState(() => _board = board.key),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  curve: Curves.easeOutCubic,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: _board == board.key
                        ? (isDark ? const Color(0xFF3A3A3C) : AppColors.canvas)
                        : Colors.transparent,
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                    border: Border.all(
                      color: _board == board.key
                          ? (isDark
                                ? Colors.white.withValues(alpha: 0.12)
                                : AppColors.hairline)
                          : Colors.transparent,
                    ),
                  ),
                  child: Text(
                    board.label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12.5,
                      letterSpacing: -0.1,
                      fontWeight: _board == board.key
                          ? FontWeight.w600
                          : FontWeight.w400,
                      color: _board == board.key
                          ? scheme.onSurface
                          : scheme.onSurfaceVariant,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// 头部统计项：上方数值、下方标签。
class _HeaderStat extends StatelessWidget {
  const _HeaderStat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          value,
          style: theme.textTheme.titleLarge?.copyWith(
            fontSize: 20,
            fontWeight: FontWeight.w600,
            letterSpacing: -0.4,
            color: theme.colorScheme.onSurface,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          label,
          style: theme.textTheme.labelSmall?.copyWith(
            fontSize: 10.5,
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
      ],
    );
  }
}
