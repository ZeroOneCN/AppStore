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
        // lucide house：圆角外墙 + 门洞，按 SVG 的 2 单位圆角逐段绘制
        canvas.drawPath(
          Path()
            ..moveTo(3, 10)
            ..arcToPoint(
              const Offset(3.709, 8.472),
              radius: const Radius.circular(2),
              clockwise: true,
            )
            ..lineTo(10.709, 2.472)
            ..arcToPoint(
              const Offset(13.291, 2.472),
              radius: const Radius.circular(2),
              clockwise: true,
            )
            ..lineTo(20.291, 8.472)
            ..arcToPoint(
              const Offset(21, 10),
              radius: const Radius.circular(2),
              clockwise: true,
            )
            ..lineTo(21, 19)
            ..arcToPoint(
              const Offset(19, 21),
              radius: const Radius.circular(2),
              clockwise: true,
            )
            ..lineTo(5, 21)
            ..arcToPoint(
              const Offset(3, 19),
              radius: const Radius.circular(2),
              clockwise: true,
            )
            ..close(),
          stroke,
        );
        canvas.drawPath(
          Path()
            ..moveTo(15, 21)
            ..lineTo(15, 13)
            ..arcToPoint(
              const Offset(14, 12),
              radius: const Radius.circular(1),
              clockwise: false,
            )
            ..lineTo(10, 12)
            ..arcToPoint(
              const Offset(9, 13),
              radius: const Radius.circular(1),
              clockwise: false,
            )
            ..lineTo(9, 21),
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
        // lucide cloud-download：云朵、下载箭头与竖线
        canvas.drawPath(
          Path()
            ..moveTo(12, 21)
            ..lineTo(12, 13)
            ..moveTo(5, 16.748)
            ..arcToPoint(
              const Offset(15.71, 9),
              radius: const Radius.circular(7),
              largeArc: true,
              clockwise: true,
            )
            ..lineTo(17.5, 9)
            ..arcToPoint(
              const Offset(19, 17.742),
              radius: const Radius.circular(4.5),
              clockwise: true,
            )
            ..moveTo(9, 18)
            ..lineTo(12, 21)
            ..lineTo(15, 18),
          stroke,
        );
      case LucideGlyph.user:
        // lucide user：肩线与圆头
        canvas.drawPath(
          Path()
            ..moveTo(19, 21)
            ..lineTo(19, 19)
            ..cubicTo(19, 16.79, 17.21, 15, 15, 15)
            ..lineTo(9, 15)
            ..cubicTo(6.79, 15, 5, 16.79, 5, 19)
            ..lineTo(5, 21),
          stroke,
        );
        canvas.drawCircle(const Offset(12, 7), 4, stroke);
    }

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _LucidePainter oldDelegate) =>
      oldDelegate.glyph != glyph || oldDelegate.color != color;
}
