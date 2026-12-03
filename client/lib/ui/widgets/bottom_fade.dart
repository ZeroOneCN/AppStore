import 'package:flutter/material.dart';

/// 底部渐隐：让滚动内容在悬浮胶囊之下淡出，而不是被硬边切断。
///
/// 只做视觉过渡，不接收点击，因此包装了 [IgnorePointer]。
class BottomFade extends StatelessWidget {
  /// 创建底部渐隐层。
  const BottomFade({super.key, this.height = 110});

  /// 渐隐区高度，需覆盖胶囊与安全区。
  final double height;

  @override
  Widget build(BuildContext context) {
    // 与页面底色同源，浅色是米白、深色是黑，渐变才能无缝
    final base = Theme.of(context).scaffoldBackgroundColor;

    return IgnorePointer(
      child: RepaintBoundary(
        child: SizedBox(
          height: height,
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.bottomCenter,
                end: Alignment.topCenter,
                colors: [
                  base,
                  base.withValues(alpha: 0.55),
                  base.withValues(alpha: 0),
                ],
                stops: const [0.08, 0.46, 1],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
