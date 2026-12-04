import 'package:flutter/material.dart';

import '../data/models.dart';
import '../services/installed_apps_service.dart';
import '../services/update_scanner.dart';
import 'pages/category_page.dart';
import 'pages/home_page.dart';
import 'pages/mine_page.dart';
import 'pages/rank_page.dart';
import 'pages/updates_page.dart';
import 'widgets/bottom_fade.dart';
import 'widgets/glass_kit.dart';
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
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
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

  /// 展示商店自身更新弹窗；确认后由弹窗内部完成下载与进度展示。
  Future<void> _showSelfUpdateDialog(
    UpdateCheck check,
    int ownCode,
    String packageName,
  ) async {
    final latest = check.latest;
    if (latest == null) return;

    final confirmed = await showDialog<bool>(
      context: context,
      barrierDismissible: !check.forceUpdate,
      builder: (_) => SelfUpdateDialog(
        latest: latest,
        force: check.forceUpdate,
        packageName: packageName,
        installedVersionCode: ownCode,
      ),
    );
    // 弹窗关闭即视为已处理：任务在后台继续，安装程序拉起后按钮自动刷新
    if (confirmed != true || !mounted) return;
    await InstalledAppsService.instance.refreshLast();
  }

  /// 切换底部标签：0 推荐、1 排行、2 分类、3 更新、4 我的。
  void _openTab(int index) => setState(() => _index = index);

  @override
  Widget build(BuildContext context) {
    // 悬浮胶囊需要压在内容之上，页面自行按 bottomNavInset 留出底部空间
    final safeBottom = MediaQuery.viewPaddingOf(context).bottom;

    return Scaffold(
      extendBody: true,
      body: Stack(
        children: [
          // 玻璃底色与光斑：五个一级页的 Scaffold 透明，直接铺在这一层上
          const Positioned.fill(
            child: GlassBackdrop(child: SizedBox.shrink()),
          ),
          Positioned.fill(
            child: Theme(
              data: Theme.of(context)
                  .copyWith(scaffoldBackgroundColor: Colors.transparent),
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
          ),
          const Positioned(left: 0, right: 0, bottom: 0, child: BottomFade()),
          Positioned(
            left: 18,
            right: 18,
            bottom: 12 + safeBottom,
            // 只监听角标，模糊档位保持稳定，避免滚动时透明度忽有忽无
            child: ValueListenableBuilder<int>(
              valueListenable: UpdateScanner.updateCount,
              builder: (context, count, _) {
                return GlassNavBar(
                  index: _index,
                  updateCount: count,
                  onSelected: _openTab,
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
