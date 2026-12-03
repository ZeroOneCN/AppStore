import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

/// 应用图标缓存：内存 → 磁盘 → 网络三级读取，网络成功后落盘。
///
/// `Image.network` 每次冷启动都要重新下载，网络慢时列表会先出现首字占位再跳动；
/// 这里把图标按 URL 摘要存到应用支持目录，第二次启动直接从本地文件读。
class IconCache {
  IconCache._();

  /// 全局单例。
  static final IconCache instance = IconCache._();

  final Dio _dio = Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 6),
      receiveTimeout: const Duration(seconds: 10),
    ),
  );

  /// 内存缓存，命中后列表滚动与重建都不再读盘。
  final Map<String, Uint8List> _memory = <String, Uint8List>{};

  /// 进行中的请求，避免同一图标并发下载。
  final Map<String, Future<Uint8List?>> _pending = <String, Future<Uint8List?>>{};

  /// 已主动失效的地址：在途请求完成后不许把旧字节写回磁盘。
  final Set<String> _invalidated = <String>{};

  Directory? _dir;

  /// 仅供测试替换落盘目录，避免依赖平台目录。
  @visibleForTesting
  void overrideDirectory(Directory dir) => _dir = dir;

  /// 同步读取内存缓存，命中时首帧即可出图。
  Uint8List? peek(String url) => _memory[url];

  /// 主动失效某个图标：服务端换图后旧 URL 不应再命中本地缓存。
  ///
  /// 删除磁盘文件失败不影响内存失效，下一次读取会重新走网络。
  Future<void> invalidate(String url) async {
    _memory.remove(url);
    _invalidated.add(url);
    final file = await _fileFor(url);
    if (file == null || !await file.exists()) return;
    try {
      await file.delete();
    } catch (_) {
      // 文件被占用时忽略，内存已经清掉，下次仍会刷新
    }
  }

  /// 读取图标字节；网络不可达且无本地缓存时返回 null，由调用方展示占位图。
  Future<Uint8List?> load(String url) {
    final cached = _memory[url];
    if (cached != null) return Future<Uint8List?>.value(cached);
    final pending = _pending[url];
    if (pending != null) return pending;

    final future = _load(url);
    _pending[url] = future;
    return future.whenComplete(() => _pending.remove(url));
  }

  /// 依次尝试磁盘与网络，成功即写入内存与磁盘。
  Future<Uint8List?> _load(String url) async {
    final file = await _fileFor(url);
    if (file != null && await file.exists()) {
      try {
        final bytes = await file.readAsBytes();
        if (bytes.isNotEmpty) {
          _memory[url] = bytes;
          return bytes;
        }
      } catch (_) {
        // 文件损坏时继续走网络
      }
    }

    try {
      final response = await _dio.get<List<int>>(
        url,
        options: Options(responseType: ResponseType.bytes),
      );
      final data = response.data;
      if (data == null || data.isEmpty) return null;
      final bytes = Uint8List.fromList(data);
      // 失效发生在请求途中：只把结果给当前调用方，不写内存也不落盘，避免旧内容复活。
      if (_invalidated.remove(url)) return bytes;
      _memory[url] = bytes;
      if (file != null) {
        try {
          await file.parent.create(recursive: true);
          await file.writeAsBytes(bytes, flush: false);
        } catch (_) {
          // 写盘失败不影响本次展示
        }
      }
      return bytes;
    } catch (_) {
      return null;
    }
  }

  /// 图标落盘路径：应用支持目录下的 `icons/<url 摘要>.img`。
  Future<File?> _fileFor(String url) async {
    try {
      _dir ??= Directory('${(await getApplicationSupportDirectory()).path}/icons');
      final name = md5.convert(utf8.encode(url)).toString();
      return File('${_dir!.path}/$name.img');
    } catch (_) {
      return null;
    }
  }
}
