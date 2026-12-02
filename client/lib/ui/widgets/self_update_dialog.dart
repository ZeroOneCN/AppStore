import 'package:flutter/material.dart';

import '../../data/models.dart';

/// 商店自身更新弹窗：完整展示更新日志，超出可视区时可在弹窗内滚动。
///
/// 宽度取屏宽的 92%（上限 480），内容区最高占屏 60%，右侧常显滚动条，
/// 便于更新日志较长时逐条查看；强制更新时不可取消。
class SelfUpdateDialog extends StatefulWidget {
  /// 创建更新弹窗。
  const SelfUpdateDialog({super.key, required this.latest, required this.force});

  /// 目标版本信息。
  final ReleaseInfo latest;

  /// 是否为强制更新。
  final bool force;

  @override
  State<SelfUpdateDialog> createState() => _SelfUpdateDialogState();
}

class _SelfUpdateDialogState extends State<SelfUpdateDialog> {
  final ScrollController _controller = ScrollController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final screen = MediaQuery.sizeOf(context);
    final width = screen.width * 0.92 > 480 ? 480.0 : screen.width * 0.92;
    final latest = widget.latest;

    return PopScope(
      canPop: !widget.force,
      child: AlertDialog(
        insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
        title: Text(widget.force ? '应用仓库需要更新' : '发现应用仓库新版本'),
        content: SizedBox(
          width: width,
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: screen.height * 0.6),
            child: Scrollbar(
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
                      latest.changelog.isEmpty ? '包含体验改进与问题修复。' : latest.changelog,
                      style: theme.textTheme.bodyMedium?.copyWith(height: 1.55),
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
        actions: [
          if (!widget.force)
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('稍后'),
            ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(widget.force ? '立即更新' : '更新'),
          ),
        ],
      ),
    );
  }
}
