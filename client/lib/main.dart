import 'dart:async';

import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'core/app_config.dart';
import 'core/design.dart';
import 'services/analytics_service.dart';
import 'ui/home_shell.dart';

/// 应用入口：先读取本地保存的服务端地址，再启动界面。
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // 首帧前设置系统栏样式，避免启动阶段状态栏图标与浅色背景同色而看不见
  final isDark =
      WidgetsBinding.instance.platformDispatcher.platformBrightness == Brightness.dark;
  SystemChrome.setSystemUIOverlayStyle(
    (isDark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark).copyWith(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: Colors.transparent,
    ),
  );
  await AppConfig.instance.load();
  // 后台确认上次拉起安装的应用是否已安装完成并上报统计，不阻塞首屏
  unawaited(AnalyticsService.instance.flushPendingInstalls());
  // 扫描本机已安装版本并上报，供后台统计各版本还有多少设备在用
  unawaited(AnalyticsService.instance.reportInstalledVersions());
  runApp(const AppStoreApp());
}

/// 构建 Apple 风格主题：单一交互蓝、米白画布、发丝线卡片与胶囊按钮。
///
/// [brightness] 为浅色或深色模式，返回对应配色。
ThemeData _buildTheme(Brightness brightness) {
  final isDark = brightness == Brightness.dark;
  final scheme = ColorScheme.fromSeed(
    seedColor: AppColors.primary,
    brightness: brightness,
  ).copyWith(
    primary: isDark ? AppColors.primaryOnDark : AppColors.primary,
    onPrimary: isDark ? const Color(0xFF001428) : Colors.white,
    secondary: isDark ? AppColors.primaryOnDark : AppColors.primary,
    onSurface: isDark ? const Color(0xFFF5F5F7) : AppColors.ink,
    surface: isDark ? const Color(0xFF1C1C1E) : AppColors.canvas,
    outline: isDark ? const Color(0xFF8E8E93) : AppColors.inkMuted,
    outlineVariant: isDark ? Colors.white24 : AppColors.hairline,
  );

  final surface = isDark ? const Color(0xFF1C1C1E) : AppColors.canvas;
  final hairline = isDark
      ? Colors.white.withValues(alpha: 0.12)
      : AppColors.hairline;

  final base = ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    scaffoldBackgroundColor: isDark ? Colors.black : AppColors.parchment,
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
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: isDark ? const Color(0xFF0B0B0C) : AppColors.canvas,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      height: 64,
      indicatorColor: Colors.transparent,
      labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          size: 23,
          color: states.contains(WidgetState.selected)
              ? scheme.primary
              : scheme.onSurfaceVariant,
        ),
      ),
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          fontSize: 10.5,
          letterSpacing: -0.02,
          fontWeight: states.contains(WidgetState.selected)
              ? FontWeight.w600
              : FontWeight.w400,
          color: states.contains(WidgetState.selected)
              ? scheme.primary
              : scheme.onSurfaceVariant,
        ),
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
        backgroundColor: scheme.primary,
        foregroundColor: scheme.onPrimary,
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
      side: BorderSide.none,
      shape: const StadiumBorder(),
      showCheckmark: false,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      labelStyle: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: surface,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.card),
      ),
      titleTextStyle: textTheme.titleMedium?.copyWith(
        fontWeight: FontWeight.w600,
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

/// 应用根组件：统一主题、中文本地化与主框架。
class AppStoreApp extends StatelessWidget {
  /// 创建应用根组件。
  const AppStoreApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: '应用仓库',
      debugShowCheckedModeBanner: false,
      theme: _buildTheme(Brightness.light),
      darkTheme: _buildTheme(Brightness.dark),
      themeMode: ThemeMode.system,
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: const [Locale('zh', 'CN'), Locale('en')],
      locale: const Locale('zh', 'CN'),
      home: const HomeShell(),
    );
  }
}
