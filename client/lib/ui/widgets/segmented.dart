import 'package:flutter/material.dart';

/// 分段控件：浅灰轨道 + 纸面选中卡，用于排行榜、分类与视图切换。
///
/// 轨道 rgba(120,120,128,.12)、圆角 10、内边距 2；选中项为纸面白卡、
/// 小阴影、墨色 600，文字 12。
class StoreSegmented extends StatelessWidget {
  /// 创建分段控件。
  const StoreSegmented({
    super.key,
    required this.labels,
    required this.index,
    required this.onChanged,
  });

  /// 分段文案，顺序即显示顺序。
  final List<String> labels;

  /// 当前选中下标。
  final int index;

  /// 切换回调，参数为目标下标。
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(
        color: const Color(0xFF787880).withValues(alpha: isDark ? 0.24 : 0.12),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        children: [
          for (var i = 0; i < labels.length; i++)
            Expanded(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: i == index ? null : () => onChanged(i),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  curve: Curves.easeOutCubic,
                  padding: const EdgeInsets.symmetric(vertical: 5),
                  decoration: BoxDecoration(
                    color: i == index ? scheme.surface : Colors.transparent,
                    borderRadius: BorderRadius.circular(8),
                    boxShadow: i == index
                        ? [
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.08),
                              blurRadius: 3,
                              offset: const Offset(0, 1),
                            ),
                          ]
                        : null,
                  ),
                  child: Text(
                    labels[i],
                    textAlign: TextAlign.center,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: i == index
                          ? FontWeight.w600
                          : FontWeight.w400,
                      letterSpacing: -0.1,
                      color: i == index ? scheme.onSurface : scheme.onSurfaceVariant,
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
