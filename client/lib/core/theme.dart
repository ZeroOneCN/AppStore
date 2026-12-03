import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'design.dart';

/// 构建 Apple 风格主题：单一交互蓝、米白画布、发丝线卡片与胶囊按钮。
///
/// [brightness] 为浅色或深色模式，返回对应配色。
ThemeData buildStoreTheme(Brightness brightness) {
  final isDark = brightness == Brightness.dark;
  final scheme = ColorScheme.fromSeed(
    seedColor: AppColors.primary,
    brightness: brightness,
  ).copyWith(
    primary: isDark ? AppColors.primaryOnDark : AppColors.primary,
    // 深色下同样用白字：原先的 #001428 会在亮蓝胶囊上变成"黑字按钮"
    onPrimary: AppColors.onActionFill,
    secondary: isDark ? AppColors.primaryOnDark : AppColors.primary,
    onSecondary: AppColors.onActionFill,
    onSurface: isDark ? const Color(0xFFF5F5F7) : AppColors.ink,
    surface: isDark ? AppColors.surfaceOnDark : AppColors.parchment,
    outline: isDark ? const Color(0xFF8E8E93) : AppColors.inkMuted,
    // 深色描边从 white24 收到 10%，卡片不再自带一圈白边
    outlineVariant: isDark ? AppColors.hairlineOnDark : AppColors.hairline,
  );

  // 纸面：卡片、分组、输入框；画布：页面底色。两者在明暗上互为衬底
  final surface = isDark ? AppColors.surfaceOnDark : AppColors.parchment;
  final canvas = isDark ? const Color(0xFF0B0B0C) : AppColors.canvas;
  final hairline = isDark ? AppColors.hairlineOnDark : AppColors.hairline;

  final base = ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    // 使用系统自带的中文黑体（Noto Sans CJK / 思源黑体，OFL 1.1 可商用），不内置字体文件
    fontFamilyFallback: appFontFallback,
    scaffoldBackgroundColor: canvas,
  );

  final textTheme = base.textTheme.apply(
    bodyColor: scheme.onSurface,
    displayColor: scheme.onSurface,
  );

  return base.copyWith(
    textTheme: textTheme.copyWith(
      displaySmall: textTheme.displaySmall?.copyWith(
        fontSize: 32,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.6,
        height: 1.1,
      ),
      headlineSmall: textTheme.headlineSmall?.copyWith(
        fontSize: 26,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.5,
        height: 1.15,
      ),
      titleLarge: textTheme.titleLarge?.copyWith(
        fontSize: 21,
        fontWeight: FontWeight.w600,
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
      labelSmall: textTheme.labelSmall?.copyWith(fontSize: 11),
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
      ),
      iconTheme: IconThemeData(color: scheme.onSurface, size: 21),
      // 状态栏透明，图标颜色跟随主题：浅色用深色图标，深色用浅色图标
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
      color: surface,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.card),
        side: BorderSide(color: hairline),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        // 深色下换成更深一档的蓝，白字才有 4.87:1 的对比度
        backgroundColor: AppColors.actionFill(brightness),
        foregroundColor: AppColors.onActionFill,
        disabledBackgroundColor: AppColors.actionFill(
          brightness,
        ).withValues(alpha: 0.4),
        disabledForegroundColor: AppColors.onActionFill.withValues(alpha: 0.7),
        elevation: 0,
        minimumSize: const Size(0, 44),
        padding: const EdgeInsets.symmetric(horizontal: 22),
        shape: const StadiumBorder(),
        textStyle: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w500,
          letterSpacing: -0.16,
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: scheme.primary,
        minimumSize: const Size(0, 44),
        padding: const EdgeInsets.symmetric(horizontal: 20),
        side: BorderSide(color: scheme.primary, width: 1),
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
        foregroundColor: scheme.primary,
        textStyle: const TextStyle(fontSize: 14, letterSpacing: -0.12),
      ),
    ),
    inputDecorationTheme: InputDecorationThemeData(
      filled: true,
      fillColor: isDark ? const Color(0xFF1C1C1E) : AppColors.parchment,
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
      hintStyle: TextStyle(color: scheme.onSurfaceVariant, fontSize: 14),
      prefixIconColor: scheme.onSurfaceVariant,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.pearl),
        borderSide: BorderSide.none,
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.pearl),
        borderSide: BorderSide.none,
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.pearl),
        borderSide: BorderSide(color: scheme.primary, width: 1.5),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: isDark
          ? Colors.white.withValues(alpha: 0.08)
          : AppColors.parchment,
      selectedColor: scheme.primary,
      // 白画布上的纸面胶囊需要发丝线，否则与页面底几乎没有分界
      side: BorderSide(
        color: isDark ? AppColors.hairlineOnDark : AppColors.hairline,
      ),
      shape: const StadiumBorder(),
      showCheckmark: false,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      labelStyle: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
    ),
    dialogTheme: DialogThemeData(
      // 深色下弹窗不能用画布色，否则和背景糊成一片、看不出边界
      backgroundColor: isDark ? AppColors.surfaceRaisedOnDark : canvas,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.card),
      ),
      titleTextStyle: textTheme.titleMedium?.copyWith(
        fontWeight: FontWeight.w600,
      ),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      // 底部弹层比画布亮一级，深色下才看得出"一张纸浮在页面之上"
      backgroundColor: isDark ? AppColors.surfaceOnDark : canvas,
      surfaceTintColor: Colors.transparent,
      modalBarrierColor: Colors.black.withValues(alpha: isDark ? 0.6 : 0.32),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(AppRadius.card),
        ),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: isDark ? const Color(0xFF2C2C2E) : AppColors.ink,
      contentTextStyle: const TextStyle(color: Colors.white, fontSize: 13),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.pearl),
      ),
    ),
    dividerTheme: DividerThemeData(color: hairline, thickness: 1, space: 1),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: scheme.primary),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.android: CupertinoPageTransitionsBuilder(),
        TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
      },
    ),
  );
}
