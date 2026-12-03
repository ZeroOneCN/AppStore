import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../core/api_exception.dart';
import '../core/app_config.dart';
import '../data/models.dart';
import 'download_service.dart';
import 'installed_apk_extractor.dart';

/// 增量更新服务：下载差异补丁并与本地旧安装包合并重建新安装包。
///
/// 仅当本机已安装较低版本，且能拿到该版本的安装包时才命中：
/// 优先用下载目录里的旧包，缺失时从本机已安装应用提取 base.apk 补齐基线。
/// 任一环节失败都不会影响正常使用，调用方回退到全量下载即可。
class PatchService {
  PatchService._();

  /// 全局单例。
  static final PatchService instance = PatchService._();

  /// 补丁下载最多尝试次数。
  static const int _maxAttempts = 2;

  /// 补丁文件头长度：魔数 5 + 旧包大小 8 + 新包大小 8。
  static const int _headerBytes = 21;

  /// COPY 记录：从旧包指定偏移复制。
  static const int _opCopy = 0x01;

  /// INSERT 记录：直接写入新内容。
  static const int _opInsert = 0x02;

  /// 尝试用增量补丁重建目标版本安装包。
  ///
  /// 返回重建并校验通过的安装包；条件不满足或校验失败时返回 `null`，
  /// 由调用方回退到全量下载。
  ///
  /// - [release] 目标版本信息（含目标 SHA-256 与文件大小）
  /// - [fileKey] 目标版本缓存标识，决定重建后的文件名
  /// - [installedVersionCode] 本机已安装版本号
  /// - [packageName] / [slug] 用于定位本地缓存旧包
  /// - [loadInfo] 拉取服务端补丁信息
  /// - [onProgress] 补丁下载进度
  /// - [onPatchStart] 开始下载补丁时回调补丁总字节，便于界面切换文案
  Future<File?> tryApplyIncremental({
    required ReleaseInfo release,
    required String fileKey,
    required int installedVersionCode,
    required Future<PatchInfo> Function() loadInfo,
    required void Function(int received, int total) onProgress,
    String? packageName,
    String? slug,
    void Function(int patchSize)? onPatchStart,
    CancelToken? cancelToken,
  }) async {
    final dir = await DownloadService.instance.ensureDownloadsDir();
    final info = await loadInfo();
    if (!info.available || info.size <= 0 || info.url.isEmpty) return null;
    if (info.targetSha256.isNotEmpty &&
        info.targetSha256.toLowerCase() != release.sha256.toLowerCase()) {
      return null;
    }

    // 缓存里没有旧包（例如刚清理过安装包缓存）时，从本机已安装应用提取 base.apk。
    // 系统安装时按原字节拷贝，提取结果与服务端源包摘要一致即可继续差分；
    // 提取失败或摘要不符则回退全量下载。
    var oldFile = await _findCachedApk(
      dir,
      installedVersionCode,
      packageName,
      slug,
    );
    if (oldFile == null && packageName != null && packageName.isNotEmpty) {
      oldFile = await InstalledApkExtractor.instance.extract(
        packageName: packageName,
        versionCode: installedVersionCode,
        targetDir: dir,
      );
    }
    if (oldFile == null) return null;

    final oldSize = await oldFile.length();
    if (oldSize <= 0) return null;
    if (info.sourceSha256.isNotEmpty &&
        await _sha256OfFile(oldFile) != info.sourceSha256.toLowerCase()) {
      return null;
    }

    final patchFile = File(
      '${dir.path}/patch-${DownloadService.sanitizeKey(fileKey)}-${info.fromVersionCode}.patch',
    );

    onPatchStart?.call(info.size);
    try {
      await _downloadPatch(
        url: info.url,
        file: patchFile,
        expectedSize: info.size,
        expectedSha256: info.sha256,
        onProgress: onProgress,
        cancelToken: cancelToken,
      );

      final patchBytes = await patchFile.readAsBytes();
      if (info.sha256.isNotEmpty &&
          sha256.convert(patchBytes).toString().toLowerCase() !=
              info.sha256.toLowerCase()) {
        throw const ApiException('补丁校验失败');
      }

      final targetFile = File(
        '${dir.path}/${DownloadService.sanitizeKey(fileKey)}.apk',
      );
      await _applyPatch(
        oldFile: oldFile,
        patch: patchBytes,
        target: targetFile,
        expectedSize: release.fileSize,
        cancelToken: cancelToken,
      );

      final targetSha = await _sha256OfFile(targetFile);
      if (release.sha256.isNotEmpty &&
          targetSha != release.sha256.toLowerCase()) {
        await targetFile.delete();
        throw const ApiException('增量重建校验失败');
      }
      debugPrint(
        '[Patch] ${packageName ?? fileKey} 增量重建完成 '
        '${await targetFile.length()} 字节（补丁 ${info.size} 字节）',
      );

      // 旧版本安装包已被新版本替代，删除以释放空间
      try {
        await oldFile.delete();
      } catch (_) {
        // 删除失败不影响本次安装
      }
      return targetFile;
    } finally {
      try {
        if (await patchFile.exists()) await patchFile.delete();
      } catch (_) {
        // 补丁临时文件清理失败忽略
      }
    }
  }

  /// 在下载目录中查找本机已安装版本的安装包缓存。
  Future<File?> _findCachedApk(
    Directory dir,
    int versionCode,
    String? packageName,
    String? slug,
  ) async {
    final keys = <String>[
      if (packageName != null && packageName.isNotEmpty)
        '$packageName-$versionCode',
      if (slug != null && slug.isNotEmpty) '$slug-$versionCode',
    ];

    for (final key in keys) {
      final file = File('${dir.path}/${DownloadService.sanitizeKey(key)}.apk');
      if (await file.exists() && await file.length() > 0) return file;
    }
    return null;
  }

