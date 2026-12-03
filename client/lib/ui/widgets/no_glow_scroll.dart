import 'package:flutter/material.dart';

/// 关闭边缘光晕与拉伸的滚动行为。
///
/// Android 默认在滚动/切页触边时画一层品牌色光斑（M3 为拉伸），横向切页时
/// 看起来很像焦点高亮；这里统一返回原 child，切页与列表滚动只有位移没有光斑。
class NoGlowScrollBehavior extends MaterialScrollBehavior {
  /// 创建无光晕滚动行为。
  const NoGlowScrollBehavior();

  @override
  Widget buildOverscrollIndicator(
    BuildContext context,
    Widget child,
    ScrollableDetails details,
  ) {
    return child;
  }
}

/// 使用无光晕滚动行为的包装组件。
class NoGlowScroll extends StatelessWidget {
  /// 创建无光晕滚动包装。
  const NoGlowScroll({super.key, required this.child});

  /// 需要去除光晕的子组件。
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ScrollConfiguration(
      behavior: const NoGlowScrollBehavior(),
      child: child,
    );
  }
}
