import 'package:flutter/material.dart';

import '../../core/design.dart';

/// 下拉选项：泛型值 + 展示文案。
class StoreDropdownOption<T> {
  /// 创建下拉选项。
  const StoreDropdownOption({required this.value, required this.label});

  /// 选项值。
  final T value;

  /// 展示文案。
  final String label;
}

/// Apple 珍珠胶囊风格下拉按钮，统一排序与筛选入口的外观与交互。
class StoreDropdown<T> extends StatelessWidget {
  /// 创建下拉按钮。
  const StoreDropdown({
    super.key,
    required this.value,
    required this.options,
    required this.onChanged,
    this.icon,
    this.tooltip = '选择',
  });

  /// 当前选中值。
  final T value;

  /// 可选项列表。
  final List<StoreDropdownOption<T>> options;

  /// 选择变化回调。
  final ValueChanged<T> onChanged;

  /// 左侧可选图标。
  final IconData? icon;

  /// 长按提示。
  final String tooltip;

  /// 取当前值对应的展示文案，缺失时回退到第一项。
  String get _label {
    for (final option in options) {
      if (option.value == value) return option.label;
    }
    return options.isEmpty ? '' : options.first.label;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final scheme = theme.colorScheme;

    return PopupMenuButton<T>(
      initialValue: value,
      tooltip: tooltip,
      position: PopupMenuPosition.under,
      onSelected: onChanged,
      itemBuilder: (context) => [
        for (final option in options)
          PopupMenuItem<T>(
            value: option.value,
            child: Text(
              option.label,
              style: TextStyle(
                fontSize: 14,
                fontWeight: option.value == value
                    ? FontWeight.w600
                    : FontWeight.w400,
                color: option.value == value ? scheme.primary : null,
              ),
            ),
          ),
      ],
      child: Container(
        height: 34,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF2C2C2E) : AppColors.surfacePearl,
          borderRadius: BorderRadius.circular(AppRadius.pearl),
          border: Border.all(
            color: isDark ? Colors.white.withValues(alpha: 0.14) : AppColors.hairline,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              Icon(icon, size: 15, color: scheme.onSurfaceVariant),
              const SizedBox(width: 5),
            ],
            Text(
              _label,
              style: theme.textTheme.labelMedium?.copyWith(
                fontSize: 13,
                color: scheme.onSurfaceVariant,
                letterSpacing: -0.08,
              ),
            ),
            const SizedBox(width: 3),
            Icon(
              Icons.keyboard_arrow_down_rounded,
              size: 17,
              color: scheme.onSurfaceVariant,
            ),
          ],
        ),
      ),
    );
  }
}
