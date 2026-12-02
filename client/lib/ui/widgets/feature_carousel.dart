import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../store_actions.dart';
import 'app_icon.dart';

/// 焦点轮播：Apple 商店卡片风格，纯白卡片 + 发丝线描边，无渐变无阴影。
class FeatureCarousel extends StatefulWidget {
  /// 创建焦点轮播。
  const FeatureCarousel({super.key, required this.apps});

  /// 轮播应用列表，空列表时由调用方跳过渲染。
  final List<AppSummary> apps;

  @override
  State<FeatureCarousel> createState() => _FeatureCarouselState();
}

class _FeatureCarouselState extends State<FeatureCarousel> {
  final PageController _controller = PageController();
  Timer? _timer;
  int _index = 0;
  String? _installing;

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

  /// 每 5 秒自动切换一张，仅一张时不启动定时器。
  void _startAutoPlay() {
    _timer?.cancel();
    if (widget.apps.length <= 1) return;
    _timer = Timer.periodic(const Duration(seconds: 5), (_) {
      if (!mounted || !_controller.hasClients) return;
      final next = (_index + 1) % widget.apps.length;
      _controller.animateToPage(
        next,
        duration: const Duration(milliseconds: 480),
        curve: Curves.easeInOutCubic,
      );
    });
  }

  /// 卡片按钮：已安装应用直接打开，未安装进入下载页，网页作品打开链接。
  Future<void> _handleAction(AppSummary app) async {
    if (_installing != null) return;
    final packageName = app.packageName;

    if (packageName != null &&
        packageName.isNotEmpty &&
        InstalledAppsService.instance.isInstalled(packageName)) {
      final opened = await InstalledAppsService.instance.launch(packageName);
      if (!opened && mounted) openAppDetail(context, app);
      return;
    }

    setState(() => _installing = app.slug);
    try {
      await installApp(context, app);
      await InstalledAppsService.instance.markInstalled(app.packageName);
    } finally {
      if (mounted) setState(() => _installing = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.apps.isEmpty) return const SizedBox.shrink();

    // 卡片高度跟随系统字体缩放增长，避免标题换行后被固定高度裁切
    final factor = MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 1.3);
    final cardHeight = 186 + (factor - 1.0) * 80;

    return Column(
      children: [
        SizedBox(
          height: cardHeight,
          child: PageView.builder(
            controller: _controller,
            itemCount: widget.apps.length,
            onPageChanged: (index) => setState(() => _index = index),
            itemBuilder: (context, index) {
              final app = widget.apps[index];
              return Padding(
                padding: EdgeInsets.only(
                  left: index == 0 ? 0 : 5,
                  right: index == widget.apps.length - 1 ? 0 : 5,
                ),
                child: _FeatureCard(
                  app: app,
                  busy: _installing == app.slug,
                  onAction: () => _handleAction(app),
                  onTap: () => openAppDetail(context, app),
                ),
              );
            },
          ),
        ),
        if (widget.apps.length > 1) ...[
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 0; i < widget.apps.length; i++)
                GestureDetector(
                  onTap: () => _controller.animateToPage(
                    i,
                    duration: const Duration(milliseconds: 320),
                    curve: Curves.easeOutCubic,
                  ),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 240),
                    margin: const EdgeInsets.symmetric(horizontal: 3),
                    width: i == _index ? 18 : 6,
                    height: 4,
                    decoration: BoxDecoration(
                      color: i == _index
                          ? Theme.of(context).colorScheme.primary
                          : Theme.of(
                              context,
                            ).colorScheme.outlineVariant.withValues(alpha: 0.9),
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                    ),
                  ),
                ),
            ],
          ),
        ],
      ],
    );
  }
}

/// 单张焦点卡片：白色底、发丝线描边，安装按钮固定在卡片右下角。
class _FeatureCard extends StatelessWidget {
  const _FeatureCard({
    required this.app,
    required this.busy,
    required this.onAction,
    required this.onTap,
  });

  final AppSummary app;
  final bool busy;
  final VoidCallback onAction;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;
    // 卡片内部文字缩放上限，避免超大字体的机型把标题挤成省略号
    final scaler = TextScaler.linear(
      MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 1.3),
    );
    final version = app.currentVersion;
    final meta = <String>[
      if (app.category.isNotEmpty) app.category,
      if (version != null) 'v${version.versionName}',
      if (version != null && version.fileSize > 0) formatBytes(version.fileSize),
    ];

    return Container(
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(
          color: isDark
              ? Colors.white.withValues(alpha: 0.12)
              : AppColors.hairline,
        ),
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(AppRadius.card),
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.card),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: scheme.primary.withValues(alpha: 0.08),
                              borderRadius: BorderRadius.circular(
                                AppRadius.pill,
                              ),
                            ),
                            child: Text(
                              app.recommendPosition != null
                                  ? '编辑精选'
                                  : app.pinned
                                  ? '置顶推荐'
                                  : '今日推荐',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w600,
                                letterSpacing: -0.06,
                                color: scheme.primary,
                              ),
                            ),
                          ),
                          const SizedBox(height: 9),
                          Text(
                            app.name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            textScaler: scaler,
                            style: theme.textTheme.headlineSmall?.copyWith(
                              fontSize: 25,
                              fontWeight: FontWeight.w600,
                              letterSpacing: -0.5,
                              height: 1.1,
                              color: scheme.onSurface,
                            ),
                          ),
                          const SizedBox(height: 5),
                          Text(
                            app.summary.isEmpty ? '自建应用仓库精选作品' : app.summary,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            textScaler: scaler,
                            style: TextStyle(
                              fontSize: 13,
                              height: 1.4,
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 14),
                    Container(
                      width: 76,
                      height: 76,
                      padding: const EdgeInsets.all(7),
                      decoration: BoxDecoration(
                        color: isDark
                            ? Colors.white.withValues(alpha: 0.06)
                            : AppColors.parchment,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: isDark
                              ? Colors.white.withValues(alpha: 0.1)
                              : AppColors.hairline,
                        ),
                      ),
                      child: AppIcon(
                        name: app.name,
                        iconUrl: app.iconUrl,
                        size: 62,
                      ),
                    ),
                  ],
                ),
                const Spacer(),
                // 底部行：左侧版本信息，右侧安装按钮固定在卡片右下角
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(
                      child: Text(
                        meta.isEmpty ? '应用仓库' : meta.join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 11,
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    ValueListenableBuilder<Set<String>>(
                      valueListenable: InstalledAppsService.instance.packages,
                      builder: (context, installedPackages, _) {
                        final packageName = app.packageName;
                        final installed =
                            packageName != null &&
                            packageName.isNotEmpty &&
                            installedPackages.contains(packageName);
                        return _InstallPill(
                          busy: busy,
                          label: (installed || app.isWeb) ? '打开' : '安装',
                          onPressed: onAction,
                        );
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 卡片右下角的胶囊安装按钮。
class _InstallPill extends StatelessWidget {
  const _InstallPill({
    required this.busy,
    required this.label,
    required this.onPressed,
  });

  final bool busy;
  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 34,
      child: FilledButton(
        onPressed: busy ? null : onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: AppColors.primaryFocus,
          foregroundColor: Colors.white,
          disabledBackgroundColor: AppColors.primaryFocus,
          disabledForegroundColor: Colors.white,
          minimumSize: const Size(76, 34),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          elevation: 0,
          shape: const StadiumBorder(),
          textStyle: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            letterSpacing: -0.1,
          ),
        ),
        child: busy
            ? const SizedBox(
                width: 13,
                height: 13,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: Colors.white,
                ),
              )
            : Text(label),
      ),
    );
  }
}