  /// 下载补丁文件，失败时删除半成品并重试一次。
  Future<void> _downloadPatch({
    required String url,
    required File file,
    required int expectedSize,
    required String expectedSha256,
    required void Function(int received, int total) onProgress,
    CancelToken? cancelToken,
  }) async {
    final dio = Dio(
      BaseOptions(
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(minutes: 5),
      ),
    );

    Object? lastError;
    for (var attempt = 1; attempt <= _maxAttempts; attempt++) {
      if (cancelToken?.isCancelled ?? false) {
        throw const ApiException('增量更新已取消');
      }
      try {
        await _downloadPatchOnce(
          dio: dio,
          url: url,
          file: file,
          expectedSize: expectedSize,
          expectedSha256: expectedSha256,
          onProgress: onProgress,
          cancelToken: cancelToken,
        );
        return;
      } on ApiException catch (error) {
        lastError = error;
        if (await file.exists()) await file.delete();
      } on DioException catch (error) {
        if (CancelToken.isCancel(error)) rethrow;
        lastError = error;
        if (await file.exists()) await file.delete();
      } on SocketException catch (error) {
        lastError = error;
        if (await file.exists()) await file.delete();
      }
      if (attempt < _maxAttempts) {
        await Future<void>.delayed(Duration(milliseconds: 800 * attempt));
      }
    }

    if (lastError is ApiException) throw lastError;
    throw ApiException('补丁下载失败：${lastError ?? '未知错误'}');
  }

  /// 执行一次补丁下载请求，按已有长度续传。
  Future<void> _downloadPatchOnce({
    required Dio dio,
    required String url,
    required File file,
    required int expectedSize,
    required String expectedSha256,
    required void Function(int received, int total) onProgress,
    CancelToken? cancelToken,
  }) async {
    final existing = await file.exists() ? await file.length() : 0;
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
      if (await file.exists()) await file.delete();
      throw const ApiException('补丁续传位置已失效');
    }
    if (status >= 400) {
      throw ApiException('补丁下载失败（HTTP $status）');
    }

    final body = response.data;
    if (body == null) throw const ApiException('补丁响应为空');

    final contentLength =
        int.tryParse(
          response.headers.value(Headers.contentLengthHeader) ?? '',
        ) ??
        0;
    var received = existing;
    final total = status == 206 ? existing + contentLength : contentLength;
    final append = status == 206 && existing > 0;

    final raf = await file.open(
      mode: append ? FileMode.append : FileMode.write,
    );
    try {
      await for (final chunk in body.stream) {
        raf.writeFromSync(chunk);
        received += chunk.length;
        onProgress(received, total > 0 ? total : expectedSize);
      }
    } finally {
      await raf.close();
    }

    final length = await file.length();
    if (length != expectedSize) {
      throw ApiException('补丁不完整（$length/$expectedSize 字节）');
    }
    if (expectedSha256.isNotEmpty &&
        await _sha256OfFile(file) != expectedSha256.toLowerCase()) {
      throw const ApiException('补丁 SHA-256 校验失败');
    }
  }

  /// 按 ASPT1 记录把旧安装包与补丁合并，边读边写目标文件。
  Future<void> _applyPatch({
    required File oldFile,
    required Uint8List patch,
    required File target,
    required int expectedSize,
    CancelToken? cancelToken,
  }) async {
    if (patch.length < _headerBytes) throw const ApiException('补丁格式无效');
    if (String.fromCharCodes(patch.sublist(0, 5)) != 'ASPT1') {
      throw const ApiException('补丁格式无效');
    }

    final header = ByteData.sublistView(patch);
    final oldSize = header.getUint64(5);
    final newSize = header.getUint64(13);
    if (expectedSize > 0 && newSize != expectedSize) {
      throw const ApiException('补丁目标大小与版本信息不一致');
    }
    if (await oldFile.length() != oldSize) {
      throw const ApiException('本地旧安装包与补丁不匹配');
    }

    final source = await oldFile.open();
    final sink = await target.open(mode: FileMode.write);
    try {
      var pointer = _headerBytes;
      var written = 0;

      while (pointer < patch.length) {
        if (cancelToken?.isCancelled ?? false) {
          throw const ApiException('增量更新已取消');
        }

        final type = patch[pointer];
        pointer += 1;

        if (type == _opCopy) {
          if (pointer + 12 > patch.length) {
            throw const ApiException('补丁记录被截断');
          }
          final offset = header.getUint64(pointer);
          final length = header.getUint32(pointer + 8);
          pointer += 12;
          if (offset + length > oldSize || written + length > newSize) {
            throw const ApiException('补丁复制范围越界');
          }
          await source.setPosition(offset);
          final bytes = await source.read(length);
          if (bytes.length != length) {
            throw const ApiException('旧安装包内容不完整');
          }
          await sink.writeFrom(bytes);
          written += length;
          continue;
        }

        if (type == _opInsert) {
          if (pointer + 4 > patch.length) {
            throw const ApiException('补丁记录被截断');
          }
          final length = header.getUint32(pointer);
          pointer += 4;
          if (pointer + length > patch.length || written + length > newSize) {
            throw const ApiException('补丁写入范围越界');
          }
          await sink.writeFrom(patch, pointer, pointer + length);
          pointer += length;
          written += length;
          continue;
        }

        throw const ApiException('补丁记录类型未知');
      }

      if (written != newSize) throw const ApiException('补丁重建长度不符');
    } finally {
      await source.close();
      await sink.close();
    }
  }

  /// 流式计算文件 SHA-256 小写十六进制摘要。
  Future<String> _sha256OfFile(File file) async {
    final digest = await sha256.bind(file.openRead()).first;
    return digest.toString().toLowerCase();
  }
}
