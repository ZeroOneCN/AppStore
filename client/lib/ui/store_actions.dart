import 'package:flutter/material.dart';

import '../core/api_exception.dart';
import '../core/app_messenger.dart';
import '../data/app_repository.dart';
import '../data/models.dart';
import '../services/install_service.dart';
import '../services/install_task_service.dart';
import 'pages/app_detail_page.dart';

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

/// 安装任务键：优先包名，网页作品与无包名应用退回访问标识。
String appTaskKey(AppSummary app) {
  final packageName = app.packageName;
  if (packageName != null && packageName.isNotEmpty) return packageName;
  return app.slug;
}

/// 应用级任务键：详情页与更新列表没有卡片对象时用它。
String releaseTaskKey({String? packageName, required String slug}) {
  if (packageName != null && packageName.isNotEmpty) return packageName;
  return slug;
}

/// 立即安装/更新：在按钮内联展示进度，不再跳转下载页。
///
/// 网页作品交由系统浏览器打开；下载、校验、授权与安装由
/// [InstallTaskService] 在后台推进，按钮订阅任务状态显示百分比。
Future<void> installApp(BuildContext context, AppSummary app) async {
  if (app.isWeb) {
    await _openWeb(app);
    return;
  }

  await InstallTaskService.instance.start(
    key: appTaskKey(app),
    name: app.name,
    slug: app.slug,
    packageName: app.packageName,
    iconUrl: app.iconUrl,
    loadRelease: () => loadSignedRelease(app.slug),
  );
}

/// 拉取应用详情并换取新的签名下载地址。
///
/// 每次调用都会重新取票据，续传与失败重试都依赖它拿到未过期的地址。
Future<ReleaseInfo> loadSignedRelease(String slug) async {
  final detail = await AppRepository.instance.getApp(slug);
  final release = detail.currentRelease;
  if (release == null) {
    throw const ApiException('该应用暂无可下载版本');
  }
  final ticket = await AppRepository.instance.downloadTicket(release.id);
  return release.copyWith(downloadUrl: ticket);
}

/// 打开网页作品。
Future<void> _openWeb(AppSummary app) async {
  try {
    final detail = await AppRepository.instance.getApp(app.slug);
    final url = detail.webUrl;
    if (url == null || url.isEmpty) {
      throw const ApiException('该作品暂无可访问地址');
    }
    final opened = await InstallService.instance.openUrl(url);
    if (!opened) throw const ApiException('无法打开该链接');
  } on ApiException catch (error) {
    showAppMessage(error.message);
  } catch (error) {
    showAppMessage('打开失败：$error');
  }
}
