import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'core/app_config.dart';
import 'core/app_messenger.dart';
import 'core/theme.dart';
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
  runApp(const AppStoreApp());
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
      // 全局提示入口：下载安装流程在后台推进，没有页面上下文
      scaffoldMessengerKey: appMessengerKey,
      theme: buildStoreTheme(Brightness.light),
      darkTheme: buildStoreTheme(Brightness.dark),
      themeMode: ThemeMode.system,
      // 系统栏图标颜色跟随当前主题：运行中切换深浅色也能立刻反转，不会出现
      // 白底白图标或黑底黑图标
      builder: (context, child) {
        final isDark = Theme.of(context).brightness == Brightness.dark;
        return AnnotatedRegion<SystemUiOverlayStyle>(
          value:
              (isDark
                      ? SystemUiOverlayStyle.light
                      : SystemUiOverlayStyle.dark)
                  .copyWith(
                    statusBarColor: Colors.transparent,
                    systemNavigationBarColor: Colors.transparent,
                    systemNavigationBarIconBrightness: isDark
                        ? Brightness.light
                        : Brightness.dark,
                    systemNavigationBarContrastEnforced: false,
                  ),
          child: child ?? const SizedBox.shrink(),
        );
      },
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
