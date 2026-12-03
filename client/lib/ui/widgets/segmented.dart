import 'package:flutter/material.dart';

import '../../core/design.dart';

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
                    // 深色下选中卡用抬起一级的灰，和 TabBar 版保持一致
                    color: i == index
                        ? (isDark
                              ? AppColors.surfaceRaisedOnDark
                              : scheme.surface)
                        : Colors.transparent,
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

/// 与 `TabController` 联动的分段控件：轨道同款，指示器由控制器驱动。
///
/// 指示器与 `TabBarView` 共用同一个 `TabController`，点击与横向滑动都由
/// 同一动画值推进，不会出现高亮和内容各走各的情况；同时关闭涟漪与焦点框，
/// 切换过程只有位移。
class StoreTabBar extends StatelessWidget {
  /// 创建联动分段控件。
  const StoreTabBar({
    super.key,
    required this.controller,
    required this.labels,
  });

  /// 分页控制器，长度必须与文案数量一致。
  final TabController controller;

  /// 分段文案，顺序即显示顺序。
  final List<String> labels;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      height: 34,
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(
        color: const Color(0xFF787880).withValues(alpha: isDark ? 0.24 : 0.12),
        borderRadius: BorderRadius.circular(10),
      ),
      child: TabBar(
        controller: controller,
        dividerColor: Colors.transparent,
        indicatorSize: TabBarIndicatorSize.tab,
        indicatorPadding: EdgeInsets.zero,
        indicator: BoxDecoration(
          color: isDark ? const Color(0xFF3A3A3C) : scheme.surface,
          borderRadius: BorderRadius.circular(8),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: isDark ? 0.3 : 0.08),
              blurRadius: 4,
              offset: const Offset(0, 1),
            ),
          ],
        ),
        splashFactory: NoSplash.splashFactory,
        overlayColor: const WidgetStatePropertyAll(Colors.transparent),
        labelColor: scheme.onSurface,
        unselectedLabelColor: scheme.onSurfaceVariant,
        labelStyle: const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          letterSpacing: -0.1,
        ),
        unselectedLabelStyle: const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w400,
          letterSpacing: -0.1,
        ),
        labelPadding: EdgeInsets.zero,
        tabAlignment: TabAlignment.fill,
        tabs: [
          for (final label in labels) Tab(height: 30, text: label),
        ],
      ),
    );
  }
}
