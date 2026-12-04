import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Lucide 图标名，只收录导航实际用到的五个。
enum LucideGlyph {
  /// 首页。
  home,

  /// 排行（柱状图）。
  ranking,

  /// 分类（四宫格）。
  category,

  /// 更新（循环箭头）。
  refresh,

  /// 我的（用户）。
  user,
}

/// 按 Lucide 规格（24×24 画布、2px 圆头描边）绘制的矢量图标。
///
/// 不引入 flutter_svg 依赖，直接用 [CustomPaint] 画路径，
/// 保证与 `lucide.dev/icons` 的线条粗细、端点和留白一致。
class LucideIcon extends StatelessWidget {
  /// 创建 Lucide 图标。
  const LucideIcon({
    super.key,
    required this.glyph,
    required this.size,
    required this.color,
  });

  /// 图标形状。
  final LucideGlyph glyph;

  /// 显示边长，内部按 24 单位画布等比缩放。
  final double size;

  /// 描边颜色。
  final Color color;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _LucidePainter(glyph: glyph, color: color),
      ),
    );
  }
}

/// Lucide 路径绘制器。
class _LucidePainter extends CustomPainter {
  const _LucidePainter({required this.glyph, required this.color});

  /// 图标形状。
  final LucideGlyph glyph;

  /// 描边颜色。
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.width / 24;
    canvas.save();
    canvas.scale(scale);

    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    switch (glyph) {
      case LucideGlyph.home:
        // 屋顶与外墙
        canvas.drawPath(
          Path()
            ..moveTo(3, 9)
            ..lineTo(12, 2)
            ..lineTo(21, 9)
            ..lineTo(21, 20)
            ..lineTo(3, 20)
            ..close(),
          stroke,
        );
        // 门洞
        canvas.drawPath(
          Path()
            ..moveTo(9, 22)
            ..lineTo(9, 12)
            ..lineTo(15, 12)
            ..lineTo(15, 22),
          stroke,
        );
      case LucideGlyph.ranking:
        // 三根高度不同的柱子，对应排行
        for (final bar in const [
          (x: 6.0, top: 14.0),
          (x: 12.0, top: 4.0),
          (x: 18.0, top: 10.0),
        ]) {
          canvas.drawLine(
            Offset(bar.x, 20),
            Offset(bar.x, bar.top),
            stroke,
          );
        }
      case LucideGlyph.category:
        // 四宫格，1 单位圆角
        for (final rect in const [
          Rect.fromLTWH(3, 3, 7, 7),
          Rect.fromLTWH(14, 3, 7, 7),
          Rect.fromLTWH(3, 14, 7, 7),
          Rect.fromLTWH(14, 14, 7, 7),
        ]) {
          canvas.drawRRect(
            RRect.fromRectAndRadius(rect, const Radius.circular(1)),
            stroke,
          );
        }
      case LucideGlyph.refresh:
        // 上下两段圆弧与箭头，构成 refresh-cw
        canvas.drawArc(
          Rect.fromLTWH(3, 3, 18, 18),
          -math.pi / 2,
          math.pi * 1.35,
          false,
          stroke,
        );
        canvas.drawPath(
          Path()
            ..moveTo(21, 3)
            ..lineTo(21, 8)
            ..lineTo(16, 8),
          stroke,
        );
        canvas.drawArc(
          Rect.fromLTWH(3, 3, 18, 18),
          math.pi / 2,
          math.pi * 1.35,
          false,
          stroke,
        );
        canvas.drawPath(
          Path()
            ..moveTo(3, 21)
            ..lineTo(3, 16)
            ..lineTo(8, 16),
          stroke,
        );
      case LucideGlyph.user:
        // 头与肩
        canvas.drawCircle(const Offset(12, 8), 5, stroke);
        canvas.drawArc(
          Rect.fromLTWH(4, 13, 16, 16),
          0,
          math.pi,
          false,
          stroke,
        );
    }

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _LucidePainter oldDelegate) =>
      oldDelegate.glyph != glyph || oldDelegate.color != color;
}
