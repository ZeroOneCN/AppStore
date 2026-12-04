import 'package:flutter/material.dart';

/// 一级页大标题：30 / w700 / 收紧字距，左上起排，替代 AppBar 标题。
///
/// 设计稿把品牌 Logo 从导航与页头撤掉后，一级页只保留这一行文字标题，
/// 右侧可挂数量或状态说明。
class PageTitle extends StatelessWidget {
  /// 创建一级页大标题。
  const PageTitle({super.key, required this.text, this.subtitle});

  /// 标题文案。
  final String text;

  /// 右侧说明，例如条目数量，为空时不展示。
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final subtitleText = subtitle;

    return Padding(
      // 与设计稿一致：标题上方留出一段呼吸空间
      padding: const EdgeInsets.only(top: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.baseline,
        textBaseline: TextBaseline.alphabetic,
        children: [
          Expanded(
            child: Text(
              text,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 30,
                fontWeight: FontWeight.w700,
                letterSpacing: -1.35,
                height: 1.12,
                color: scheme.onSurface,
              ),
            ),
          ),
          if (subtitleText != null)
            Text(
              subtitleText,
              style: TextStyle(
                fontSize: 12,
                letterSpacing: -0.1,
                color: scheme.outline,
              ),
            ),
        ],
      ),
    );
  }
}
