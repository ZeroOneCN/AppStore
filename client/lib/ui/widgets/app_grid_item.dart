import 'package:flutter/material.dart';

import '../../core/formatters.dart';
import '../../data/models.dart';
import '../store_actions.dart';
import 'app_icon.dart';

/// 精品推荐网格项：图标、名称与下载量，点击进入详情页。
class AppGridItem extends StatelessWidget {
  /// 创建网格项。
  const AppGridItem({super.key, required this.app});

  /// 应用数据。
  final AppSummary app;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: () => openAppDetail(context, app),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 9, horizontal: 2),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            AppIcon(name: app.name, iconUrl: app.iconUrl, size: 56),
            const SizedBox(height: 7),
            Text(
              app.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium?.copyWith(
                fontSize: 12.5,
                fontWeight: FontWeight.w500,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              app.category.isEmpty
                  ? '${formatCount(app.downloadCount)}次下载'
                  : app.category,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: theme.textTheme.labelSmall?.copyWith(
                fontSize: 10.5,
                color: scheme.outline,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
