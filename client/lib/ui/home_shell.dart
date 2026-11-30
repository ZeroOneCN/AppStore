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
      builder: (dialogContext) => PopScope(
        canPop: !force,
        child: AlertDialog(
          title: Text(force ? '应用仓库需要更新' : '发现应用仓库新版本'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('最新版本 v${latest.versionName}（${latest.versionCode}）'),
              const SizedBox(height: 8),
              Text(
                latest.changelog.isEmpty ? '包含体验改进与问题修复。' : latest.changelog,
                maxLines: 6,
                overflow: TextOverflow.ellipsis,
              ),
              if (force) ...[
                const SizedBox(height: 12),
                const Text('当前版本已停止支持，需更新后才能继续使用。'),
              ],
            ],
          ),
          actions: [
            if (!force)
              TextButton(
                onPressed: () => Navigator.of(dialogContext).pop(false),
                child: const Text('稍后'),
              ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: Text(force ? '立即更新' : '更新'),
            ),
          ],
        ),
      ),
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
    return Scaffold(
      body: IndexedStack(
        index: _index,
        children: [
          HomePage(onOpenTab: _openTab),
          const RankPage(),
          const CategoryPage(),
          const UpdatesPage(),
          MinePage(onOpenUpdates: () => _openTab(3)),
        ],
      ),
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(
            top: BorderSide(
              color: Theme.of(context).colorScheme.outlineVariant
                  .withValues(alpha: 0.45),
            ),
          ),
        ),
        child: ValueListenableBuilder<int>(
          valueListenable: UpdateScanner.updateCount,
          builder: (context, count, _) {
            return NavigationBar(
              selectedIndex: _index,
              onDestinationSelected: _openTab,
              destinations: [
                const NavigationDestination(
                  icon: Icon(Icons.explore_outlined),
                  selectedIcon: Icon(Icons.explore_rounded),
                  label: '推荐',
                ),
                const NavigationDestination(
                  icon: Icon(Icons.leaderboard_outlined),
                  selectedIcon: Icon(Icons.leaderboard_rounded),
                  label: '排行',
                ),
                const NavigationDestination(
                  icon: Icon(Icons.grid_view_outlined),
                  selectedIcon: Icon(Icons.grid_view_rounded),
                  label: '分类',
                ),
                NavigationDestination(
                  icon: _UpdateBadge(
                    count: count,
                    child: const Icon(Icons.system_update_alt_outlined),
                  ),
                  selectedIcon: _UpdateBadge(
                    count: count,
                    child: const Icon(Icons.system_update_alt_rounded),
                  ),
                  label: '更新',
                ),
                const NavigationDestination(
                  icon: Icon(Icons.person_outline_rounded),
                  selectedIcon: Icon(Icons.person_rounded),
                  label: '我的',
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

/// 更新图标角标：可更新数量为 0 时不显示。
class _UpdateBadge extends StatelessWidget {
  const _UpdateBadge({required this.count, required this.child});

  /// 可更新数量。
  final int count;

  /// 原始图标。
  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (count <= 0) return child;
    return Badge(
      label: Text(count > 99 ? '99+' : '$count'),
      child: child,
    );
  }
}
