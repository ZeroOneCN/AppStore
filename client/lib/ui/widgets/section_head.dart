import 'package:flutter/material.dart';

/// 分区标题：17 / w600 左标题 + 12 / ink-3 右侧说明，无竖条、无副标题长文本。
class SectionHead extends StatelessWidget {
  /// 创建分区标题。
  const SectionHead({
    super.key,
    required this.title,
    this.trailing,
    this.onTap,
  });

  /// 分区标题文案。
  final String title;

  /// 右侧说明，例如「全部 6 个」。
  final String? trailing;

  /// 右侧说明的点击回调，为空时只作展示。
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final trailingText = trailing;

    Widget? tail;
    if (trailingText != null) {
      final label = Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            trailingText,
            style: TextStyle(
              fontSize: 12,
              letterSpacing: -0.1,
              color: scheme.outline,
            ),
          ),
          if (onTap != null)
            Icon(
              Icons.chevron_right_rounded,
              size: 15,
              color: scheme.outline,
            ),
        ],
      );
      tail = onTap == null
          ? label
          : GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: onTap,
              child: label,
            );
    }

    return Row(
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      children: [
        Expanded(
          child: Text(
            title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w600,
              letterSpacing: -0.34,
              color: scheme.onSurface,
            ),
          ),
        ),
        ?tail,
      ],
    );
  }
}
