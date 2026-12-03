import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:path_provider/path_provider.dart';

import '../core/api_exception.dart';
import '../core/app_config.dart';

/// APK 下载服务：支持断点续传、失败自动重试、进度回调与 SHA-256 校验。
class DownloadService {
  DownloadService._();

  /// 全局单例。
  static final DownloadService instance = DownloadService._();

  static const Duration _connectTimeout = Duration(seconds: 15);
  static const Duration _receiveTimeout = Duration(minutes: 10);

  /// 默认尝试次数：首次下载加两次自动续传。
  static const int _maxAttempts = 3;

  /// 规范化文件标识，仅保留文件名安全字符。
  static String sanitizeKey(String key) => key.replaceAll(RegExp(r'[^A-Za-z0-9._-]'), '_');

  /// 确保应用私有下载目录存在并返回。
  Future<Directory> ensureDownloadsDir() async {
    final supportDir = await getApplicationSupportDirectory();
    final dir = Directory('${supportDir.path}/downloads');
    await dir.create(recursive: true);
    return dir;
  }

  /// 读取本地已下载的字节数，用于界面在续传前展示真实进度。
  ///
  /// 无半成品文件时返回 0。
  Future<int> cachedBytes(String fileKey) async {
    final dir = await ensureDownloadsDir();
    final file = File('${dir.path}/${sanitizeKey(fileKey)}.apk');
    if (!await file.exists()) return 0;
    return file.length();
  }

  /// 判断是否属于下载产物：安装包与增量补丁临时文件都算。
  static bool _isArtifact(String path) =>
      path.endsWith('.apk') || path.endsWith('.patch');

  /// 统计下载目录内安装包与补丁临时文件总字节数。
  Future<int> cacheSize({Directory? dir}) async {
    final target = dir ?? await ensureDownloadsDir();
    var total = 0;
    await for (final entity in target.list(followLinks: false)) {
      if (entity is! File || !_isArtifact(entity.path)) continue;
      total += await entity.length();
    }
    return total;
  }

  /// 清理安装包缓存。
  ///
  /// 安装包只在两种场景有用：断点续传的半成品，以及增量更新要用旧版本包做差分。
  /// 装完就留着会被无限累积（实测 225MB），所以按下面的规则收口：
  /// - [keepKey] 命中的包刚装完，留下来给下次增量用，不删；
  /// - 其余包按修改时间从旧到新删，最多再留 [keep] 个，且总量不超过 [maxBytes]；
  /// - `.patch` 是重建安装包的一次性中间产物，重建成功或失败后都不会再用，无条件删除；
  /// - 删除失败不抛错，返回实际释放的字节数。
  Future<int> pruneCache({
    String? keepKey,
    int keep = 1,
    int maxBytes = 200 * 1024 * 1024,
    Directory? dir,
  }) async {
    final target = dir ?? await ensureDownloadsDir();
    if (!await target.exists()) return 0;

    final keepName = keepKey == null ? null : '${sanitizeKey(keepKey)}.apk';
    final files = <File>[];
    final patches = <File>[];
    await for (final entity in target.list(followLinks: false)) {
      if (entity is! File) continue;
      if (entity.path.endsWith('.patch')) {
        patches.add(entity);
        continue;
      }
      if (!entity.path.endsWith('.apk')) continue;
      final name = entity.path.split(Platform.pathSeparator).last;
      if (keepName != null && name == keepName) continue;
      files.add(entity);
    }

    var freed = 0;
    // 补丁文件先清：它不参与续传，也不做增量基线，留着纯粹占空间。
    for (final patch in patches) {
      final size = await patch.length();
      try {
        await patch.delete();
        freed += size;
      } catch (_) {
        // 删除失败（被占用等）跳过，下次再清
      }
    }
    if (files.isEmpty) return freed;

    // 新的在前：从最新往里数，装得下的留下，超出的从最旧开始删
    final stamps = <File, DateTime>{};
    for (final file in files) {
      stamps[file] = (await file.stat()).modified;
    }
    files.sort((a, b) => stamps[b]!.compareTo(stamps[a]!));

    var kept = 0;
    var keptBytes = 0;
    for (final file in files) {
      final size = await file.length();
      final fitsCount = kept < keep;
      final fitsBytes = keptBytes + size <= maxBytes;
      if (fitsCount && fitsBytes) {
        kept++;
        keptBytes += size;
        continue;
      }
      try {
        await file.delete();
        freed += size;
      } catch (_) {
        // 删除失败（被占用等）跳过，下次再清
      }
    }
    return freed;
  }

