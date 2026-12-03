import 'dart:async';

import 'package:flutter/material.dart';

import '../data/models.dart';
import '../data/update_repository.dart';
import '../services/installed_apps_service.dart';
import '../services/update_scanner.dart';
import 'pages/category_page.dart';
import 'pages/download_install_page.dart';
import 'pages/home_page.dart';
import 'pages/mine_page.dart';
import 'pages/rank_page.dart';
import 'pages/updates_page.dart';
import 'widgets/bottom_fade.dart';
import 'widgets/glass_nav_bar.dart';
import 'widgets/self_update_dialog.dart';

/// 主框架：底部导航承载推荐、排行、分类、更新与我的，并在启动与回到前台时检测全部更新。
class HomeShell extends StatefulWidget {
  /// 创建主框架。
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> with WidgetsBindingObserver {
  int _index = 0;
  bool _selfPrompted = false;

  /// 是否正在滚动：滚动期间挂起玻璃模糊，避免每帧重采样背景。
  final ValueNotifier<bool> _scrolling = ValueNotifier<bool>(false);

  /// 停止滚动后的恢复计时器，留出 160ms 让惯性滚动彻底结束。
  Timer? _scrollIdle;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // 首帧渲染后检测更新，避免阻塞启动
    WidgetsBinding.instance.addPostFrameCallback(
      (_) => _refreshUpdates(promptSelf: true),
    );
  }

  @override
  void dispose() {
    _scrollIdle?.cancel();
    _scrolling.dispose();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// 监听页面滚动：滚动开始挂起模糊，结束后延迟恢复。
  ///
  /// 用 ValueNotifier 而不是 setState，避免滚动时重建五个页面。
  bool _handleScroll(ScrollNotification notification) {
    if (notification is ScrollEndNotification) {
      _scrollIdle?.cancel();
      _scrollIdle = Timer(const Duration(milliseconds: 160), () {
        if (mounted) _scrolling.value = false;
      });
    } else {
      _scrollIdle?.cancel();
      if (!_scrolling.value) _scrolling.value = true;
    }
    return false;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // 回到前台时重新扫描，安装完新版本后角标与更新列表同步刷新
    if (state == AppLifecycleState.resumed) {
      _refreshUpdates(promptSelf: true);
      // 安装完成或从其他应用返回时重新检测本机安装状态
      InstalledAppsService.instance.refreshLast();
    }
  }

  /// 扫描全部可更新项并刷新角标；商店自身有更新时弹窗提示一次。
  ///
  /// 检测失败不打扰用户，可到「更新」页手动重试。
  Future<void> _refreshUpdates({required bool promptSelf}) async {
    try {
      final result = await UpdateScanner.instance.scan();
      if (!mounted) return;

      UpdateItem? self;
      for (final item in result.items) {
        if (item.isSelf) {
          self = item;
          break;
        }
      }

      if (promptSelf && self != null && !_selfPrompted) {
        _selfPrompted = true;
        await _showSelfUpdateDialog(
          self.check,
          self.installedVersionCode,
          self.packageName,
        );
      }
    } catch (_) {
      // 启动自更新检测失败时静默忽略
    }
  }

  /// 展示商店自身更新弹窗，确认后进入下载安装流程。
  Future<void> _showSelfUpdateDialog(
    UpdateCheck check,
    int ownCode,
    String packageName,
  ) async {
    final latest = check.latest;
    if (latest == null) return;
    final force = check.forceUpdate;

    final confirmed = await showDialog<bool>(
      context: context,
      barrierDismissible: !force,
      builder: (_) => SelfUpdateDialog(latest: latest, force: force),
    );

    if (confirmed != true || !mounted) return;

    await Navigator.of(context).push(
      MaterialPageRoute<bool>(
        builder: (_) => DownloadInstallPage(
          appName: '应用仓库',
          packageName: packageName,
          fileKey: '$packageName-${latest.versionCode}',
          loadRelease: () async {
            // 重新检查以获取最新的签名下载地址
            final fresh = await UpdateRepository.instance.check(
              packageName,
              ownCode,
            );
            return fresh.latest ?? latest;
          },
        ),
      ),
    );
  }

  /// 切换底部标签：0 推荐、1 排行、2 分类、3 更新、4 我的。
  void _openTab(int index) => setState(() => _index = index);

  @override
  Widget build(BuildContext context) {
    // 悬浮胶囊需要压在内容之上，页面自行按 bottomNavInset 留出底部空间
    final safeBottom = MediaQuery.viewPaddingOf(context).bottom;

    return Scaffold(
      extendBody: true,
      body: NotificationListener<ScrollNotification>(
        onNotification: _handleScroll,
        child: Stack(
          children: [
            Positioned.fill(
              child: IndexedStack(
                index: _index,
                children: [
                  HomePage(onOpenTab: _openTab),
                  const RankPage(),
                  const CategoryPage(),
                  const UpdatesPage(),
                  MinePage(onOpenUpdates: () => _openTab(3)),
                ],
              ),
            ),
            const Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: BottomFade(),
            ),
            Positioned(
              left: 18,
              right: 18,
              bottom: 12 + safeBottom,
              // 角标与滚动状态各自监听，互不牵连，滚动时不重建 5 个页面
              child: ListenableBuilder(
                listenable: Listenable.merge([
                  UpdateScanner.updateCount,
                  _scrolling,
                ]),
                builder: (context, _) {
                  return GlassNavBar(
                    index: _index,
                    updateCount: UpdateScanner.updateCount.value,
                    suspendBlur: _scrolling.value,
                    onSelected: _openTab,
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}
