import 'package:appstore_client/core/design.dart';
import 'package:appstore_client/core/glass.dart';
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
  test('深色实心按钮：玻璃主色配深墨字，对比度达到 4.5:1', () {
    final theme = buildStoreTheme(Brightness.dark);
    final style = theme.filledButtonTheme.style!;
    final fill = style.backgroundColor!.resolve(<WidgetState>{})!;

    expect(theme.colorScheme.onPrimary, GlassColors.dark.accentInk);
    expect(fill, GlassColors.dark.accent);
    expect(
      _contrast(fill, GlassColors.dark.accentInk),
      greaterThanOrEqualTo(4.5),
      reason: '深色主按钮的文字必须达到 WCAG AA 正文标准',
    );
  });

  test('浅色实心按钮保持玻璃主色与白字', () {
    final theme = buildStoreTheme(Brightness.light);
    final fill = theme.filledButtonTheme.style!.backgroundColor!.resolve(
      <WidgetState>{},
    )!;

    expect(fill, AppColors.primary);
    expect(theme.colorScheme.onPrimary, Colors.white);
    expect(_contrast(fill, Colors.white), greaterThanOrEqualTo(4.5));
  });

  test('卡片描边收敛到低透明度，不再是一圈实色白边', () {
    final dark = buildStoreTheme(Brightness.dark);
    final light = buildStoreTheme(Brightness.light);
    expect(dark.colorScheme.outlineVariant.a, lessThanOrEqualTo(0.12));
    expect(light.colorScheme.outlineVariant.a, lessThanOrEqualTo(0.12));
  });

  test('深色弹窗用抬起的实色，与画布不同色且边界可辨', () {
    final dark = buildStoreTheme(Brightness.dark);
    expect(dark.dialogTheme.backgroundColor, GlassColors.dark.solid);
    expect(
      dark.dialogTheme.backgroundColor,
      isNot(dark.scaffoldBackgroundColor),
    );
  });
}
