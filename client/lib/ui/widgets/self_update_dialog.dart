import 'package:flutter/material.dart';

import '../../data/models.dart';
import '../../data/update_repository.dart';
import '../../services/analytics_service.dart';
import '../../services/install_task_service.dart';
import '../../services/release_channel.dart';

/// 商店自身更新弹窗：完整展示更新日志，确认后直接在弹窗内下载并显示进度。
///
/// 宽度取屏宽的 92%（上限 480），内容区最高占屏 60%，右侧常显滚动条，
/// 便于更新日志较长时逐条查看；强制更新时不可取消。下载不再跳转页面，
/// 进度条与百分比就在弹窗里，安装程序拉起后自动关闭。
class SelfUpdateDialog extends StatefulWidget {
  /// 创建更新弹窗。
  const SelfUpdateDialog({
    super.key,
    required this.latest,
    required this.force,
    required this.packageName,
    required this.installedVersionCode,
  });

  /// 目标版本信息。
  final ReleaseInfo latest;

  /// 是否为强制更新。
  final bool force;

  /// 商店自身包名，作为任务键。
  final String packageName;

  /// 当前版本号，重新检查更新时用于对比。
  final int installedVersionCode;

  @override
  State<SelfUpdateDialog> createState() => _SelfUpdateDialogState();
}

class _SelfUpdateDialogState extends State<SelfUpdateDialog> {
  final ScrollController _controller = ScrollController();

  /// 是否已点击更新、开始下载。
  bool _started = false;

  @override
  void initState() {
    super.initState();
    InstallTaskService.instance
        .watch(widget.packageName)
        .addListener(_onTaskChanged);
  }

  @override
  void dispose() {
    InstallTaskService.instance
        .watch(widget.packageName)
        .removeListener(_onTaskChanged);
    _controller.dispose();
    super.dispose();
  }

  /// 任务进入「已下载」后关闭弹窗：安装程序已经拉起，不需要用户再盯着进度。
  void _onTaskChanged() {
    final task = InstallTaskService.instance.taskOf(widget.packageName);
    if (task?.phase != InstallPhase.done || !mounted) return;
    Navigator.of(context).pop();
  }

  /// 开始下载：换取新的签名地址后交给任务中心推进。
  Future<void> _startUpdate() async {
    setState(() => _started = true);
    await InstallTaskService.instance.start(
      key: widget.packageName,
      name: '应用仓库',
      packageName: widget.packageName,
      fileKey: '${widget.packageName}-${widget.latest.versionCode}',
      loadRelease: () async {
        // 重新检查以获取最新的签名下载地址；通道与设备标识决定灰度结果
        await ReleaseChannelService.instance.ensureLoaded();
        final check = await UpdateRepository.instance.check(
          widget.packageName,
          widget.installedVersionCode,
          channel: ReleaseChannelService.instance.channel,
          deviceId: await AnalyticsService.instance.deviceId(),
        );
        return check.latest ?? widget.latest;
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final screen = MediaQuery.sizeOf(context);
    final width = screen.width * 0.92 > 480 ? 480.0 : screen.width * 0.92;
    final latest = widget.latest;

    return PopScope(
      canPop: !widget.force && !_started,
      child: AlertDialog(
        insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
        title: Text(
          _started
              ? '正在更新应用仓库'
              : (widget.force ? '应用仓库需要更新' : '发现应用仓库新版本'),
        ),
        content: SizedBox(
          width: width,
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: screen.height * 0.6),
            child: _started
                ? _buildProgress(theme)
                : Scrollbar(
                    controller: _controller,
                    thumbVisibility: true,
                    radius: const Radius.circular(6),
                    child: SingleChildScrollView(
                      controller: _controller,
                      padding: const EdgeInsets.only(right: 10),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('最新版本 v${latest.versionName}（${latest.versionCode}）'),
                          const SizedBox(height: 10),
                          Text(
                            latest.changelog.isEmpty
                                ? '包含体验改进与问题修复。'
                                : latest.changelog,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              height: 1.55,
                            ),
                          ),
                          if (widget.force) ...[
                            const SizedBox(height: 14),
                            Text(
                              '当前版本已停止支持，需更新后才能继续使用。',
                              style: theme.textTheme.bodyMedium?.copyWith(
                                color: theme.colorScheme.error,
                              ),
                            ),
                          ],
                          const SizedBox(height: 4),
                        ],
                      ),
                    ),
                  ),
          ),
        ),
        actions: _started
            ? [
                TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: const Text('后台下载'),
                ),
              ]
            : [
                if (!widget.force)
                  TextButton(
                    onPressed: () => Navigator.of(context).pop(),
                    child: const Text('稍后'),
                  ),
                FilledButton(
                  onPressed: _startUpdate,
                  child: Text(widget.force ? '立即更新' : '更新'),
                ),
              ],
      ),
    );
  }

  /// 下载中的进度区：进度条、百分比与阶段说明。
  Widget _buildProgress(ThemeData theme) {
    return ValueListenableBuilder<InstallTask?>(
      valueListenable: InstallTaskService.instance.watch(widget.packageName),
      builder: (context, task, _) {
        final progress = task?.progress;
        final phaseText = switch (task?.phase) {
          InstallPhase.queued => '排队中…',
          InstallPhase.preparing => '正在获取安装包…',
          InstallPhase.downloading => task?.incremental == true
              ? '正在下载增量补丁'
              : (task?.resumed == true ? '正在从断点继续下载' : '正在下载安装包'),
          InstallPhase.installing => '正在打开安装程序…',
          InstallPhase.needPermission => '需要允许「安装未知应用」后继续',
          InstallPhase.done => '已下载，等待系统安装',
          InstallPhase.failed => task?.error ?? '下载失败',
          null => '准备中…',
        };

        return Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'v${widget.latest.versionName}',
              style: theme.textTheme.bodyMedium,
            ),
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(3),
              child: LinearProgressIndicator(value: progress, minHeight: 6),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: Text(
                    phaseText,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: task?.phase == InstallPhase.failed
                          ? theme.colorScheme.error
                          : theme.colorScheme.outline,
                    ),
                  ),
                ),
                if (progress != null)
                  Text(
                    '${(progress * 100).round()}%',
                    style: theme.textTheme.bodySmall?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
              ],
            ),
          ],
        );
      },
    );
  }
}
