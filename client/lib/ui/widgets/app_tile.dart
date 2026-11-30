import 'package:flutter/material.dart';

import '../../core/design.dart';
import '../../core/formatters.dart';
import '../../data/models.dart';
import '../store_actions.dart';
import 'app_icon.dart';

/// 商店风格应用条目：图标、名称、辅助信息与右侧安装按钮，支持排行榜序号。
class AppTile extends StatefulWidget {
  /// 创建应用条目。
  const AppTile({super.key, required this.app, this.rank});

  /// 应用数据。
  final AppSummary app;

  /// 排行榜序号，为空时不展示序号列。
  final int? rank;

  @override
  State<AppTile> createState() => _AppTileState();
}

class _AppTileState extends State<AppTile> {
  bool _busy = false;

  /// 触发安装：网页作品直接打开链接，安装包应用进入下载页。
  Future<void> _install() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await installApp(context, widget.app);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 排行榜前三名使用品牌蓝与两级灰阶，其余使用更浅的中性序号色。
  Color _rankColor(ColorScheme scheme, int rank) {
    switch (rank) {
      case 1:
        return scheme.primary;
      case 2:
        return const Color(0xFF7A7A7A);
      case 3:
        return const Color(0xFFB0B0B5);
      default:
        return scheme.outlineVariant;
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final app = widget.app;
    final version = app.currentVersion;
    final rank = widget.rank;

    // 辅助信息只保留最有用的三项，避免条目过高
    final meta = <String>[
      if (app.category.isNotEmpty) app.category,
      if (version != null) 'v${version.versionName}',
      if (version != null && version.fileSize > 0) formatBytes(version.fileSize),
      '${formatCount(app.downloadCount)}次下载',
    ];

    return DecoratedBox(
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(
          color: scheme.outlineVariant.withValues(alpha: 0.9),
        ),
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(AppRadius.card),
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.card),
          onTap: () => openAppDetail(context, app),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 11, 12, 11),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                if (rank != null) ...[
                  SizedBox(
                    width: 24,
                    child: Text(
                      '$rank',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontSize: rank <= 3 ? 19 : 15,
                        fontWeight: rank <= 3 ? FontWeight.w800 : FontWeight.w600,
                        fontStyle: FontStyle.italic,
                        color: _rankColor(scheme, rank),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                ],
                AppIcon(name: app.name, iconUrl: app.iconUrl, size: 50),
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
                              style: theme.textTheme.titleSmall?.copyWith(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w600,
                                letterSpacing: -0.1,
                              ),
                            ),
                          ),
                          if (app.pinned) ...[
                            const SizedBox(width: 4),
                            Icon(
                              Icons.push_pin_rounded,
                              size: 12,
                              color: scheme.tertiary,
                            ),
                          ],
                        ],
                      ),
                      const SizedBox(height: 3),
                      Text(
                        app.summary.isEmpty ? '暂无简介' : app.summary,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          fontSize: 11.5,
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        meta.join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.labelSmall?.copyWith(
                          fontSize: 10.5,
                          color: scheme.outline,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                _buildAction(scheme),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// 右侧操作按钮：安装包应用展示「安装」，网页作品展示「打开」。
  Widget _buildAction(ColorScheme scheme) {
    final isWeb = widget.app.isWeb;
    final background = isWeb
        ? scheme.primary.withValues(alpha: 0.12)
        : scheme.primary;
    final foreground = isWeb ? scheme.primary : scheme.onPrimary;

    return SizedBox(
      width: 62,
      height: 31,
      child: FilledButton(
        onPressed: _busy ? null : _install,
        style: FilledButton.styleFrom(
          backgroundColor: background,
          foregroundColor: foreground,
          disabledBackgroundColor: background,
          disabledForegroundColor: foreground,
          fixedSize: const Size(62, 31),
          padding: EdgeInsets.zero,
          elevation: 0,
          shape: const StadiumBorder(),
          textStyle: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
        ),
        child: _busy
            ? SizedBox(
                width: 13,
                height: 13,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: foreground,
                ),
              )
            : Text(isWeb ? '打开' : '安装'),
      ),
    );
  }
}
