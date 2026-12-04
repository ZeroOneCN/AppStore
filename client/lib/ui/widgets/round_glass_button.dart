import 'package:flutter/material.dart';

import '../../core/glass.dart';

/// 顶部圆形玻璃按钮：返回、更多等导航动作共用。
///
/// 直径 36、发丝描边，压在透明 AppBar 上也不会糊成一块。
class RoundGlassButton extends StatelessWidget {
  /// 创建圆形玻璃按钮。
  const RoundGlassButton({
    super.key,
    required this.icon,
    this.onTap,
    this.tooltip,
    this.size = 36,
    this.iconSize = 17,
  });

  /// 图标。
  final IconData icon;

  /// 点击回调，为空时只作视觉容器（供 PopupMenuButton 包裹）。
  final VoidCallback? onTap;

  /// 无障碍提示。
  final String? tooltip;

  /// 按钮直径。
  final double size;

  /// 图标边长。
  final double iconSize;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);
    final scheme = Theme.of(context).colorScheme;
    final body = Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: c.surfaceRaised,
        shape: BoxShape.circle,
        border: Border.all(color: c.border),
      ),
      child: Icon(icon, size: iconSize, color: scheme.onSurface),
    );
    final child = onTap == null
        ? body
        : GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: onTap,
            child: body,
          );
    final message = tooltip;
    return message == null ? child : Tooltip(message: message, child: child);
  }
}
