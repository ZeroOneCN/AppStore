import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'design.dart';
import 'glass.dart';

/// 构建玻璃设计主题：半透明表面、1dp 描边、胶囊按钮与全站唯一缓动。
///
/// [brightness] 为浅色或深色模式，返回对应配色。
ThemeData buildStoreTheme(Brightness brightness) {
  final isDark = brightness == Brightness.dark;
  final glass = isDark ? GlassColors.dark : GlassColors.light;

  final scheme =
      ColorScheme.fromSeed(
        seedColor: glass.accent,
        brightness: brightness,
      ).copyWith(
        primary: glass.accent,
        onPrimary: glass.accentInk,
        secondary: glass.accentSoft,
        onSecondary: glass.accentInk,
        surface: glass.background,
        onSurface: glass.text,
        // 深色下把次级文字提亮到 textDim，避免 seed 生成的灰调在近黑底上发虚
        onSurfaceVariant: glass.textDim,
        surfaceContainerHighest: glass.solidRaised,
        outline: glass.textFaint,
        outlineVariant: glass.border,
        surfaceTint: Colors.transparent,
      );

  final base = ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    // 使用系统自带的中文黑体（Noto Sans CJK / 思源黑体，OFL 1.1 可商用），不内置字体文件
    fontFamilyFallback: appFontFallback,
    scaffoldBackgroundColor: glass.background,
  );

  final textTheme = base.textTheme.apply(
    bodyColor: glass.text,
    displayColor: glass.text,
  );

  return base.copyWith(
    textTheme: textTheme.copyWith(
      displaySmall: textTheme.displaySmall?.copyWith(
        fontSize: 32,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.8,
        height: 1.12,
      ),
      headlineSmall: textTheme.headlineSmall?.copyWith(
        fontSize: 26,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.6,
        height: 1.18,
      ),
      titleLarge: textTheme.titleLarge?.copyWith(
        fontSize: 21,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.36,
      ),
      titleMedium: textTheme.titleMedium?.copyWith(
        fontSize: 17,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.2,
      ),
      titleSmall: textTheme.titleSmall?.copyWith(
        fontSize: 15,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.16,
      ),
      bodyLarge: textTheme.bodyLarge?.copyWith(fontSize: 16, height: 1.47),
      bodyMedium: textTheme.bodyMedium?.copyWith(fontSize: 15, height: 1.47),
      bodySmall: textTheme.bodySmall?.copyWith(fontSize: 13, height: 1.4),
      labelLarge: textTheme.labelLarge?.copyWith(
        fontSize: 15,
        fontWeight: FontWeight.w500,
      ),
      labelMedium: textTheme.labelMedium?.copyWith(fontSize: 13),
      labelSmall: textTheme.labelSmall?.copyWith(fontSize: 12),
    ),
    appBarTheme: AppBarThemeData(
      backgroundColor: Colors.transparent,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleSpacing: 20,
      titleTextStyle: textTheme.titleLarge?.copyWith(
        fontSize: 20,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.32,
        color: glass.text,
      ),
      iconTheme: IconThemeData(color: glass.text, size: 21),
      // 状态栏透明，图标颜色跟随主题
      systemOverlayStyle:
          (isDark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark)
              .copyWith(
                statusBarColor: Colors.transparent,
                systemNavigationBarColor: Colors.transparent,
                systemNavigationBarIconBrightness: isDark
                    ? Brightness.light
                    : Brightness.dark,
              ),
    ),
    cardTheme: CardThemeData(
      // 半透明表面：不能用 elevation 叠加色，否则玻璃叠色会被盖成实心
      color: glass.surface,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(GlassRadius.lg),
        side: BorderSide(color: glass.border),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: glass.accent,
        foregroundColor: glass.accentInk,
        disabledBackgroundColor: glass.accent.withValues(alpha: 0.4),
        disabledForegroundColor: glass.accentInk.withValues(alpha: 0.6),
        elevation: 0,
        minimumSize: const Size(0, 44),
        padding: const EdgeInsets.symmetric(horizontal: 22),
        shape: const StadiumBorder(),
        textStyle: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w600,
          letterSpacing: -0.16,
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: glass.accent,
        minimumSize: const Size(0, 44),
        padding: const EdgeInsets.symmetric(horizontal: 20),
        side: BorderSide(color: glass.borderStrong, width: 1),
        shape: const StadiumBorder(),
        textStyle: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w500,
          letterSpacing: -0.16,
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: glass.accent,
        textStyle: const TextStyle(fontSize: 14, letterSpacing: -0.12),
      ),
    ),
    inputDecorationTheme: InputDecorationThemeData(
      filled: true,
      fillColor: glass.surfaceRaised,
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
      hintStyle: TextStyle(color: glass.textFaint, fontSize: 14),
      prefixIconColor: glass.textFaint,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(GlassRadius.md),
        borderSide: BorderSide.none,
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(GlassRadius.md),
        borderSide: BorderSide.none,
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(GlassRadius.md),
        borderSide: BorderSide(color: glass.accent, width: 1.5),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: glass.surfaceRaised,
      selectedColor: glass.accent,
      side: BorderSide(color: glass.border),
      shape: const StadiumBorder(),
      showCheckmark: false,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      labelStyle: TextStyle(fontSize: 12, color: glass.textDim),
    ),
    dialogTheme: DialogThemeData(
      // 弹窗没有采样模糊托底，用实色保证可读
      backgroundColor: glass.solid,
      surfaceTintColor: Colors.transparent,
      insetPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
      actionsPadding: const EdgeInsets.fromLTRB(20, 0, 20, 14),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(GlassRadius.lg),
        side: BorderSide(color: glass.borderStrong),
      ),
      titleTextStyle: textTheme.titleMedium?.copyWith(
        fontSize: 17,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.2,
        color: glass.text,
      ),
      contentTextStyle: TextStyle(
        fontSize: 13.5,
        height: 1.55,
        color: glass.textDim,
      ),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: glass.solidRaised,
      surfaceTintColor: Colors.transparent,
      elevation: 10,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(GlassRadius.md),
        side: BorderSide(color: glass.border),
      ),
      textStyle: TextStyle(fontSize: 13, color: glass.text),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: glass.solid,
      surfaceTintColor: Colors.transparent,
      modalBarrierColor: Colors.black.withValues(alpha: isDark ? 0.6 : 0.32),
      showDragHandle: true,
      dragHandleColor: glass.textFaint.withValues(alpha: 0.6),
      dragHandleSize: const Size(32, 4),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(GlassRadius.lg),
        ),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      // 深色主题用浅底深字，浅色主题用深底白字，两种都保持高对比
      backgroundColor: glass.text,
      contentTextStyle: TextStyle(
        color: isDark ? glass.background : Colors.white,
        fontSize: 13,
      ),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(GlassRadius.md),
      ),
    ),
    dividerTheme: DividerThemeData(color: glass.border, thickness: 1, space: 1),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: glass.accent),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.android: CupertinoPageTransitionsBuilder(),
        TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
      },
    ),
  );
}
