import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/formatters.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../widgets/app_tile.dart';
import '../widgets/state_views.dart';

/// 排行榜页：按下载量、上架时间与名称对全部应用排序展示。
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

  /// 榜单名次列表，前三名由条目组件使用金银铜配色。
  List<AppSummary> get _ranked {
    final list = List<AppSummary>.from(_apps);
    switch (_board) {
      case 'recent':
        list.sort((a, b) => _publishedAt(b).compareTo(_publishedAt(a)));
      case 'name':
        list.sort((a, b) => a.name.compareTo(b.name));
      default:
        list.sort((a, b) => b.downloadCount.compareTo(a.downloadCount));
    }
    return list;
  }

  /// 取版本发布时间，缺失时回退到应用更新时间。
  String _publishedAt(AppSummary app) {
    final published = app.currentVersion?.publishedAt;
    if (published != null && published.isNotEmpty) return published;
    return app.updatedAt ?? '';
  }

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
            icon: const Icon(Icons.refresh_rounded),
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

  /// 榜单头部：渐变卡片展示收录数量、累计下载与当前榜单说明。
  Widget _buildHeader() {
    final theme = Theme.of(context);

    return Container(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF1E51EE), Color(0xFF5B83FF)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(18),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF1E51EE).withValues(alpha: 0.26),
            blurRadius: 16,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.emoji_events_rounded,
                size: 22,
                color: Colors.white,
              ),
              const SizedBox(width: 8),
              Text(
                '应用仓库排行榜',
                style: theme.textTheme.titleMedium?.copyWith(
                  color: Colors.white,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              _HeaderStat(label: '收录应用', value: '${_apps.length}'),
              Container(
                width: 1,
                height: 26,
                margin: const EdgeInsets.symmetric(horizontal: 16),
                color: Colors.white.withValues(alpha: 0.24),
              ),
              _HeaderStat(
                label: '累计下载',
                value: formatCount(_totalDownloads),
              ),
              const Spacer(),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 9,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.2),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  'TOP ${_apps.length < 3 ? _apps.length : 3}',
                  style: const TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            _hint,
            style: TextStyle(
              fontSize: 11,
              color: Colors.white.withValues(alpha: 0.82),
            ),
          ),
        ],
      ),
    );
  }

  /// 榜单切换胶囊。
  Widget _buildBoardTabs() {
    final scheme = Theme.of(context).colorScheme;

    return Row(
      children: [
        for (final board in _boards) ...[
          Expanded(
            child: GestureDetector(
              onTap: () => setState(() => _board = board.key),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                height: 34,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: _board == board.key
                      ? scheme.primary
                      : scheme.surfaceContainerHighest.withValues(alpha: 0.55),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  board.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: _board == board.key
                        ? FontWeight.w600
                        : FontWeight.w500,
                    color: _board == board.key
                        ? scheme.onPrimary
                        : scheme.onSurfaceVariant,
                  ),
                ),
              ),
            ),
          ),
          if (board != _boards.last) const SizedBox(width: 8),
        ],
      ],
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          value,
          style: const TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w700,
            color: Colors.white,
          ),
        ),
        Text(
          label,
          style: TextStyle(
            fontSize: 10.5,
            color: Colors.white.withValues(alpha: 0.8),
          ),
        ),
      ],
    );
  }
}
