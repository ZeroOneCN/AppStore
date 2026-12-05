import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_markdown_plus/flutter_markdown_plus.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../core/glass.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/install_service.dart';
import '../../services/download_service.dart';
import '../../services/install_task_service.dart';
import '../../services/installed_apps_service.dart';
import '../widgets/app_icon.dart';
import '../widgets/bottom_fade.dart';
import '../widgets/glass_kit.dart';
import '../widgets/inline_install.dart';
import '../widgets/round_glass_button.dart';
import '../widgets/section_head.dart';
import '../store_actions.dart';
import '../widgets/state_views.dart';
import 'developer_page.dart';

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

  /// 打开开发者主页，查看该开发者名下的全部应用。
  void _openDeveloper(AppDeveloper developer) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => DeveloperPage(developer: developer),
      ),
    );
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
        centerTitle: true,
        title: const Text('详\u2009情'),
        leadingWidth: 56,
        leading: Padding(
          padding: const EdgeInsets.only(left: 12),
          child: RoundGlassButton(
            icon: Icons.arrow_back_ios_new_rounded,
            tooltip: '返回',
            onTap: () => Navigator.of(context).maybePop(),
          ),
        ),
        actions: [
          if (detail != null)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: PopupMenuButton<String>(
                tooltip: '更多',
                offset: const Offset(0, 42),
                color: GlassColors.of(context).solidRaised,
                elevation: 10,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(GlassRadius.md),
                  side: BorderSide(color: GlassColors.of(context).border),
                ),
                onSelected: (value) {
                  if (value == 'share') _copyShareLink(detail);
                },
                itemBuilder: (menuContext) => [
                  PopupMenuItem<String>(
                    value: 'share',
                    height: 44,
                    child: Row(
                      children: [
                        Icon(
                          Icons.link_rounded,
                          size: 18,
                          color: Theme.of(menuContext).colorScheme.onSurfaceVariant,
                        ),
                        const SizedBox(width: 10),
                        const Text('复制链接', style: TextStyle(fontSize: 13)),
                      ],
                    ),
                  ),
                ],
                child: const RoundGlassButton(
                  icon: Icons.more_horiz_rounded,
                ),
              ),
            ),
        ],
      ),
      body: Stack(
        children: [
          Positioned.fill(child: _buildBody(detail)),
          if (detail != null) ...[
            const Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: BottomFade(height: 128),
            ),
            Positioned(
              left: 14,
              right: 14,
              bottom: 14 + MediaQuery.viewPaddingOf(context).bottom,
              // 悬浮胶囊托住整条操作区，避免滚动内容从文字背后穿过
              child: GlassPanel(
                radius: GlassRadius.pill,
                padding: const EdgeInsets.fromLTRB(18, 8, 8, 8),
                child: _buildActionBar(detail),
              ),
            ),
          ],
        ],
      ),
    );
  }

  /// 按加载状态构建页面主体：图标头、截图、这次更新、应用介绍与历史版本。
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
    final bottom = 132 + MediaQuery.viewPaddingOf(context).bottom;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(pageInset, 10, pageInset, bottom),
        children: [
          _buildHeader(detail, release),
          if (detail.screenshots.isNotEmpty) ...[
            const SizedBox(height: 18),
            SizedBox(
              height: 226,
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
                      borderRadius: BorderRadius.circular(GlassRadius.md),
                      child: Image.network(
                        url,
                        width: 126,
                        height: 226,
                        fit: BoxFit.cover,
                        errorBuilder: (context, error, stackTrace) => Container(
                          width: 126,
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
            const SizedBox(height: 20),
            const SectionHead(title: '这次更新'),
            // 用屏幕宽度减去页面边距显式定宽，避免卡片在松约束下缩到文字宽度
            SizedBox(
              width: MediaQuery.sizeOf(context).width - pageInset * 2,
              child: GlassPanel(
                radius: GlassRadius.md,
                shadow: false,
                padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                child: Text(
                  release.changelog,
                  style: theme.textTheme.bodyMedium?.copyWith(height: 1.6),
                ),
              ),
            ),
          ],
          if (detail.description.isNotEmpty) ...[
            const SizedBox(height: 20),
            const SectionHead(title: '应用介绍'),
            MarkdownBody(
              data: detail.description,
              styleSheet: _descriptionMarkdownStyle(theme),
              onTapLink: (text, href, title) {
                if (href == null || href.isEmpty) return;
                InstallService.instance.openUrl(href);
              },
            ),
          ],
          if (_releases.length > 1) ...[
            const SizedBox(height: 20),
            SectionHead(title: '历史版本', trailing: '共 ${_releases.length} 个版本'),
            const SizedBox(height: 4),
            for (final item in _releases)
              InkWell(
                onTap: () => _showVersionDetail(detail, item),
                borderRadius: BorderRadius.circular(GlassRadius.sm),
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
                        item.fileSize > 0 ? formatBytes(item.fileSize) : '—',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.outline,
                        ),
                      ),
                      const SizedBox(width: 8),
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
        ],
      ),
    );
  }

  /// 应用头部：居中图标、名称、开发者与版本/大小/下载三格信息。
  ///
  /// [detail] 为应用详情，[release] 为当前可下载版本。
  Widget _buildHeader(AppDetail detail, ReleaseInfo? release) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final c = GlassColors.of(context);
    final app = detail.app;
    final sizeText = release != null && release.fileSize > 0
        ? formatBytes(release.fileSize)
        : '—';
    final developer = app.developer;
    final category = app.category;

    // 开发者名做成可点入口，点进去看该开发者的全部应用
    final Widget developerLine;
    if (developer != null) {
      developerLine = GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => _openDeveloper(developer),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Flexible(
              child: Text(
                developer.label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w500,
                  color: c.textDim,
                ),
              ),
            ),
            const SizedBox(width: 1),
            if (category.isNotEmpty) ...[
              const SizedBox(width: 3),
              Text(
                '· $category',
                style: TextStyle(fontSize: 11.5, color: c.textFaint),
              ),
            ],
            Icon(
              Icons.chevron_right_rounded,
              size: 14,
              color: c.textFaint,
            ),
          ],
        ),
      );
    } else {
      developerLine = Text(
        [
          '平台官方',
          if (category.isNotEmpty) category,
        ].join(' · '),
        style: TextStyle(fontSize: 11.5, color: c.textFaint),
      );
    }

    return Column(
      children: [
        AppIcon(name: app.name, iconUrl: app.iconUrl, size: 72),
        const SizedBox(height: 12),
        Text(
          app.name,
          textAlign: TextAlign.center,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            letterSpacing: -0.4,
            color: scheme.onSurface,
          ),
        ),
        const SizedBox(height: 4),
        developerLine,
        const SizedBox(height: 14),
        GlassPanel(
          radius: GlassRadius.md,
          shadow: false,
          padding: const EdgeInsets.symmetric(vertical: 11),
          child: Row(
            children: [
              _DetailStat(
                value: release != null ? 'v${release.versionName}' : '—',
                label: '版本',
              ),
              _DetailStat(value: sizeText, label: '大小'),
              _DetailStat(
                value: formatCount(app.downloadCount),
                label: '下载',
              ),
            ],
          ),
        ),
        if (app.tags.isNotEmpty) ...[
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            alignment: WrapAlignment.center,
            children: [
              for (final tag in app.tags) _Badge(text: tag, color: c.textDim),
            ],
          ),
        ],
      ],
    );
  }

  /// 底部浮动操作条：左侧包大小与校验说明，右侧主操作按钮。
  Widget _buildActionBar(AppDetail detail) {
    final release = detail.currentRelease;
    final sizeText = release != null && release.fileSize > 0
        ? formatBytes(release.fileSize)
        : null;
    final c = GlassColors.of(context);

    return Row(
      children: [
        Expanded(
          child: Text(
            sizeText ?? '安装包',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              letterSpacing: -0.13,
              color: c.text,
            ),
          ),
        ),
        SizedBox(width: 128, child: _buildPrimaryAction(detail)),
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
        final idleAction = isInstalled && !hasUpdate
            ? () => _openInstalledApp(packageName)
            : _downloadAndInstall;

        return ValueListenableBuilder<InstallTask?>(
          valueListenable: InstallTaskService.instance.watch(taskKey),
          builder: (context, task, _) {
            return ValueListenableBuilder<Set<String>>(
              valueListenable: DownloadService.instance.completedKeys,
              builder: (context, completed, _) {
                // 已下载完整安装包时显示「安装」；没下载过才是「获取」
                final downloaded = DownloadService.instance.isCompleted(
                  '${detail.app.slug}-${release.versionCode}',
                );
                final idleLabel = hasUpdate
                    ? '更新'
                    : (isInstalled ? '打开' : (downloaded ? '安装' : '获取'));
                return _PrimaryActionButton(
                  label: installTaskDetailLabel(task, idleLabel),
                  task: task,
                  onPressed: installTapAction(task, taskKey, idleAction) ?? () {},
                );
              },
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

/// 应用介绍 Markdown 样式：沿用详情页正文排版，补齐标题、列表、代码与引用。
///
/// [theme] 为当前主题，取正文与语义色保持与页面一致。
/// 返回可直接交给 [MarkdownBody] 的样式表。
MarkdownStyleSheet _descriptionMarkdownStyle(ThemeData theme) {
  final scheme = theme.colorScheme;
  final body = theme.textTheme.bodyMedium?.copyWith(height: 1.7);

  return MarkdownStyleSheet.fromTheme(theme).copyWith(
    p: body,
    h1: theme.textTheme.titleLarge?.copyWith(
      fontWeight: FontWeight.w700,
      height: 1.4,
    ),
    h2: theme.textTheme.titleMedium?.copyWith(
      fontWeight: FontWeight.w700,
      height: 1.4,
    ),
    h3: theme.textTheme.titleSmall?.copyWith(
      fontWeight: FontWeight.w600,
      height: 1.4,
    ),
    h4: theme.textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w600),
    h5: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
    h6: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
    listBullet: body,
    a: body?.copyWith(
      color: scheme.primary,
      decoration: TextDecoration.underline,
      decorationColor: scheme.primary,
    ),
    code: TextStyle(
      fontFamily: 'monospace',
      fontSize: 13,
      backgroundColor: scheme.surfaceContainerHighest.withValues(alpha: 0.6),
    ),
    codeblockPadding: const EdgeInsets.all(12),
    codeblockDecoration: BoxDecoration(
      color: scheme.surfaceContainerHighest.withValues(alpha: 0.5),
      borderRadius: BorderRadius.circular(GlassRadius.sm),
    ),
    blockquote: body?.copyWith(color: scheme.onSurfaceVariant),
    blockquoteDecoration: BoxDecoration(
      border: Border(
        left: BorderSide(
          color: scheme.primary.withValues(alpha: 0.45),
          width: 3,
        ),
      ),
    ),
    blockquotePadding: const EdgeInsets.only(left: 12, top: 4, bottom: 4),
    horizontalRuleDecoration: BoxDecoration(
      border: Border(top: BorderSide(color: theme.dividerColor)),
    ),
  );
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

  /// 当前安装任务，非空时在胶囊底部铺一条细进度线并显示百分比。
  final InstallTask? task;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final busy = task?.busy ?? false;

    return SizedBox(
      height: 46,
      child: Stack(
        children: [
          Positioned.fill(
            child: PrimaryGradient(
              child: FilledButton(
                onPressed: busy ? null : onPressed,
                style: FilledButton.styleFrom(
                  backgroundColor: Colors.transparent,
                  foregroundColor: scheme.onPrimary,
                  disabledBackgroundColor: Colors.transparent,
                  disabledForegroundColor: scheme.onPrimary.withValues(
                    alpha: 0.7,
                  ),
                  padding: EdgeInsets.zero,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                  ),
                  textStyle: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    letterSpacing: -0.1,
                  ),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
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
                  color: scheme.onPrimary.withValues(alpha: 0.9),
                  backgroundColor: scheme.onPrimary.withValues(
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

/// 详情页头部的一格版本信息。
class _DetailStat extends StatelessWidget {
  const _DetailStat({required this.value, required this.label});

  /// 主数值，例如版本号、包大小。
  final String value;

  /// 下方说明。
  final String label;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);
    return Expanded(
      child: Column(
        children: [
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              letterSpacing: -0.28,
              color: c.text,
            ),
          ),
          const SizedBox(height: 1),
          Text(label, style: TextStyle(fontSize: 10, color: c.textFaint)),
        ],
      ),
    );
  }
}

// 圆形按钮已抽取到 round_glass_button.dart。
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
