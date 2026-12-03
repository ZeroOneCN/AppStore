import 'package:flutter/material.dart';

import '../../services/install_task_service.dart';

/// 按钮文案：空闲时用 [idleLabel]，任务进行中换成阶段文案。
///
/// 下载阶段优先显示百分比，拿不到总量时退化为「下载中」。
String installTaskLabel(InstallTask? task, String idleLabel) {
  if (task == null) return idleLabel;
  switch (task.phase) {
    case InstallPhase.queued:
      return '排队中';
    case InstallPhase.preparing:
      return '准备中';
    case InstallPhase.downloading:
      final value = task.progress;
      return value == null ? '下载中' : '${(value * 100).round()}%';
    case InstallPhase.installing:
      return '安装中';
    case InstallPhase.needPermission:
      return '去授权';
    case InstallPhase.done:
      return '已下载';
    case InstallPhase.failed:
      return '重试';
  }
}

/// 详情页主按钮的文案：空间更大，写清楚正在做什么。
String installTaskDetailLabel(InstallTask? task, String idleLabel) {
  if (task == null) return idleLabel;
  switch (task.phase) {
    case InstallPhase.queued:
      return '排队中';
    case InstallPhase.preparing:
      return '正在获取安装包…';
    case InstallPhase.downloading:
      final value = task.progress;
      final prefix = task.incremental ? '增量更新' : (task.resumed ? '继续下载' : '下载中');
      return value == null ? prefix : '$prefix ${(value * 100).round()}%';
    case InstallPhase.installing:
      return '正在打开安装程序…';
    case InstallPhase.needPermission:
      return '去授权后继续安装';
    case InstallPhase.done:
      return '已下载，等待系统安装';
    case InstallPhase.failed:
      return '下载失败，点击重试';
  }
}

/// 点击行为：空闲执行原动作；进行中不可点；缺权限去授权；失败重试。
VoidCallback? installTapAction(
  InstallTask? task,
  String key,
  VoidCallback idle,
) {
  if (task == null) return idle;
  switch (task.phase) {
    case InstallPhase.queued:
    case InstallPhase.preparing:
    case InstallPhase.downloading:
    case InstallPhase.installing:
    case InstallPhase.done:
      return null;
    case InstallPhase.needPermission:
      return () => InstallTaskService.instance.openPermissionSettings(key);
    case InstallPhase.failed:
      return () => InstallTaskService.instance.retry(key);
  }
}

/// 任务是否需要接管按钮外观（进行中、或已下载完成）。
bool installTaskOwnsButton(InstallTask? task) => task != null;

/// 胶囊按钮内部：进度环 + 百分比。
///
/// [color] 为文字色，进度环沿用同一颜色，保证在实心蓝与浅蓝底上都看得清。
class InstallPillContent extends StatelessWidget {
  /// 创建胶囊内容。
  const InstallPillContent({
    super.key,
    required this.task,
    required this.idleLabel,
    required this.color,
    this.fontSize = 12,
    this.ringSize = 11,
  });

  /// 任务快照，为空表示空闲。
  final InstallTask? task;

  /// 空闲时的文案。
  final String idleLabel;

  /// 文字与进度环颜色。
  final Color color;

  /// 文字字号。
  final double fontSize;

  /// 进度环直径。
  final double ringSize;

  @override
  Widget build(BuildContext context) {
    final current = task;
    final label = installTaskLabel(current, idleLabel);
    if (current == null || !current.busy) {
      return Text(
        label,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(fontSize: fontSize),
      );
    }

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        SizedBox(
          width: ringSize,
          height: ringSize,
          child: CircularProgressIndicator(
            value: current.progress,
            strokeWidth: 1.8,
            color: color,
            backgroundColor: color.withValues(alpha: 0.28),
          ),
        ),
        const SizedBox(width: 5),
        Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: fontSize),
        ),
      ],
    );
  }
}
