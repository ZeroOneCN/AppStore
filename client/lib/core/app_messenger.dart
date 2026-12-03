import 'package:flutter/material.dart';

/// 全局 SnackBar 入口。
///
/// 下载安装改到按钮内联进度之后，流程由 [InstallTaskService] 在后台推进，
/// 拿不到调用方的 `BuildContext`，统一用这个 key 弹提示。
final GlobalKey<ScaffoldMessengerState> appMessengerKey =
    GlobalKey<ScaffoldMessengerState>();

/// 弹出一条短提示；没有挂载 ScaffoldMessenger 时静默忽略。
void showAppMessage(String text, {Duration? duration}) {
  final messenger = appMessengerKey.currentState;
  if (messenger == null) return;
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(text),
        behavior: SnackBarBehavior.floating,
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 96),
        duration: duration ?? const Duration(seconds: 3),
      ),
    );
}
