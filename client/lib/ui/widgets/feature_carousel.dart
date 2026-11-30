import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/formatters.dart';
import '../../data/models.dart';
import '../store_actions.dart';
import 'app_icon.dart';

/// 首页焦点轮播：展示置顶与最新应用，自动切换并带底部指示器。
class FeatureCarousel extends StatefulWidget {
  /// 创建焦点轮播。
  const FeatureCarousel({super.key, required this.apps});

  /// 轮播应用列表，空列表时由调用方跳过渲染。
  final List<AppSummary> apps;

  @override
  State<FeatureCarousel> createState() => _FeatureCarouselState();
}

class _FeatureCarouselState extends State<FeatureCarousel> {
  /// 轮播卡片渐变配色，按索引循环取用。
  static const List<List<Color>> _palettes = [
    [Color(0xFF1E51EE), Color(0xFF5B83FF)],
    [Color(0xFF0F766E), Color(0xFF2DD4BF)],
    [Color(0xFF6D28D9), Color(0xFFA78BFA)],
    [Color(0xFFB45309), Color(0xFFF59E0B)],
  ];

  final PageController _controller = PageController(viewportFraction: 0.92);
  Timer? _timer;
  int _index = 0;

  @override
  void initState() {
    super.initState();
    _startAutoPlay();
  }

  @override
  void didUpdateWidget(covariant FeatureCarousel oldWidget) {
    super.didUpdateWidget(oldWidget);
    // 数据刷新后回到首张并重启轮播，避免索引越界
    if (oldWidget.apps.length != widget.apps.length) {
      _index = 0;
      if (_controller.hasClients) _controller.jumpToPage(0);
      _startAutoPlay();
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  /// 每 4.5 秒自动切换一张，仅一张时不启动定时器。
  void _startAutoPlay() {
    _timer?.cancel();
    if (widget.apps.length <= 1) return;
    _timer = Timer.periodic(const Duration(milliseconds: 4500), (_) {
      if (!mounted || !_controller.hasClients) return;
      final next = (_index + 1) % widget.apps.length;
      _controller.animateToPage(
        next,
        duration: const Duration(milliseconds: 420),
        curve: Curves.easeOutCubic,
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    if (widget.apps.isEmpty) return const SizedBox.shrink();

    return Column(
      children: [
        SizedBox(
          height: 152,
          child: PageView.builder(
            controller: _controller,
            itemCount: widget.apps.length,
            onPageChanged: (index) => setState(() => _index = index),
            itemBuilder: (context, index) {
              final app = widget.apps[index];
              final palette = _palettes[index % _palettes.length];
              return Padding(
                padding: EdgeInsets.only(
                  left: index == 0 ? 0 : 4,
                  right: index == widget.apps.length - 1 ? 0 : 4,
                ),
                child: _FeatureCard(
                  app: app,
                  colors: palette,
                  onTap: () => openAppDetail(context, app),
                ),
              );
            },
          ),
        ),
        if (widget.apps.length > 1) ...[
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 0; i < widget.apps.length; i++)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  margin: const EdgeInsets.symmetric(horizontal: 2),
                  width: i == _index ? 14 : 5,
                  height: 4,
                  decoration: BoxDecoration(
                    color: i == _index
                        ? Theme.of(context).colorScheme.primary
                        : Theme.of(
                            context,
                          ).colorScheme.outlineVariant.withValues(alpha: 0.8),
                    borderRadius: BorderRadius.circular(999),
                  ),
                ),
            ],
          ),
        ],
      ],
    );
  }
}

/// 单张焦点卡片：左侧文案与版本信息，右侧大图标。
class _FeatureCard extends StatelessWidget {
  const _FeatureCard({
    required this.app,
    required this.colors,
    required this.onTap,
  });

  final AppSummary app;
  final List<Color> colors;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final version = app.currentVersion;
    final meta = <String>[
      if (app.category.isNotEmpty) app.category,
      if (version != null) 'v${version.versionName}',
      if (version != null && version.fileSize > 0) formatBytes(version.fileSize),
    ];

    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: colors,
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: colors.first.withValues(alpha: 0.28),
            blurRadius: 14,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 7,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.22),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          app.pinned ? '编辑精选' : '今日推荐',
                          style: const TextStyle(
                            fontSize: 10,
                            color: Colors.white,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        app.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleLarge?.copyWith(
                          color: Colors.white,
                          fontSize: 19,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        app.summary.isEmpty ? '自建应用仓库精选作品' : app.summary,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 11.5,
                          color: Colors.white.withValues(alpha: 0.86),
                          height: 1.3,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Text(
                            meta.isEmpty ? '应用仓库' : meta.join(' · '),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 10.5,
                              color: Colors.white.withValues(alpha: 0.78),
                            ),
                          ),
                          const Spacer(),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 9,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              app.isWeb ? '去看看' : '安装',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: colors.first,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                Container(
                  width: 78,
                  height: 78,
                  padding: const EdgeInsets.all(7),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(22),
                  ),
                  child: AppIcon(
                    name: app.name,
                    iconUrl: app.iconUrl,
                    size: 64,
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
