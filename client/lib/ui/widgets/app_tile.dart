import 'package:flutter/material.dart';

import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../store_actions.dart';
import 'app_icon.dart';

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
  bool _busy = false;

  /// 触发操作：已安装应用直接打开，未安装进入下载页，网页作品打开链接。
  Future<void> _handleAction(bool installed) async {
    if (_busy) return;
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

    setState(() => _busy = true);
    try {
      await installApp(context, app);
      await InstalledAppsService.instance.markInstalled(app.packageName);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final app = widget.app;
    final rank = widget.rank;

    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: () => openAppDetail(context, app),
      // 行本身无底色，全局 Material 的矩形高亮会越过圆角，直接关闭按压着色
      overlayColor: const WidgetStatePropertyAll(Colors.transparent),
      highlightColor: Colors.transparent,
      splashColor: Colors.transparent,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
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
  Widget _buildAction(ColorScheme scheme) {
    final packageName = widget.app.packageName;

    return ValueListenableBuilder<Set<String>>(
      valueListenable: InstalledAppsService.instance.packages,
      builder: (context, installedPackages, _) {
        final installed =
            packageName != null &&
            packageName.isNotEmpty &&
            installedPackages.contains(packageName);
        final isOpen = installed || widget.app.isWeb;

        return _ActionPill(
          label: isOpen ? '打开' : '获取',
          solid: !isOpen,
          busy: _busy,
          onPressed: () => _handleAction(installed),
        );
      },
    );
  }
}

/// 动作胶囊：`solid` 为实心蓝白字，其余为 8% 浅蓝底蓝字。
class _ActionPill extends StatelessWidget {
  const _ActionPill({
    required this.label,
    required this.solid,
    required this.busy,
    required this.onPressed,
  });

  /// 按钮文案。
  final String label;

  /// 是否实心蓝。
  final bool solid;

  /// 是否处于安装中。
  final bool busy;

  /// 点击回调。
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    // 实心底按明暗取色：深色用更深一档的蓝，白字才够对比
    final foreground = solid ? AppColors.onActionFill : scheme.primary;
    final background = solid
        ? AppColors.actionFill(theme.brightness)
        : scheme.primary.withValues(
            alpha: AppColors.tintAlpha(theme.brightness),
          );

    return SizedBox(
      height: 27,
      child: FilledButton(
        onPressed: busy ? null : onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: background,
          foregroundColor: foreground,
          disabledBackgroundColor: background,
          disabledForegroundColor: foreground,
          padding: const EdgeInsets.symmetric(horizontal: 13),
          minimumSize: const Size(0, 27),
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          elevation: 0,
          shape: const StadiumBorder(),
          textStyle: const TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            letterSpacing: -0.1,
          ),
        ),
        child: busy
            ? SizedBox(
                width: 12,
                height: 12,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: foreground,
                ),
              )
            : Text(label),
      ),
    );
  }
}
