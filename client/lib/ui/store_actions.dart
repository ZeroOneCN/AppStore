import 'package:flutter/material.dart';

import '../core/api_exception.dart';
import '../data/app_repository.dart';
import '../data/models.dart';
import '../services/install_service.dart';
import '../services/installed_apps_service.dart';
import 'pages/app_detail_page.dart';
import 'pages/download_install_page.dart';

/// 打开应用详情页，展示截图、介绍、历史版本与下载入口。
///
/// [context] 为当前页面上下文，[app] 为卡片数据。
void openAppDetail(BuildContext context, AppSummary app) {
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => AppDetailPage(slug: app.slug, initialName: app.name),
    ),
  );
}

/// 立即安装：先拉取详情拿到当前版本与签名票据，再进入下载安装页。
///
/// 网页作品交由系统浏览器打开；无可用版本或网络异常时用 SnackBar 提示。
/// 返回的 Future 在安装页关闭或直接打开网页后完成，供按钮恢复状态使用。
Future<void> installApp(BuildContext context, AppSummary app) async {
  final messenger = ScaffoldMessenger.of(context);
  final navigator = Navigator.of(context);

  try {
    final detail = await AppRepository.instance.getApp(app.slug);
    if (!context.mounted) return;

    if (app.isWeb) {
      final url = detail.webUrl;
      if (url == null || url.isEmpty) {
        throw const ApiException('该作品暂无可访问地址');
      }
      final opened = await InstallService.instance.openUrl(url);
      if (!opened) throw const ApiException('无法打开该链接');
      return;
    }

    final release = detail.currentRelease;
    if (release == null) {
      throw const ApiException('该应用暂无可下载版本');
    }

    await navigator.push(
      MaterialPageRoute<bool>(
        builder: (_) => DownloadInstallPage(
          appName: app.name,
          packageName: detail.packageName ?? app.packageName,
          iconUrl: app.iconUrl,
          slug: app.slug,
          fileKey: '${app.slug}-${release.versionCode}',
          loadRelease: () async {
            // 每次进入下载页都重新取票据，避免使用过期签名地址
            final ticket = await AppRepository.instance.downloadTicket(
              release.id,
            );
            return release.copyWith(downloadUrl: ticket);
          },
        ),
      ),
    );
    // 安装页返回后确认是否已安装，让列表按钮立即切换为「打开」
    await InstalledAppsService.instance.markInstalled(
      detail.packageName ?? app.packageName,
    );
  } on ApiException catch (error) {
    messenger.showSnackBar(SnackBar(content: Text(error.message)));
  } catch (error) {
    messenger.showSnackBar(SnackBar(content: Text('操作失败：$error')));
  }
}
