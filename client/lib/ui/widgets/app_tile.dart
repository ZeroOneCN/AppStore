import 'package:flutter/material.dart';

import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../core/glass.dart';
import '../../data/models.dart';
import '../../services/download_service.dart';
import '../../services/install_task_service.dart';
import '../../services/installed_apps_service.dart';
import '../store_actions.dart';
import 'app_icon.dart';
import 'glass_kit.dart';
import 'inline_install.dart';

/// 商店列表行：无卡片、无底色，直接铺在画布上。
///
/// 结构固定为「序号（可选）+ 44 图标 + 名称 / 下载次数与体积 + 右侧动作胶囊」。
/// 未安装应用的「获取」用实心蓝，已安装的「打开」用 8% 浅蓝，一眼能分辨待安装项。
class AppTile extends StatefulWidget {
  /// 创建列表行。
  const AppTile({
    super.key,
    required this.app,
    this.rank,
    this.showAction = true,
  });

  /// 应用数据。
  final AppSummary app;

  /// 排行榜序号，为空时不展示序号列。
  final int? rank;

  /// 是否展示右侧动作，已是最新的行只展示信息。
  final bool showAction;

  @override
  State<AppTile> createState() => _AppTileState();
}

class _AppTileState extends State<AppTile> {
  /// 触发操作：已安装应用直接打开，未安装开始下载，网页作品打开链接。
  ///
  /// 下载进度由 [InstallTaskService] 推到按钮上，这里不再等待安装完成。
  Future<void> _handleAction(bool installed) async {
    final app = widget.app;

    if (installed) {
      final packageName = app.packageName;
      if (packageName != null && packageName.isNotEmpty) {
        final opened = await InstalledAppsService.instance.launch(packageName);
        if (opened) return;
      }
      if (mounted) openAppDetail(context, app);
      return;
    }

    await installApp(context, app);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final app = widget.app;
    final rank = widget.rank;

    return DecoratedBox(
      decoration: BoxDecoration(
        border: Border(
          bottom: BorderSide(color: GlassColors.of(context).border),
        ),
      ),
      child: InkWell(
        onTap: () => openAppDetail(context, app),
        // 行无底色，关闭 Material 的矩形高亮与按压着色
        overlayColor: const WidgetStatePropertyAll(Colors.transparent),
        highlightColor: Colors.transparent,
        splashColor: Colors.transparent,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Row(
            children: [
              if (rank != null) ...[
                SizedBox(
                  width: 20,
                  child: Text(
                    '$rank',
                    maxLines: 1,
                    softWrap: false,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w700,
                      color: scheme.outline,
                    ),
                  ),
                ),
                const SizedBox(width: 9),
              ],
              AppIcon(name: app.name, iconUrl: app.iconUrl, size: 44),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            app.name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w600,
                              letterSpacing: -0.14,
                              color: scheme.onSurface,
                            ),
                          ),
                        ),
                        if (app.pinned) ...[
                          const SizedBox(width: 4),
                          Icon(
                            Icons.push_pin_rounded,
                            size: 11,
                            color: scheme.tertiary,
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 2),
                    _buildMeta(scheme),
                  ],
                ),
              ),
              if (widget.showAction) ...[
                const SizedBox(width: 10),
                _buildAction(scheme),
              ],
            ],
          ),
        ),
      ),
    );
  }

  /// 副信息：下载次数与安装包体积，各带一个小图标；体积未知时只显示下载次数。
  Widget _buildMeta(ColorScheme scheme) {
    final version = widget.app.currentVersion;
    final size = version != null && version.fileSize > 0
        ? formatBytes(version.fileSize)
        : null;

    return Row(
      children: [
        Icon(Icons.download_rounded, size: 11, color: scheme.outline),
        const SizedBox(width: 3),
        Text(
          formatCount(widget.app.downloadCount),
          style: TextStyle(fontSize: 11.5, color: scheme.outline),
        ),
        if (size != null) ...[
          const SizedBox(width: 9),
          Icon(Icons.archive_outlined, size: 11, color: scheme.outline),
          const SizedBox(width: 3),
          Flexible(
            child: Text(
              size,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11.5, color: scheme.outline),
            ),
          ),
        ],
      ],
    );
  }

  /// 右侧动作胶囊：未安装为实心蓝「获取」，已安装为浅蓝「打开」。
  ///
  /// 下载/安装进行中时按钮内直接显示进度环与百分比，点按不再跳页。
  Widget _buildAction(ColorScheme scheme) {
    final app = widget.app;
    final taskKey = appTaskKey(app);

    return ValueListenableBuilder<Set<String>>(
      valueListenable: InstalledAppsService.instance.packages,
      builder: (context, installedPackages, _) {
        final packageName = app.packageName;
        final installed =
            packageName != null &&
            packageName.isNotEmpty &&
            installedPackages.contains(packageName);
        final isOpen = installed || app.isWeb;

        return ValueListenableBuilder<InstallTask?>(
          valueListenable: InstallTaskService.instance.watch(taskKey),
          builder: (context, task, _) {
            final solid = !isOpen && task?.phase != InstallPhase.failed;
            return ValueListenableBuilder<Set<String>>(
              valueListenable: DownloadService.instance.completedKeys,
              builder: (context, completed, _) {
                // 已完整下载过安装包时显示「安装」，避免取消系统安装后又回到「获取」
                final version = app.currentVersion;
                final downloaded =
                    version != null &&
                    DownloadService.instance.isCompleted(
                      '${app.slug}-${version.versionCode}',
                    );
                final idleLabel = isOpen
                    ? '打开'
                    : (downloaded ? '安装' : '获取');
                return _ActionPill(
                  label: idleLabel,
                  solid: solid,
                  task: task,
                  onPressed: installTapAction(
                    task,
                    taskKey,
                    () => _handleAction(installed),
                  ),
                );
              },
            );
          },
        );
      },
    );
  }
}

