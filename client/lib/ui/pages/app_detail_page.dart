import 'package:flutter/material.dart';

import 'package:flutter/services.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/install_service.dart';
import '../../services/install_task_service.dart';
import '../../services/installed_apps_service.dart';
import '../widgets/app_icon.dart';
import '../widgets/bottom_fade.dart';
import '../widgets/glass_kit.dart';
import '../widgets/glass_nav_bar.dart';
import '../widgets/inline_install.dart';
import '../widgets/section_head.dart';
import '../store_actions.dart';
import '../widgets/state_views.dart';

/// 应用详情页：截图、介绍、版本信息与下载安装入口。
class AppDetailPage extends StatefulWidget {
  /// 创建详情页。
  const AppDetailPage({super.key, required this.slug, this.initialName});

  /// 应用访问标识。
  final String slug;

  /// 初始名称，加载完成前用于标题占位。
  final String? initialName;

  @override
  State<AppDetailPage> createState() => _AppDetailPageState();
}

class _AppDetailPageState extends State<AppDetailPage> {
  AppDetail? _detail;
  List<VersionSummary> _releases = const [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// 加载应用详情。
  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final detail = await AppRepository.instance.getApp(widget.slug);
      var releases = detail.releases;
      try {
        // 版本列表接口包含每个版本的更新日志与包信息，失败时回退到详情内置列表
        final full = await AppRepository.instance.listReleases(widget.slug);
        if (full.isNotEmpty) releases = full;
      } catch (_) {
        // 忽略版本列表加载失败，详情页仍可正常使用
      }
      if (!mounted) return;
      setState(() {
        _detail = detail;
        _releases = releases;
        _loading = false;
      });
      // 详情页需要按本机安装状态切换按钮，加载完成后补一次检测
      try {
        await InstalledAppsService.instance.refreshFrom([
          detail.app.packageName,
        ]);
      } catch (_) {
        // 非 Android 环境或原生通道不可用时忽略，按钮保持下载入口
      }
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

  /// 下载当前版本并调起安装。
  /// 开始下载：进度直接显示在底部主按钮上，不再跳转下载页。
  Future<void> _downloadAndInstall() async {
    final detail = _detail;
    final release = detail?.currentRelease;
    if (detail == null || release == null) return;

    await InstallTaskService.instance.start(
      key: releaseTaskKey(
        packageName: detail.packageName ?? detail.app.packageName,
        slug: detail.app.slug,
      ),
      name: detail.app.name,
      slug: detail.app.slug,
      packageName: detail.packageName ?? detail.app.packageName,
      iconUrl: detail.app.iconUrl,
      fileKey: '${detail.app.slug}-${release.versionCode}',
      loadRelease: () async {
        // 每次开始下载前重新取票据，避免使用过期签名地址
        final ticket = await AppRepository.instance.downloadTicket(release.id);
        return release.copyWith(downloadUrl: ticket);
      },
    );
  }

  /// 打开本机已安装的应用，缺少启动入口时给出提示。
  Future<void> _openInstalledApp(String? packageName) async {
    if (packageName == null || packageName.isEmpty) return;
    final opened = await InstalledAppsService.instance.launch(packageName);
    if (!opened && mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('未找到应用启动入口')));
    }
  }

  /// 使用系统浏览器打开网页作品。
  Future<void> _openWeb(String url) async {
    final opened = await InstallService.instance.openUrl(url);
    if (!opened && mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('无法打开该链接')));
    }
  }

  /// 全屏查看截图。
  void _showScreenshot(List<String> images, int index) {
    showDialog<void>(
      context: context,
      builder: (dialogContext) => Dialog(
        backgroundColor: Colors.black,
        insetPadding: const EdgeInsets.all(12),
        child: InteractiveViewer(
          child: Image.network(
            AppConfig.instance.resolve(images[index]).toString(),
            fit: BoxFit.contain,
            errorBuilder: (context, error, stackTrace) => const Padding(
              padding: EdgeInsets.all(24),
              child: Text('截图加载失败', style: TextStyle(color: Colors.white70)),
            ),
          ),
        ),
      ),
    );
  }

  /// 展示指定历史版本的更新日志、包信息、截图与校验值。
  void _showVersionDetail(AppDetail detail, VersionSummary item) {
    final theme = Theme.of(context);
    final isCurrent = detail.currentRelease?.versionCode == item.versionCode;
    final meta = <String>[
      '发布于 ${formatDateTime(item.publishedAt)}',
      if (item.fileSize > 0) formatBytes(item.fileSize),
      if (item.minSdk != null) '最低 Android API ${item.minSdk}',
    ];

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: theme.colorScheme.surface,
      builder: (sheetContext) {
        return SafeArea(
          top: false,
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.sizeOf(sheetContext).height * 0.85,
            ),
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      Text(
                        'v${item.versionName}',
                        style: theme.textTheme.headlineSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(width: 6),
                      Text(
                        '（${item.versionCode}）',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      if (isCurrent) ...[
                        const SizedBox(width: 8),
                        _Badge(text: '当前版本', color: theme.colorScheme.primary),
                      ],
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    meta.join(' · '),
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  if (detail.screenshots.isNotEmpty) ...[
                    const SizedBox(height: 18),
                    Text(
                      '应用截图',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 8),
                    SizedBox(
                      height: 190,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: detail.screenshots.length,
                        separatorBuilder: (context, index) =>
                            const SizedBox(width: 8),
                        itemBuilder: (context, index) {
                          final url = AppConfig.instance
                              .resolve(detail.screenshots[index])
                              .toString();
                          return GestureDetector(
                            onTap: () =>
                                _showScreenshot(detail.screenshots, index),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(12),
                              child: Image.network(
                                url,
                                width: 104,
                                height: 190,
                                fit: BoxFit.cover,
                                errorBuilder: (context, error, stackTrace) =>
                                    Container(
                                      width: 104,
                                      alignment: Alignment.center,
                                      color: theme
                                          .colorScheme
                                          .surfaceContainerHighest,
                                      child: const Icon(
                                        Icons.broken_image_outlined,
                                      ),
                                    ),
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                  ],
                  const SizedBox(height: 18),
                  Text(
                    '更新日志',
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    item.changelog.isEmpty ? '该版本未填写更新日志' : item.changelog,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      height: 1.6,
                      color: item.changelog.isEmpty
                          ? theme.colorScheme.outline
                          : null,
                    ),
                  ),
                  const SizedBox(height: 20),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.tonal(
                      onPressed: () => Navigator.of(sheetContext).pop(),
                      child: const Text('关闭'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final detail = _detail;

    return Scaffold(
      // 内容从底部操作条下方穿过，靠底部渐隐过渡，而不是被硬边切断
      extendBody: true,
      appBar: AppBar(
        title: Text(detail?.app.name ?? widget.initialName ?? '应用详情'),
      ),
      body: Stack(
        children: [
          // 详情页沿用玻璃底：光斑与一级页一致，二级页不再是一块纯色底
          Positioned.fill(child: GlassBackdrop(child: _buildBody(detail))),
          if (detail != null) ...[
            const Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: BottomFade(height: 104),
            ),
            Positioned(
              left: 18,
              right: 18,
              bottom: 16 + MediaQuery.viewPaddingOf(context).bottom,
              child: _buildActionBar(detail),
            ),
          ],
        ],
      ),
    );
  }

  /// 按加载状态构建页面主体。
  Widget _buildBody(AppDetail? detail) {
    if (_loading && detail == null) {
      return const LoadingView(message: '正在加载详情…');
    }
    if (_error != null && detail == null) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }
    if (detail == null) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final release = detail.currentRelease;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          pageInset,
          8,
          pageInset,
          bottomNavInset(context),
        ),
        children: [
          _buildHeader(detail, release),
          if (detail.description.isNotEmpty) ...[
            const SizedBox(height: 22),
            const SectionHead(title: '应用介绍'),
            Text(
              detail.description,
              style: theme.textTheme.bodyMedium?.copyWith(height: 1.6),
            ),
          ],
          if (detail.screenshots.isNotEmpty) ...[
            const SizedBox(height: 22),
            const SectionHead(title: '截图'),
            SizedBox(
              height: 240,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: detail.screenshots.length,
                separatorBuilder: (context, index) => const SizedBox(width: 8),
                itemBuilder: (context, index) {
                  final url = AppConfig.instance
                      .resolve(detail.screenshots[index])
                      .toString();
                  return GestureDetector(
                    onTap: () => _showScreenshot(detail.screenshots, index),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(14),
                      child: Image.network(
                        url,
                        width: 132,
                        height: 240,
                        fit: BoxFit.cover,
                        errorBuilder: (context, error, stackTrace) => Container(
                          width: 132,
                          alignment: Alignment.center,
                          color: theme.colorScheme.surfaceContainerHighest,
                          child: const Icon(Icons.broken_image_outlined),
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
          if (release != null && release.changelog.isNotEmpty) ...[
            const SizedBox(height: 22),
            SectionHead(title: '更新日志 · v${release.versionName}'),
            Text(
              release.changelog,
              style: theme.textTheme.bodyMedium?.copyWith(height: 1.6),
            ),
          ],
          if (_releases.length > 1) ...[
            const SizedBox(height: 22),
            SectionHead(title: '历史版本', trailing: '共 ${_releases.length} 个版本'),
            Column(
              children: [
                Align(
                  alignment: Alignment.centerLeft,
                  child: Text(
                    '点击任意版本查看更新日志、截图与包信息',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.outline,
                    ),
                  ),
                ),
                const SizedBox(height: 4),
                for (final item in _releases)
                  InkWell(
                    onTap: () => _showVersionDetail(detail, item),
                    borderRadius: BorderRadius.circular(10),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 9),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              'v${item.versionName}（${item.versionCode}）',
                              style: theme.textTheme.bodyMedium,
                            ),
                          ),
                          Text(
                            formatDateTime(item.publishedAt),
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.colorScheme.outline,
                            ),
                          ),
                          const SizedBox(width: 4),
                          Icon(
                            Icons.chevron_right_rounded,
                            size: 18,
                            color: theme.colorScheme.outline,
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  /// 应用头部：图标、名称、开发者、版本信息、标签与简介，采用商店式左对齐布局。
  ///
  /// [detail] 为应用详情，[release] 为当前可下载版本，用于展示版本与包大小。
  Widget _buildHeader(AppDetail detail, ReleaseInfo? release) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final app = detail.app;
    final sizeText = (release != null && release.fileSize > 0)
        ? formatBytes(release.fileSize)
        : null;
    final meta = <String>[
      if (release != null) 'v${release.versionName}',
      ?sizeText,
      '${formatCount(app.downloadCount)}次下载',
    ];

    // hero 平铺在画布上，不套卡片：图标、名称与一行元信息紧贴左边缘
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            AppIcon(name: app.name, iconUrl: app.iconUrl, size: 62),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    app.name,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.headlineSmall?.copyWith(
                      fontSize: 17,
                      fontWeight: FontWeight.w600,
                      letterSpacing: -0.34,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    meta.join(' · '),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11.5,
                      letterSpacing: -0.1,
                      color: scheme.outline,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Row(
                    children: [
                      Icon(
                        Icons.person_outline_rounded,
                        size: 12,
                        color: scheme.outline,
                      ),
                      const SizedBox(width: 3),
                      Flexible(
                        child: Text(
                          app.developer?.label ?? '平台官方',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 11, color: scheme.outline),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
        if (app.category.isNotEmpty || app.pinned || app.tags.isNotEmpty) ...[
          const SizedBox(height: 12),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              _Badge(
                text: app.section.name,
                // 深色下墨色徽标等于隐形，分区名改用当前模式的前景色
                color: app.isWeb ? const Color(0xFF0066CC) : scheme.onSurface,
              ),
              if (app.category.isNotEmpty)
                _Badge(text: app.category, color: scheme.primary),
              if (app.pinned) _Badge(text: '置顶', color: scheme.primary),
              ...app.tags.map(
                (tag) => _Badge(text: tag, color: scheme.onSurfaceVariant),
              ),
            ],
          ),
        ],
        if (app.summary.isNotEmpty) ...[
          const SizedBox(height: 10),
          Text(
            app.summary,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: scheme.onSurfaceVariant,
              height: 1.5,
            ),
          ),
        ],
      ],
    );
  }

  /// 底部浮动操作条：主操作实心蓝胶囊 + 右侧玻璃分享按钮。
  ///
  /// 设计稿把详情页动作从页内卡片移到贴底操作条：主按钮常驻可点，
  /// 不会随内容滚出视野，也与一级页的悬浮胶囊处在同一高度。
  Widget _buildActionBar(AppDetail detail) {
    return Row(
      children: [
        Expanded(child: _buildPrimaryAction(detail)),
        const SizedBox(width: 9),
        _GlassShareButton(onTap: () => _copyShareLink(detail)),
      ],
    );
  }

  /// 主操作：网页作品为「打开作品」，已装为「打开」，有新版为「更新」，否则「安装」。
  Widget _buildPrimaryAction(AppDetail detail) {
    final release = detail.currentRelease;

    if (detail.app.isWeb) {
      return _PrimaryActionButton(
        label: '打开作品',
        onPressed: detail.webUrl == null
            ? null
            : () => _openWeb(detail.webUrl!),
      );
    }
    if (release == null) {
      return const _PrimaryActionButton(label: '暂无安装包', onPressed: null);
    }

    final taskKey = releaseTaskKey(
      packageName: detail.packageName ?? detail.app.packageName,
      slug: detail.app.slug,
    );

    return ValueListenableBuilder<Map<String, int>>(
      valueListenable: InstalledAppsService.instance.versions,
      builder: (context, versions, _) {
        final packageName = detail.app.packageName;
        final installedCode = versions[packageName];
        final isInstalled = installedCode != null;
        final hasUpdate = isInstalled && installedCode < release.versionCode;
        final idleLabel = hasUpdate ? '更新' : (isInstalled ? '打开' : '安装');
        final idleAction = isInstalled && !hasUpdate
            ? () => _openInstalledApp(packageName)
            : _downloadAndInstall;

        return ValueListenableBuilder<InstallTask?>(
          valueListenable: InstallTaskService.instance.watch(taskKey),
          builder: (context, task, _) {
            return _PrimaryActionButton(
              label: installTaskDetailLabel(task, idleLabel),
              task: task,
              onPressed: installTapAction(task, taskKey, idleAction) ?? () {},
            );
          },
        );
      },
    );
  }

  /// 复制应用分享链接到剪贴板。
  Future<void> _copyShareLink(AppDetail detail) async {
    final url = '${AppConfig.instance.baseUrl}/apps/${detail.app.slug}';
    await Clipboard.setData(ClipboardData(text: url));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('链接已复制'),
        behavior: SnackBarBehavior.floating,
        // 浮在底部操作条之上，避免提示遮住刚点的分享按钮
        margin: EdgeInsets.fromLTRB(16, 0, 16, 78),
      ),
    );
  }
}

/// 详情页主操作：46 高实心胶囊，全屏唯一一处实心蓝。
class _PrimaryActionButton extends StatelessWidget {
  const _PrimaryActionButton({
    required this.label,
    required this.onPressed,
    this.task,
  });

  /// 按钮文案。
  final String label;

  /// 点击回调，为空时按钮置灰不可点。
  final VoidCallback? onPressed;

  /// 当前安装任务，非空时在文案前加一个进度环并铺一条底部进度线。
  final InstallTask? task;

  @override
  Widget build(BuildContext context) {
    final busy = task?.busy ?? false;

    return SizedBox(
      height: 46,
      child: Stack(
        children: [
          Positioned.fill(
            child: FilledButton(
              onPressed: busy ? null : onPressed,
              style: FilledButton.styleFrom(
                padding: EdgeInsets.zero,
                disabledBackgroundColor: AppColors.actionFill(
                  Theme.of(context).brightness,
                ),
                disabledForegroundColor: AppColors.onActionFill,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                ),
                textStyle: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  letterSpacing: -0.1,
                ),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (busy) ...[
                    SizedBox(
                      width: 15,
                      height: 15,
                      child: CircularProgressIndicator(
                        value: task?.progress,
                        strokeWidth: 2,
                        color: AppColors.onActionFill,
                        backgroundColor: AppColors.onActionFill.withValues(
                          alpha: 0.3,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                  ],
                  Flexible(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
            ),
          ),
          // 下载阶段在胶囊底部补一条细进度线，百分比之外再给一个整体感知
          if (busy && task?.phase == InstallPhase.downloading)
            Positioned(
              left: 22,
              right: 22,
              bottom: 6,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(1),
                child: LinearProgressIndicator(
                  value: task?.progress,
                  minHeight: 2,
                  color: AppColors.onActionFill.withValues(alpha: 0.9),
                  backgroundColor: AppColors.onActionFill.withValues(
                    alpha: 0.22,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// 玻璃分享按钮：详情页唯一新增的玻璃元素，与导航胶囊共用档位与降档策略。
class _GlassShareButton extends StatelessWidget {
  const _GlassShareButton({required this.onTap});

  /// 点击回调。
  final VoidCallback onTap;

  /// 直径，与主按钮等高。
  static const double _size = 46;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final ink = isDark ? AppColors.navPillOnDark : AppColors.navPill;

    return ValueListenableBuilder<int>(
      valueListenable: GlassQuality.instance.steps,
      builder: (context, steps, _) {
        final tier = GlassNavBar.effectiveTier(
          GlassNavBar.resolveTier(context),
          steps,
        );
        return RepaintBoundary(
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(_size / 2),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: isDark ? 0.45 : 0.12),
                  blurRadius: 14,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
            child: SizedBox(
              width: _size,
              height: _size,
              child: Stack(
                children: [
                  Positioned.fill(
                    child: GlassSurface(
                      tier: tier,
                      isDark: isDark,
                      blurring: tier != GlassTier.opaque,
                      radius: _size / 2,
                    ),
                  ),
                  Positioned.fill(
                    child: Material(
                      color: Colors.transparent,
                      shape: const CircleBorder(),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        onTap: onTap,
                        child: Icon(
                          Icons.ios_share_rounded,
                          size: 19,
                          color: ink,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

/// 小号标签。
class _Badge extends StatelessWidget {
  const _Badge({required this.text, required this.color});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11,
          color: color,
          fontWeight: FontWeight.w500,
        ),
      ),
    );
  }
}
