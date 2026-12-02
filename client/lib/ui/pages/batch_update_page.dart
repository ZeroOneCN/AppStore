import 'package:flutter/material.dart';

import '../../core/formatters.dart';
import '../../services/batch_update_service.dart';
import '../widgets/app_icon.dart';

/// 批量更新页：展示下载队列与安装进度，安装弹窗由系统接管。
///
/// 页面只负责展示，调度由 [BatchUpdateService] 完成；离开页面不会中断队列。
class BatchUpdatePage extends StatelessWidget {
  /// 创建批量更新页。
  const BatchUpdatePage({super.key});

  @override
  Widget build(BuildContext context) {
    final service = BatchUpdateService.instance;
    final theme = Theme.of(context);

    return AnimatedBuilder(
      animation: service,
      builder: (context, _) {
        final tasks = service.tasks;
        final total = tasks.length;
        final completed = service.completedCount;

        return Scaffold(
          appBar: AppBar(
            title: const Text('批量更新'),
            actions: [
              if (service.active)
                TextButton(
                  onPressed: () {
                    service.cancel();
                  },
                  child: const Text('停止'),
                ),
            ],
          ),
          body: ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
            children: [
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: theme.colorScheme.surface,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(
                    color: theme.colorScheme.outlineVariant.withValues(alpha: 0.9),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      service.active ? '正在批量更新' : '批量更新已结束',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '已完成 $completed / $total · 待安装 ${service.pendingInstallCount} 个',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.outline,
                      ),
                    ),
                    const SizedBox(height: 12),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: LinearProgressIndicator(
                        value: total == 0 ? 0 : completed / total,
                        minHeight: 6,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Text(
                      '安装包并行下载，谁先下完就先安装；每次安装完成后会自动弹出下一个。',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.outline,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              ...tasks.map((task) => _BatchTaskTile(task: task)),
              if (service.settled) ...[
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: () => Navigator.of(context).pop(true),
                    child: const Text('完成'),
                  ),
                ),
              ],
            ],
          ),
        );
      },
    );
  }
}

/// 队列中的单个任务卡片。
class _BatchTaskTile extends StatelessWidget {
  const _BatchTaskTile({required this.task});

  /// 任务数据。
  final BatchUpdateTask task;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.9)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              AppIcon(name: task.appName, iconUrl: task.iconUrl, size: 42),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      task.appName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '已安装 ${task.installedVersionCode} → v${task.release.versionName}（${task.release.versionCode}）',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontSize: 11.5,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              _statusChip(context),
            ],
          ),
          if (task.status == BatchTaskStatus.downloading) ...[
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: LinearProgressIndicator(
                value: task.total > 0
                    ? (task.received / task.total).clamp(0.0, 1.0)
                    : null,
                minHeight: 5,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              task.incremental
                  ? '增量补丁 ${formatBytes(task.received)} / ${formatBytes(task.total)}'
                  : '${formatPercent(task.received, task.total)} · ${formatBytes(task.received)} / ${formatBytes(task.total)}',
              style: theme.textTheme.bodySmall?.copyWith(
                fontSize: 11,
                color: scheme.outline,
              ),
            ),
          ],
          if (task.error != null && task.status == BatchTaskStatus.failed) ...[
            const SizedBox(height: 6),
            Text(
              task.error!,
              style: theme.textTheme.bodySmall?.copyWith(
                fontSize: 11.5,
                color: scheme.error,
              ),
            ),
          ],
        ],
      ),
    );
  }

  /// 按状态渲染右侧标签。
  Widget _statusChip(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    final (String label, Color color) = switch (task.status) {
      BatchTaskStatus.queued => ('排队中', scheme.outline),
      BatchTaskStatus.downloading => ('下载中', scheme.primary),
      BatchTaskStatus.ready => ('待安装', scheme.primary),
      BatchTaskStatus.installing => ('安装中', scheme.primary),
      BatchTaskStatus.completed => ('已更新', const Color(0xFF2E7D32)),
      BatchTaskStatus.failed => ('失败', scheme.error),
      BatchTaskStatus.skipped => ('已跳过', scheme.outline),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: theme.textTheme.labelSmall?.copyWith(
          fontSize: 10.5,
          fontWeight: FontWeight.w600,
          color: color,
        ),
      ),
    );
  }
}
