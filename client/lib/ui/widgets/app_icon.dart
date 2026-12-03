import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../../core/app_config.dart';
import '../../services/icon_cache.dart';

/// 应用图标：优先读本地缓存，未命中再下载；失败或无图标时展示名称首字占位。
class AppIcon extends StatefulWidget {
  /// 创建应用图标。
  const AppIcon({super.key, required this.name, this.iconUrl, this.size = 48});

  /// 应用名称，用于占位与语义描述。
  final String name;

  /// 图标相对地址。
  final String? iconUrl;

  /// 图标显示边长。
  final double size;

  @override
  State<AppIcon> createState() => _AppIconState();
}

class _AppIconState extends State<AppIcon> {
  /// 图标字节的加载任务，地址为空时保持 null。
  Future<Uint8List?>? _future;

  @override
  void initState() {
    super.initState();
    _resolve();
  }

  @override
  void didUpdateWidget(covariant AppIcon oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.iconUrl != widget.iconUrl) {
      // 图标换图后 URL 会带新的内容摘要，旧缓存必须一并失效，
      // 否则下拉刷新只换文字、图标还停在上一张。
      final previous = oldWidget.iconUrl;
      if (previous != null && previous.isNotEmpty) {
        unawaited(
          IconCache.instance.invalidate(
            AppConfig.instance.resolve(previous).toString(),
          ),
        );
      }
      _resolve();
    }
  }

  /// 换算出当前图标的加载任务：内存命中时同步返回，避免先闪占位图。
  void _resolve() {
    final url = widget.iconUrl;
    if (url == null || url.isEmpty) {
      _future = null;
      return;
    }
    final resolved = AppConfig.instance.resolve(url).toString();
    final cached = IconCache.instance.peek(resolved);
    _future = cached != null
        ? Future<Uint8List?>.value(cached)
        : IconCache.instance.load(resolved);
  }

  @override
  Widget build(BuildContext context) {
    final future = _future;
    if (future == null) return _buildFallback(context);

    return ClipRRect(
      borderRadius: BorderRadius.circular(widget.size * 0.22),
      child: FutureBuilder<Uint8List?>(
        future: future,
        builder: (context, snapshot) {
          final bytes = snapshot.data;
          if (bytes == null || bytes.isEmpty) return _buildFallback(context);
          return Image.memory(
            bytes,
            width: widget.size,
            height: widget.size,
            fit: BoxFit.cover,
            gaplessPlayback: true,
            filterQuality: FilterQuality.medium,
          );
        },
      ),
    );
  }

  /// 构建名称首字占位图标。
  Widget _buildFallback(BuildContext context) {
    final trimmed = widget.name.trim();
    final letter = trimmed.isEmpty
        ? 'A'
        : trimmed.substring(0, 1).toUpperCase();
    return Container(
      width: widget.size,
      height: widget.size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF1E51EE), Color(0xFF5B83FF)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(widget.size * 0.22),
      ),
      child: Text(
        letter,
        style: TextStyle(
          color: Colors.white,
          fontSize: widget.size * 0.4,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}
