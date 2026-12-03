import 'package:appstore_client/core/design.dart';
import 'package:appstore_client/core/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// WCAG 相对对比度：两个颜色越接近 1，越看不清。
double _contrast(Color a, Color b) {
  final la = a.computeLuminance();
  final lb = b.computeLuminance();
  final hi = la > lb ? la : lb;
  final lo = la > lb ? lb : la;
  return (hi + 0.05) / (lo + 0.05);
}

void main() {
  test('深色实心按钮：白字配深一档的蓝，对比度达到 4.5:1', () {
    final theme = buildStoreTheme(Brightness.dark);
    final style = theme.filledButtonTheme.style!;
    final fill = style.backgroundColor!.resolve(<WidgetState>{})!;

    expect(theme.colorScheme.onPrimary, AppColors.onActionFill);
    expect(fill, AppColors.actionFillOnDark);
    expect(
      _contrast(fill, AppColors.onActionFill),
      greaterThanOrEqualTo(4.5),
      reason: '深色主按钮的文字必须达到 WCAG AA 正文标准',
    );
  });

  test('浅色实心按钮保持品牌蓝与白字', () {
    final theme = buildStoreTheme(Brightness.light);
    final fill = theme.filledButtonTheme.style!.backgroundColor!.resolve(
      <WidgetState>{},
    )!;

    expect(fill, AppColors.primary);
    expect(theme.colorScheme.onPrimary, Colors.white);
    expect(_contrast(fill, Colors.white), greaterThanOrEqualTo(4.5));
  });

  test('深色卡片描边收敛到 10% 白，不再是一圈白边', () {
    final dark = buildStoreTheme(Brightness.dark);
    expect(dark.colorScheme.outlineVariant.a, lessThanOrEqualTo(0.12));
    // 浅色仍是实心发丝线，画布与纸面靠这一道线分界
    expect(buildStoreTheme(Brightness.light).colorScheme.outlineVariant.a, 1);
  });

  test('深色弹窗与画布不同色，边界可辨', () {
    final dark = buildStoreTheme(Brightness.dark);
    expect(dark.dialogTheme.backgroundColor, AppColors.surfaceRaisedOnDark);
    expect(
      dark.dialogTheme.backgroundColor,
      isNot(dark.scaffoldBackgroundColor),
    );
  });
}
