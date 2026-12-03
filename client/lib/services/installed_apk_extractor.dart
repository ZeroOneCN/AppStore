import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'download_service.dart';

/// 已安装安装包提取服务。
///
/// 清理安装包缓存后，增量更新缺少本地旧包就无法差分。这里通过原生通道
/// 读取 `/data/app/.../base.apk` 并复制到下载目录，恢复「旧版本安装包」这一
/// 增量基线；安装时系统按原字节拷贝，复制结果与服务端记录的源包摘要一致。
///
/// 提取失败（系统受限、拆分安装包、应用未安装）时返回 `null`，调用方回退全量下载。
class InstalledApkExtractor {
  InstalledApkExtractor._();

  /// 全局单例。
  static final InstalledApkExtractor instance = InstalledApkExtractor._();

  static const MethodChannel _channel = MethodChannel(
    'com.appstore.client/installer',
  );

  /// 提取结果：本地文件与对应版本号。
  static const String _method = 'extractInstalledApk';

  /// 把本机已安装的 [packageName] 安装包复制到 [targetDir]。
  ///
  /// 目标文件名与增量服务查找旧包的规则一致（`包名-版本号.apk`），
  /// 因此提取完成后即可直接参与差分。
  ///
  /// 返回可用的基线文件；已存在同版本文件时直接复用，不重复复制。
  /// 原生不可用、系统拒绝读取或拆分安装包时返回 `null`。
  ///
  /// - [packageName] 目标应用包名
  /// - [versionCode] 本机已安装版本号
  /// - [targetDir] 下载目录，通常为 [DownloadService.ensureDownloadsDir] 的返回值
  Future<File?> extract({
    required String packageName,
    required int versionCode,
    required Directory targetDir,
  }) async {
    if (packageName.isEmpty || versionCode <= 0) return null;
    if (!Platform.isAndroid) return null;

    final file = File(
      '${targetDir.path}/${DownloadService.sanitizeKey('$packageName-$versionCode')}.apk',
    );
    if (await file.exists() && await file.length() > 0) return file;

    try {
      final result = await _channel.invokeMethod<Map<dynamic, dynamic>>(
        _method,
        {'packageName': packageName, 'targetPath': file.path},
      );
      if (result == null) return null;
      final size = (result['size'] as num?)?.toInt() ?? 0;
      if (size <= 0 || !await file.exists()) return null;
      debugPrint('[Extract] $packageName $versionCode 已提取 $size 字节');
      return file;
    } on PlatformException catch (error) {
      debugPrint('[Extract] $packageName 提取失败：${error.message ?? error.code}');
      return null;
    } on MissingPluginException {
      return null;
    } catch (error) {
      debugPrint('[Extract] $packageName 提取异常：$error');
      return null;
    }
  }
}
