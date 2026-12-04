import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../core/glass.dart';
import '../../data/models.dart';
import '../../services/install_task_service.dart';
import '../../services/installed_apps_service.dart';
import '../store_actions.dart';
import 'app_icon.dart';
import 'glass_kit.dart';
import 'inline_install.dart';

/// 焦点 Banner：纸面卡片 + 发丝线描边，整卡可点，右下角一个实心蓝胶囊。
///
/// 这是推荐页唯一的实心蓝，因此卡内不再出现第二个蓝色按钮或角标；
/// 右上角放应用图标，让 Banner 一眼能认出是哪个应用，而不只是一段介绍。
class FeatureCarousel extends StatefulWidget {
  /// 创建焦点 Banner。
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

  /// 卡片按钮：已安装应用直接打开，未安装开始下载，网页作品打开链接。
  ///
  /// 下载进度由任务中心推到按钮上，这里不再等待安装结束。
  Future<void> _handleAction(AppSummary app) async {
    final packageName = app.packageName;

    if (packageName != null &&
        packageName.isNotEmpty &&
        InstalledAppsService.instance.isInstalled(packageName)) {
      final opened = await InstalledAppsService.instance.launch(packageName);
      if (!opened && mounted) openAppDetail(context, app);
      return;
    }

    await installApp(context, app);
  }

  @override
  Widget build(BuildContext context) {
    if (widget.apps.isEmpty) return const SizedBox.shrink();

    // 卡片最小高度 158，随系统字体缩放增长；内部文字最大放大 1.3×
    final factor = MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 1.3);
    final cardHeight = 158 + (factor - 1.0) * 150;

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
                child: _FeatureBanner(
                  app: app,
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
                          ? Theme.of(context).colorScheme.onSurface
                          : Theme.of(context).colorScheme.outlineVariant
                                .withValues(alpha: 0.9),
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

/// 单张 Banner：纸面底、18 圆角、发丝线描边，右上角应用图标，右下角实心蓝胶囊。
class _FeatureBanner extends StatelessWidget {
  const _FeatureBanner({
    required this.app,
    required this.onAction,
    required this.onTap,
  });

  final AppSummary app;
  final VoidCallback onAction;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final version = app.currentVersion;
    final kicker = app.recommendPosition != null
        ? '编辑推荐'
        : app.pinned
        ? '置顶推荐'
        : '今日推荐';
    final meta = <String>[
      if (app.category.isNotEmpty) app.category,
      if (version != null) 'v${version.versionName}',
      if (version != null && version.fileSize > 0)
        formatBytes(version.fileSize),
    ];

    return GlassPanel(
      raised: true,
      radius: GlassRadius.lg,
      padding: EdgeInsets.zero,
      onTap: onTap,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(GlassRadius.lg),
        child: Stack(
          children: [
            // 右上角主色光斑：让半透明表面真的有"透出背景"的层次
            Positioned(
              top: -90,
              right: -60,
              child: IgnorePointer(
                child: Container(
                  width: 240,
                  height: 240,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: RadialGradient(
                      colors: [
                        scheme.primary.withValues(alpha: 0.26),
                        scheme.primary.withValues(alpha: 0),
                      ],
                      stops: const [0, 0.72],
                    ),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 13),
              child: MediaQuery.withClampedTextScaling(
                maxScaleFactor: 1.3,
                child: Stack(
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          kicker,
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 1,
                            color: scheme.primary,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Padding(
                          // 右侧给 64 图标留位，标题不压到图标上
                          padding: const EdgeInsets.only(right: 82),
                          child: Text(
                            app.name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 21,
                              fontWeight: FontWeight.w700,
                              letterSpacing: -0.53,
                              height: 1.22,
                              color: scheme.onSurface,
                            ),
                          ),
                        ),
                        const SizedBox(height: 6),
                        Padding(
                          padding: const EdgeInsets.only(right: 82),
                          child: Text(
                            app.summary.isEmpty ? '自建应用仓库精选作品' : app.summary,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 11.5,
                              letterSpacing: -0.1,
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                        ),
                        const Spacer(),
                        Padding(
                          padding: const EdgeInsets.only(top: 14),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Expanded(
                                child: Text(
                                  meta.isEmpty ? '应用仓库' : meta.join(' · '),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    letterSpacing: -0.1,
                                    color: scheme.outline,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 10),
                              ValueListenableBuilder<Set<String>>(
                                valueListenable:
                                    InstalledAppsService.instance.packages,
                                builder: (context, installedPackages, _) {
                                  final packageName = app.packageName;
                                  final installed =
                                      packageName != null &&
                                      packageName.isNotEmpty &&
                                      installedPackages.contains(packageName);
                                  final taskKey = appTaskKey(app);
                                  return ValueListenableBuilder<InstallTask?>(
                                    valueListenable: InstallTaskService.instance
                                        .watch(taskKey),
                                    builder: (context, task, _) {
                                      return _GetPill(
                                        label: (installed || app.isWeb)
                                            ? '打开'
                                            : '获取',
                                        task: task,
                                        onPressed: installTapAction(
                                          task,
                                          taskKey,
                                          onAction,
                                        ),
                                      );
                                    },
                                  );
                                },
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    Positioned(
                      top: 14,
                      right: 0,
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
          ],
        ),
      ),
    );
  }
}

/// Banner 右下角的实心蓝胶囊：高 30，下载中直接显示进度环与百分比。
class _GetPill extends StatelessWidget {
  const _GetPill({
    required this.label,
    required this.task,
    required this.onPressed,
  });

  /// 空闲时的文案。
  final String label;

  /// 当前安装任务，为空表示空闲。
  final InstallTask? task;

  /// 点击回调，为空表示当前阶段不接受点按。
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final fill = AppColors.actionFill(theme.brightness);
    final busy = (task?.busy ?? false) || (task?.pending ?? false);
    final active =
        busy ||
        task?.phase == InstallPhase.needPermission ||
        task?.phase == InstallPhase.failed;

    return SizedBox(
      height: 30,
      child: FilledButton(
        onPressed: busy ? null : onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: fill,
          foregroundColor: AppColors.onActionFill,
          disabledBackgroundColor: fill,
          disabledForegroundColor: AppColors.onActionFill,
          padding: EdgeInsets.symmetric(horizontal: active ? 10 : 15),
          minimumSize: Size(active ? 72 : 0, 30),
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          elevation: 0,
          shape: const StadiumBorder(),
          textStyle: const TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w600,
            letterSpacing: -0.1,
          ),
        ),
        child: InstallPillContent(
          task: task,
          idleLabel: label,
          color: AppColors.onActionFill,
          fontSize: 12.5,
          ringSize: 12,
        ),
      ),
    );
  }
}