/// 动作胶囊：`solid` 为实心蓝白字，其余为浅蓝底蓝字。
///
/// 任务进行中时按钮不可点，内容换成进度环 + 百分比；缺权限显示「去授权」，
/// 失败显示「重试」，都直接在这一颗按钮上完成，不再跳转下载页。
class _ActionPill extends StatelessWidget {
  const _ActionPill({
    required this.label,
    required this.solid,
    required this.task,
    required this.onPressed,
  });

  /// 空闲时的文案。
  final String label;

  /// 是否实心蓝。
  final bool solid;

  /// 当前安装任务，为空表示空闲。
  final InstallTask? task;

  /// 点击回调，为空表示当前阶段不接受点按（排队、下载、安装、已完成）。
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    // 实心按钮跟随中性主操作色，文字用 onPrimary 保证对比
    final foreground = solid ? scheme.onPrimary : scheme.primary;
    final background = scheme.primary.withValues(
      alpha: AppColors.tintAlpha(theme.brightness),
    );
    final busy = (task?.busy ?? false) || (task?.pending ?? false);
    final active =
        busy ||
        task?.phase == InstallPhase.needPermission ||
        task?.phase == InstallPhase.failed;
    final progress = task?.progress;

    final button = FilledButton(
      onPressed: busy ? null : onPressed,
      style: FilledButton.styleFrom(
        // 实心态交给外层渐变底，按钮自身保持透明
        backgroundColor: solid ? Colors.transparent : background,
        foregroundColor: foreground,
        disabledBackgroundColor: solid ? Colors.transparent : background,
        disabledForegroundColor: foreground,
        padding: EdgeInsets.symmetric(horizontal: active ? 9 : 13),
        minimumSize: Size(active ? 66 : 0, 27),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        elevation: 0,
        shape: const StadiumBorder(),
        textStyle: const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          letterSpacing: -0.1,
        ),
      ),
      child: InstallPillContent(
        task: task,
        idleLabel: label,
        color: foreground,
      ),
    );

    return SizedBox(
      height: 27,
      child: Stack(
        children: [
          // 按钮本身作为非定位子节点决定 Stack 尺寸，避免只有定位子节点时撑满整行
          solid ? PrimaryGradient(child: button) : button,
          // 下载中用一条从左向右的进度填充替代进度环，宽度始终限制在胶囊内
          if (busy && progress != null)
            Positioned.fill(
              child: IgnorePointer(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(999),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: FractionallySizedBox(
                      widthFactor: progress.clamp(0.0, 1.0),
                      child: ColoredBox(
                        color: solid
                            ? Colors.white.withValues(alpha: 0.24)
                            : scheme.primary.withValues(alpha: 0.18),
                      ),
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