  /// 下载安装包到应用私有目录。
  ///
  /// - 已存在部分文件时使用 `Range` 续传，服务端不支持时自动从头下载；
  /// - 网络中断、链接过期或续传位置失效时自动重试，重试前可调用 [refreshUrl]
  ///   换取新的签名下载地址，半成品文件保留并继续续传；
  /// - 完成后按 [expectedSize] 与 [expectedSha256] 校验，失败会删除文件并抛出
  ///   [ApiException]；
  /// - 通过 [onProgress] 回调已接收字节与总字节，总字节未知时传 0。
  ///
  /// 返回校验通过的本地文件。
  Future<File> download({
    required String url,
    required String fileKey,
    required int expectedSize,
    required String expectedSha256,
    required void Function(int received, int total) onProgress,
    CancelToken? cancelToken,
    Future<String> Function()? refreshUrl,
  }) async {
    final dir = await ensureDownloadsDir();
    final file = File('${dir.path}/${sanitizeKey(fileKey)}.apk');

    final existing = await file.exists() ? await file.length() : 0;
    // 已完整下载过的文件直接校验，避免重复流量
    if (existing > 0 && expectedSize > 0 && existing >= expectedSize) {
      if (await _matchesSha256(file, expectedSha256)) {
        onProgress(expectedSize, expectedSize);
        return file;
      }
      await file.delete();
    }

    final dio = Dio(
      BaseOptions(
        connectTimeout: _connectTimeout,
        receiveTimeout: _receiveTimeout,
      ),
    );

    Object? lastError;
    for (var attempt = 1; attempt <= _maxAttempts; attempt++) {
      if (cancelToken?.isCancelled ?? false) {
        throw const ApiException('下载已取消');
      }
      try {
        // 重试前刷新票据，避免使用已过期的签名地址
        final attemptUrl = attempt == 1 || refreshUrl == null
            ? url
            : await refreshUrl();
        return await _downloadOnce(
          dio: dio,
          url: attemptUrl,
          file: file,
          expectedSize: expectedSize,
          expectedSha256: expectedSha256,
          onProgress: onProgress,
          cancelToken: cancelToken,
        );
      } on ApiException catch (error) {
        lastError = error;
      } on DioException catch (error) {
        if (CancelToken.isCancel(error)) rethrow;
        lastError = error;
      } on SocketException catch (error) {
        lastError = error;
      }
      if (attempt < _maxAttempts) {
        await Future<void>.delayed(Duration(milliseconds: 1200 * attempt));
      }
    }

    if (lastError is ApiException) throw lastError;
    throw ApiException('下载中断，请检查网络后重试：${lastError ?? '未知错误'}');
  }

  /// 执行一次下载请求：按现有文件长度续传，写入完成后校验大小与摘要。
  Future<File> _downloadOnce({
    required Dio dio,
    required String url,
    required File file,
    required int expectedSize,
    required String expectedSha256,
    required void Function(int received, int total) onProgress,
    CancelToken? cancelToken,
  }) async {
    var existing = await file.exists() ? await file.length() : 0;

    final uri = AppConfig.instance.resolve(url);
    final response = await dio.getUri<ResponseBody>(
      uri,
      options: Options(
        responseType: ResponseType.stream,
        headers: existing > 0 ? {'Range': 'bytes=$existing-'} : null,
        validateStatus: (status) => status != null && status < 500,
      ),
      cancelToken: cancelToken,
    );

    final status = response.statusCode ?? 0;
    if (status == 416) {
      // 续传位置无效，删除半成品后由外层重试从头下载
      if (await file.exists()) await file.delete();
      throw const ApiException('续传位置已失效，正在重新下载');
    }
    if (status == 410) {
      throw const ApiException('下载链接已过期，正在刷新后重试');
    }
    if (status >= 400) {
      throw ApiException('下载失败（HTTP $status）');
    }

    final body = response.data;
    if (body == null) throw const ApiException('下载响应为空');

    final contentLength =
        int.tryParse(response.headers.value(Headers.contentLengthHeader) ?? '') ?? 0;
    // 以版本信息里的完整包大小为准，避免续传时把「已下载 + 剩余」算成总量而出现超过 100%
    final rangeTotal = _totalFromContentRange(response.headers.value('content-range'));
    var received = existing;
    var total = expectedSize > 0 ? expectedSize : (rangeTotal ?? contentLength);
    if (status == 200) {
      // 服务端忽略了 Range，需要从头写入
      received = 0;
      if (total <= 0) total = contentLength;
    } else if (status == 206 && total <= 0 && contentLength > 0) {
      // 仅在拿到明确剩余长度时才用它推算总量，避免「总量 = 已下载」的错乱
      total = rangeTotal ?? existing + contentLength;
    }

    final append = status == 206 && existing > 0;
    final raf = await file.open(mode: append ? FileMode.append : FileMode.write);
    try {
      await for (final chunk in body.stream) {
        raf.writeFromSync(chunk);
        received += chunk.length;
        final reported = total > 0 && received > total ? total : received;
        onProgress(reported, total > 0 ? total : expectedSize);
      }
    } finally {
      await raf.close();
    }

    final length = await file.length();
    if (expectedSize > 0 && length != expectedSize) {
      await file.delete();
      throw ApiException('下载不完整（$length/$expectedSize 字节），请重试');
    }
    if (!await _matchesSha256(file, expectedSha256)) {
      await file.delete();
      throw const ApiException('SHA-256 校验失败，安装包已删除');
    }

    return file;
  }

  /// 从 `Content-Range: bytes 0-99/100` 解析文件总字节数。
  ///
  /// 头部缺失或格式异常时返回 null。
  int? _totalFromContentRange(String? header) {
    if (header == null || header.isEmpty) return null;
    final match = RegExp(r'/(\d+)\s*$').firstMatch(header);
    if (match == null) return null;
    final total = int.tryParse(match.group(1) ?? '');
    return total != null && total > 0 ? total : null;
  }

  /// 计算文件 SHA-256 并与期望值比较，期望值为空时视为通过。
  Future<bool> _matchesSha256(File file, String expected) async {
    if (expected.trim().isEmpty) return true;
    final digest = await sha256.bind(file.openRead()).first;
    return digest.toString().toLowerCase() == expected.trim().toLowerCase();
  }
}
