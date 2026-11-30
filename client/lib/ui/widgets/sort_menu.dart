import 'package:flutter/material.dart';

/// 排序选项：key 用于排序判定，label 用于界面展示。
class SortOption {
  /// 创建排序选项。
  const SortOption({required this.key, required this.label});

  /// 排序标识。
  final String key;

  /// 展示文案。
  final String label;
}

/// 通用排序下拉：胶囊按钮展示当前排序，点击选择其他排序方式。
class SortMenu extends StatelessWidget {
  /// 创建排序下拉。
  const SortMenu({
    super.key,
    required this.value,
    required this.onChanged,
    this.options = defaultOptions,
  });

  /// 默认排序项：最近更新、下载最多、名称排序。
  static const List<SortOption> defaultOptions = [
    SortOption(key: 'recent', label: '最近更新'),
    SortOption(key: 'downloads', label: '下载最多'),
    SortOption(key: 'name', label: '名称排序'),
  ];

  /// 当前排序标识。
  final String value;

  /// 排序变化回调。
  final ValueChanged<String> onChanged;

  /// 可选项列表。
  final List<SortOption> options;

  /// 取当前排序的展示文案，缺失时回退为第一项。
  String get _label {
    for (final option in options) {
      if (option.key == value) return option.label;
    }
    return options.isEmpty ? '排序' : options.first.label;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return PopupMenuButton<String>(
      initialValue: value,
      tooltip: '排序方式',
      position: PopupMenuPosition.under,
      onSelected: onChanged,
      itemBuilder: (context) => [
        for (final option in options)
          PopupMenuItem<String>(
            value: option.key,
            child: Text(
              option.label,
              style: TextStyle(
                fontSize: 13,
                fontWeight: option.key == value
                    ? FontWeight.w600
                    : FontWeight.w400,
                color: option.key == value ? scheme.primary : null,
              ),
            ),
          ),
      ],
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: scheme.surface,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: scheme.outlineVariant.withValues(alpha: 0.55),
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              _label,
              style: theme.textTheme.labelMedium?.copyWith(
                fontSize: 12,
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(width: 2),
            Icon(
              Icons.expand_more_rounded,
              size: 15,
              color: scheme.onSurfaceVariant,
            ),
          ],
        ),
      ),
    );
  }
}
