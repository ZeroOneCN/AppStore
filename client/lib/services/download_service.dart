import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import '../core/api_exception.dart';
import '../core/app_config.dart';

/// 分段并发下载的可调参数。
class DownloadTuning {
  /// 创建分段下载参数。
  ///
  /// [segments] 为并发分片数上限，[minSegmentBytes] 为单分片最小字节数，
  /// [maxAttempts] 为单个分片的最大尝试次数。
  const DownloadTuning({
    this.segments = 4,
    this.minSegmentBytes = 2 * 1024 * 1024,
    this.maxAttempts = 3,
  });

  /// 并发分片数上限，实际数量按文件大小自动收敛。
  final int segments;

  /// 单个分片的最小字节数，低于该值时退回单连接下载。
  final int minSegmentBytes;

  /// 单个分片的最大尝试次数。
  final int maxAttempts;
}

/// APK 下载服务：支持分段并发、断点续传、失败自动重试、进度回调与 SHA-256 校验。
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

  /// 已完整下载并通过校验的安装包标识集合。
  ///
  /// 下载成功时写一个 `{key}.ok` 标记，启动或回到前台时重扫目录；
  /// 界面上据此把「获取」切成「安装」，即使用户取消了系统安装器，
  /// 也不会因为找不到已下载的包而重新走一遍下载。
  final ValueNotifier<Set<String>> completedKeys =
      ValueNotifier<Set<String>>(const <String>{});

  /// 正在下载的文件标识。
  ///
  /// 多个应用同时下载时，一个任务装完后会触发缓存清理；清理必须跳过这些
  /// 仍在写入的 `.apk` / `.partN` / `.patch`，否则会把别的任务的半成品删掉，
  /// 表现为 `PathNotFoundException: Cannot retrieve length of file`。
  final Set<String> _activeDownloadKeys = <String>{};

  /// 判断目录项是否属于正在下载的任务。
  ///
  /// @param name 目录内文件名
  /// @return 属于进行中的下载时返回 true
  bool _belongsToActiveDownload(String name) {
    for (final base in _activeDownloadKeys) {
      if (name == '$base.apk' ||
          name == '$base.ok' ||
          name == '$base.segments.json' ||
          name.startsWith('$base.part') ||
          (name.startsWith('patch-$base-') && name.endsWith('.patch'))) {
        return true;
      }
    }
    return false;
  }

  /// 读取文件字节数；文件不存在或已被并发清理时返回 0。
  ///
  /// @param file 目标文件
  /// @return 字节数，读取失败时为 0
  Future<int> _lengthOrZero(File file) async {
    try {
      return await file.exists() ? await file.length() : 0;
    } catch (_) {
      return 0;
    }
  }

  /// 删除文件；文件已被并发清理或删除失败时忽略。
  ///
  /// @param file 目标文件
  Future<void> _deleteQuietly(File file) async {
    try {
      await file.delete();
    } catch (_) {
      // 已不存在或被占用，交给下次清理
    }
  }

  /// 判断某个安装包是否已经完整下载到本地。
  bool isCompleted(String fileKey) =>
      completedKeys.value.contains(sanitizeKey(fileKey));

  /// 扫描下载目录里带 `.ok` 标记且安装包仍存在的记录。
  ///
  /// 安装包已被清理时顺手删掉孤儿标记，避免缓存统计虚高；
  /// 读取失败时保留上一次结果，不抛错打断启动流程。
  Future<void> scanCompleted() async {
    try {
      final dir = await ensureDownloadsDir();
      final keys = <String>{};
      await for (final entity in dir.list(followLinks: false)) {
        if (entity is! File) continue;
        final name = entity.path.split(Platform.pathSeparator).last;
        if (!name.endsWith('.ok')) continue;
        final base = name.substring(0, name.length - 3);
        final apk = File('${dir.path}/$base.apk');
        // 并发下载或清理时文件可能在 exists 与 length 之间消失，按未完成处理
        if (await _lengthOrZero(apk) > 0) {
          keys.add(base);
          continue;
        }
        try {
          await entity.delete();
        } catch (_) {
          // 标记删除失败不影响已下载集合
        }
      }
      completedKeys.value = keys;
    } catch (_) {
      // 目录不可读时保持上一次状态
    }
  }

  /// 记录一个完整下载的安装包，写入标记文件供下次启动恢复。
  Future<void> _markCompleted(String base) async {
    completedKeys.value = {...completedKeys.value, base};
    try {
      final dir = await ensureDownloadsDir();
      await File('${dir.path}/$base.ok').writeAsString('1', flush: true);
    } catch (_) {
      // 标记写入失败不影响本次安装流程
    }
  }

  /// 对外标记某个安装包已完整落盘。
  ///
  /// 增量补丁重建出的全量包不走 [download]，由调用方在校验通过后调用；
  /// 写入标记后更新页即可把按钮切成「安装」，返回后无需重新下载。
  Future<void> markCompleted(String fileKey) =>
      _markCompleted(sanitizeKey(fileKey));

  /// 计算分段区间，供并发下载使用。
  ///
  /// [total] 为文件总字节数，[tuning] 为分段参数。返回每段的序号与起止字节
  /// （含首尾）；文件太小、总大小未知或参数不足两段时返回 null，
  /// 由调用方退回单连接下载。
  static List<({int index, int start, int end})>? planSegments(
    int total,
    DownloadTuning tuning,
  ) {
    if (total <= 0 || tuning.segments < 2 || tuning.minSegmentBytes <= 0) {
      return null;
    }
    final count = math.min(tuning.segments, total ~/ tuning.minSegmentBytes);
    if (count < 2) return null;

    final base = total ~/ count;
    final extra = total % count;
    final plan = <({int index, int start, int end})>[];
    var start = 0;
    for (var i = 0; i < count; i++) {
      final size = base + (i < extra ? 1 : 0);
      plan.add((index: i, start: start, end: start + size - 1));
      start += size;
    }
    return plan;
  }

  /// 确保应用私有下载目录存在并返回。
  Future<Directory> ensureDownloadsDir() async {
    final supportDir = await getApplicationSupportDirectory();
    final dir = Directory('${supportDir.path}/downloads');
    await dir.create(recursive: true);
    return dir;
  }

  /// 读取本地已下载的字节数，用于界面在续传前展示真实进度。
  ///
  /// 单连接半成品在 `{key}.apk`，分段下载的半成品在 `{key}.partN`；
  /// 两者都没有时返回 0。
  Future<int> cachedBytes(String fileKey) async {
    final dir = await ensureDownloadsDir();
    final base = sanitizeKey(fileKey);
    final file = File('${dir.path}/$base.apk');
    final length = await _lengthOrZero(file);
    if (length > 0) return length;

    var total = 0;
    await for (final entity in dir.list(followLinks: false)) {
      if (entity is! File) continue;
      final name = entity.path.split(Platform.pathSeparator).last;
      if (!name.startsWith('$base.part')) continue;
      total += await _lengthOrZero(entity);
    }
    return total;
  }

  /// 统计下载目录内全部文件的总字节数。
  ///
  /// 包含安装包、增量补丁、分段下载残留、`.segments.json` 与 `.ok` 标记，
  /// 与文件管理器看到的 `files/downloads` 目录占用保持一致。
  Future<int> cacheSize({Directory? dir}) async {
    final target = dir ?? await ensureDownloadsDir();
    if (!await target.exists()) return 0;
    var total = 0;
    await for (final entity in target.list(followLinks: false)) {
      if (entity is! File) continue;
      total += await entity.length();
    }
    return total;
  }

  /// 统计应用私有数据目录的总字节数。
  ///
  /// Android 上 `getApplicationSupportDirectory()` 为 `/data/user/0/<包名>/files`，
  /// 其父目录即 `/data/data/<包名>`。递归统计 files、cache、databases、
  /// shared_prefs 等全部文件，结果与系统设置里看到的应用数据大小一致。
  Future<int> appDataSize() async {
    try {
      final support = await getApplicationSupportDirectory();
      return await _directorySize(support.parent);
    } catch (_) {
      return 0;
    }
  }

  /// 递归统计目录内全部文件字节数，权限异常的分支直接跳过。
  Future<int> _directorySize(Directory dir) async {
    var total = 0;
    try {
      await for (final entity in dir.list(followLinks: false)) {
        if (entity is File) {
          try {
            total += await entity.length();
          } catch (_) {
            // 单个文件不可读时跳过
          }
        } else if (entity is Directory) {
          total += await _directorySize(entity);
        }
      }
    } catch (_) {
      // 子目录不可读时跳过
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
  /// - 分段下载残留的 `.partN` 与 `.segments.json` 只在 [keepKey] 上保留；
  /// - 删除失败不抛错，返回实际释放的字节数。
  Future<int> pruneCache({
    String? keepKey,
    int keep = 1,
    int maxBytes = 200 * 1024 * 1024,
    Directory? dir,
  }) async {
    final target = dir ?? await ensureDownloadsDir();
    if (!await target.exists()) return 0;

    final keepBase = keepKey == null ? null : sanitizeKey(keepKey);
    final keepName = keepBase == null ? null : '$keepBase.apk';
    final files = <File>[];
    final patches = <File>[];
    final segments = <File>[];
    await for (final entity in target.list(followLinks: false)) {
      if (entity is! File) continue;
      final name = entity.path.split(Platform.pathSeparator).last;
      // 正在下载的任务由下载流程自己管理，清理时整体跳过
      if (_belongsToActiveDownload(name)) continue;
      final isSegmentArtifact =
          name.contains('.part') || name.endsWith('.segments.json');
      if (isSegmentArtifact) {
        // 进行中的分段任务不清理，其余都是中断后留下的残渣
        if (keepBase != null && name.startsWith('$keepBase.part')) continue;
        if (keepBase != null && name == '$keepBase.segments.json') continue;
        segments.add(entity);
        continue;
      }
      if (entity.path.endsWith('.patch')) {
        patches.add(entity);
        continue;
      }
      if (!entity.path.endsWith('.apk')) continue;
      if (keepName != null && name == keepName) continue;
      files.add(entity);
    }

    var freed = 0;
    // 补丁与分片残渣先清：它们不参与续传，也不做增量基线，留着纯粹占空间。
    for (final artifact in [...patches, ...segments]) {
      final size = await _lengthOrZero(artifact);
      try {
        await artifact.delete();
        freed += size;
      } catch (_) {
        // 删除失败（被占用等）跳过，下次再清
      }
    }
    if (files.isEmpty) return freed;

    // 新的在前：从最新往里数，装得下的留下，超出的从最旧开始删
    final stamps = <File, DateTime>{};
    for (final file in files) {
      try {
        stamps[file] = (await file.stat()).modified;
      } catch (_) {
        // 文件已被并发清理，跳过
      }
    }
    files.removeWhere((file) => !stamps.containsKey(file));
    files.sort((a, b) => stamps[b]!.compareTo(stamps[a]!));

    var kept = 0;
    var keptBytes = 0;
    for (final file in files) {
      final size = await _lengthOrZero(file);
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
        // 安装包被清掉后同步删除完成标记，避免下载集合与目录内容脱节
        final name = file.path.split(Platform.pathSeparator).last;
        final base = name.substring(0, name.length - 4);
        final marker = File('${target.path}/$base.ok');
        if (await marker.exists()) {
          freed += await marker.length();
          await marker.delete();
        }
      } catch (_) {
        // 删除失败（被占用等）跳过，下次再清
      }
    }
    return freed;
  }

  /// 下载安装包到应用私有目录。
  ///
  /// - 全新文件且服务端支持 `Range` 时优先分段并发下载，分片落盘后可断点续传；
  /// - 已存在部分文件、服务端忽略 Range 或分片失败时回退单连接续传，
  ///   网络中断、链接过期或续传位置失效会自动重试，重试前可调用 [refreshUrl]
  ///   换取新的签名下载地址，半成品文件保留并继续续传；
  /// - 完成后按 [expectedSize] 与 [expectedSha256] 校验，失败会删除文件并抛出
  ///   [ApiException]；
  /// - 通过 [onProgress] 回调已接收字节与总字节，总字节未知时传 0；
  /// - [tuning] 控制并发分片数、最小分片体积与分片重试次数；
  /// - [dir] 可指定下载目录，缺省使用应用私有下载目录（主要供测试使用）。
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
    DownloadTuning tuning = const DownloadTuning(),
    Directory? dir,
  }) async {
    final base = sanitizeKey(fileKey);
    // 下载期间登记任务标识，缓存清理会跳过这个任务的安装包与分片
    _activeDownloadKeys.add(base);
    try {
      return await _downloadFile(
        url: url,
        base: base,
        expectedSize: expectedSize,
        expectedSha256: expectedSha256,
        onProgress: onProgress,
        cancelToken: cancelToken,
        refreshUrl: refreshUrl,
        tuning: tuning,
        dir: dir,
      );
    } finally {
      _activeDownloadKeys.remove(base);
    }
  }

  /// [download] 的实际实现；[base] 为已规范化的文件标识。
  ///
  /// 拆分出来是为了让调用方在进入真实下载前登记 `_activeDownloadKeys`，
  /// 避免并发任务收尾清理时误删这里正在写入的文件。
  Future<File> _downloadFile({
    required String url,
    required String base,
    required int expectedSize,
    required String expectedSha256,
    required void Function(int received, int total) onProgress,
    CancelToken? cancelToken,
    Future<String> Function()? refreshUrl,
    DownloadTuning tuning = const DownloadTuning(),
    Directory? dir,
  }) async {
    final targetDir = dir ?? await ensureDownloadsDir();
    final file = File('${targetDir.path}/$base.apk');

    final existing = await _lengthOrZero(file);
    // 已完整下载过的文件直接校验，避免重复流量
    if (existing > 0 && expectedSize > 0 && existing >= expectedSize) {
      if (await _matchesSha256(file, expectedSha256)) {
        onProgress(expectedSize, expectedSize);
        await _markCompleted(base);
        return file;
      }
      await _deleteQuietly(file);
    }

    final dio = Dio(
      BaseOptions(
        connectTimeout: _connectTimeout,
        receiveTimeout: _receiveTimeout,
      ),
    );

    // 新文件优先尝试分段并发；半成品、范围不支持或分片失败都回退单连接
    if (existing == 0 && expectedSize > 0) {
      try {
        final merged = await _downloadSegmented(
          dio: dio,
          url: url,
          file: file,
          base: base,
          dir: targetDir,
          expectedSize: expectedSize,
          expectedSha256: expectedSha256,
          tuning: tuning,
          onProgress: onProgress,
          cancelToken: cancelToken,
          refreshUrl: refreshUrl,
        );
        if (merged != null) {
          await _markCompleted(base);
          return merged;
        }
      } on _SegmentUnsupported {
        // 服务端不支持 Range 或分片边界不一致，继续走单连接
      } on ApiException {
        if (cancelToken?.isCancelled ?? false) rethrow;
      } on DioException catch (error) {
        if ((cancelToken?.isCancelled ?? false) || CancelToken.isCancel(error)) {
          rethrow;
        }
      } on SocketException {
        // 分片连接失败，单连接重试兜底
      }
      await _clearSegments(dir: targetDir, base: base);
    }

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
        final downloaded = await _downloadOnce(
          dio: dio,
          url: attemptUrl,
          file: file,
          expectedSize: expectedSize,
          expectedSha256: expectedSha256,
          onProgress: onProgress,
          cancelToken: cancelToken,
        );
        await _markCompleted(base);
        return downloaded;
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
    var existing = await _lengthOrZero(file);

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
      await _deleteQuietly(file);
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

    final length = await _lengthOrZero(file);
    if (expectedSize > 0 && length != expectedSize) {
      await _deleteQuietly(file);
      throw ApiException('下载不完整（$length/$expectedSize 字节），请重试');
    }
    if (!await _matchesSha256(file, expectedSha256)) {
      await _deleteQuietly(file);
      throw const ApiException('SHA-256 校验失败，安装包已删除');
    }

    return file;
  }

  /// 尝试分段并发下载一个全新安装包。
  ///
  /// 返回 `null` 表示文件太小或参数不足以分段；服务端忽略 Range 或分片边界
  /// 与版本信息不一致时抛出 [_SegmentUnsupported]，由调用方回退单连接。
  /// 其余失败（网络、校验）同样抛给调用方，统一回退全量下载兜底。
  Future<File?> _downloadSegmented({
    required Dio dio,
    required String url,
    required File file,
    required String base,
    required Directory dir,
    required int expectedSize,
    required String expectedSha256,
    required DownloadTuning tuning,
    required void Function(int received, int total) onProgress,
    CancelToken? cancelToken,
    Future<String> Function()? refreshUrl,
  }) async {
    final plan = planSegments(expectedSize, tuning);
    if (plan == null) return null;

    // 分片数与总大小一致时沿用旧分片续传，否则清空重来
    await _prepareSegments(
      dir: dir,
      base: base,
      total: expectedSize,
      count: plan.length,
    );
    final parts = [
      for (final segment in plan) File('${dir.path}/$base.part${segment.index}'),
    ];
    final received = <int>[
      for (final part in parts) await _lengthOrZero(part),
    ];

    var lastEmitAt = 0;
    /// 汇总各分片已写入字节并按 120ms 节流上报，避免并发写触发过度重建。
    void emit({bool force = false}) {
      final now = DateTime.now().millisecondsSinceEpoch;
      if (!force && now - lastEmitAt < 120) return;
      lastEmitAt = now;
      final sum = received.fold<int>(0, (acc, value) => acc + value);
      onProgress(sum > expectedSize ? expectedSize : sum, expectedSize);
    }

    emit(force: true);

    // 子令牌：任一分支失败时立即叫停其余分片，避免继续占带宽
    final childToken = CancelToken();
    if (cancelToken != null) {
      cancelToken.whenCancel.then((_) => childToken.cancel('用户取消'));
    }

    try {
      await Future.wait<void>(
        [
          for (var i = 0; i < plan.length; i++)
            _downloadSegment(
              dio: dio,
              url: url,
              part: parts[i],
              start: plan[i].start,
              end: plan[i].end,
              expectedTotal: expectedSize,
              tuning: tuning,
              cancelToken: childToken,
              refreshUrl: refreshUrl,
              onWritten: (written) {
                received[i] = written;
                emit();
              },
            ),
        ],
        eagerError: true,
      );
    } catch (error) {
      if (!childToken.isCancelled) childToken.cancel('分片失败');
      rethrow;
    }

    if (cancelToken?.isCancelled ?? false) {
      throw const ApiException('下载已取消');
    }

    // 顺序合并分片；任何一步失败都清掉分片，让调用方回退全量
    final sink = file.openWrite();
    try {
      for (final part in parts) {
        await sink.addStream(part.openRead());
      }
    } finally {
      await sink.close();
    }

    final length = await _lengthOrZero(file);
    if (length != expectedSize) {
      await _deleteQuietly(file);
      await _clearSegments(dir: dir, base: base);
      throw ApiException('分片合并后大小不符（$length/$expectedSize 字节）');
    }
    if (!await _matchesSha256(file, expectedSha256)) {
      await _deleteQuietly(file);
      await _clearSegments(dir: dir, base: base);
      throw const ApiException('SHA-256 校验失败，安装包已删除');
    }

    await _clearSegments(dir: dir, base: base);
    emit(force: true);
    return file;
  }

  /// 下载单个分片到 `.partN` 文件。
  ///
  /// [start] 与 [end] 为该分片在完整文件中的起止字节（含），
  /// [expectedTotal] 用于核对 `Content-Range` 返回的总大小；
  /// 每次写入后通过 [onWritten] 上报该分片已写入的绝对字节数。
  Future<void> _downloadSegment({
    required Dio dio,
    required String url,
    required File part,
    required int start,
    required int end,
    required int expectedTotal,
    required DownloadTuning tuning,
    required void Function(int written) onWritten,
    Future<String> Function()? refreshUrl,
    CancelToken? cancelToken,
  }) async {
    final target = end - start + 1;

    for (var attempt = 1; attempt <= tuning.maxAttempts; attempt++) {
      if (cancelToken?.isCancelled ?? false) {
        throw const ApiException('下载已取消');
      }

      var written = await _lengthOrZero(part);
      if (written > target) {
        // 分片边界变化留下的旧文件，长度已超出本段，删掉从头下载
        await _deleteQuietly(part);
        written = 0;
      }
      if (written >= target) {
        onWritten(target);
        return;
      }
      onWritten(written);

      try {
        final attemptUrl =
            attempt == 1 || refreshUrl == null ? url : await refreshUrl();
        final response = await dio.getUri<ResponseBody>(
          AppConfig.instance.resolve(attemptUrl),
          options: Options(
            responseType: ResponseType.stream,
            headers: {'Range': 'bytes=${start + written}-$end'},
            validateStatus: (status) => status != null && status < 500,
          ),
          cancelToken: cancelToken,
        );

        final status = response.statusCode ?? 0;
        if (status == 416) {
          // 分片位置与服务端不一致：删掉本片，下一轮从头补齐
          await _deleteQuietly(part);
          throw const ApiException('分片续传位置失效');
        }
        if (status == 410) {
          throw const ApiException('下载链接已过期');
        }
        if (status == 200) {
          throw const _SegmentUnsupported('服务端未按 Range 返回分片');
        }
        if (status != 206) {
          throw ApiException('分片下载失败（HTTP $status）');
        }

        final rangeTotal =
            _totalFromContentRange(response.headers.value('content-range'));
        if (rangeTotal != null && rangeTotal != expectedTotal) {
          throw const _SegmentUnsupported('分片总大小与版本信息不一致');
        }

        final body = response.data;
        if (body == null) throw const ApiException('分片响应为空');

        final raf = await part.open(mode: FileMode.append);
        try {
          await for (final chunk in body.stream) {
            raf.writeFromSync(chunk);
            written += chunk.length;
            onWritten(written > target ? target : written);
          }
        } finally {
          await raf.close();
        }

        final length = await _lengthOrZero(part);
        if (length < target) {
          throw ApiException('分片不完整（$length/$target 字节）');
        }
        onWritten(target);
        return;
      } on _SegmentUnsupported {
        rethrow;
      } on ApiException {
        if (cancelToken?.isCancelled ?? false) rethrow;
        if (attempt == tuning.maxAttempts) rethrow;
      } on DioException catch (error) {
        if (CancelToken.isCancel(error)) {
          if (cancelToken?.isCancelled ?? false) rethrow;
          // 兄弟分片失败触发的中断，交给外层回退全量
          throw const ApiException('分片已中止');
        }
        if (attempt == tuning.maxAttempts) rethrow;
      } on SocketException {
        if (attempt == tuning.maxAttempts) rethrow;
      }

      if (attempt < tuning.maxAttempts) {
        await Future<void>.delayed(Duration(milliseconds: 600 * attempt));
      }
    }
  }

  /// 准备分段状态文件。
  ///
  /// 状态文件记录总大小与分片数，避免分片参数变化后按旧边界续传；
  /// 参数不一致时清理旧分片并写入新状态。
  Future<void> _prepareSegments({
    required Directory dir,
    required String base,
    required int total,
    required int count,
  }) async {
    final state = File('${dir.path}/$base.segments.json');
    if (await state.exists()) {
      try {
        final raw = jsonDecode(await state.readAsString());
        if (raw is Map && raw['total'] == total && raw['count'] == count) {
          return;
        }
      } catch (_) {
        // 状态文件损坏，按新任务重新分片
      }
      await _clearSegments(dir: dir, base: base);
    }
    await state.writeAsString(jsonEncode({'total': total, 'count': count}));
  }

  /// 删除某个文件标识下的全部分片与状态文件。
  Future<void> _clearSegments({
    required Directory dir,
    required String base,
  }) async {
    final state = File('${dir.path}/$base.segments.json');
    try {
      if (await state.exists()) await state.delete();
    } catch (_) {
      // 状态文件被占用时留待下次清理
    }

    await for (final entity in dir.list(followLinks: false)) {
      if (entity is! File) continue;
      final name = entity.path.split(Platform.pathSeparator).last;
      if (!name.startsWith('$base.part')) continue;
      try {
        await entity.delete();
      } catch (_) {
        // 分片被占用时留待下次清理
      }
    }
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
    try {
      final digest = await sha256.bind(file.openRead()).first;
      return digest.toString().toLowerCase() == expected.trim().toLowerCase();
    } catch (_) {
      // 文件被并发清理或不可读时按校验失败处理，由调用方重新下载
      return false;
    }
  }
}

/// 服务端不支持分段下载的内部信号，触发单连接回退。
class _SegmentUnsupported implements Exception {
  /// 创建信号，[reason] 仅用于日志排查。
  const _SegmentUnsupported(this.reason);

  /// 触发原因。
  final String reason;

  @override
  String toString() => reason;
}
