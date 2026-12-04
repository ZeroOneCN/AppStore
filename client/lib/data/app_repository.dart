import '../core/api_client.dart';
import '../core/api_exception.dart';
import 'models.dart';

/// 公开应用接口仓库。
class AppRepository {
  AppRepository._();

  /// 全局单例。
  static final AppRepository instance = AppRepository._();

  /// 查询公开应用列表。
  ///
  /// [type] 取分区 key（由后台动态维护），[sort] 可取 recent / name / downloads。
  Future<List<AppSummary>> listApps({
    String? q,
    String? type,
    String? category,
    String? tag,
    String? developer,
    String? sort,
  }) async {
    final data = await ApiClient.instance.getJson(
      '/api/public/apps',
      query: {
        if (q != null && q.trim().isNotEmpty) 'q': q.trim(),
        if (type != null && type.isNotEmpty) 'type': type,
        if (category != null && category.isNotEmpty) 'category': category,
        if (tag != null && tag.isNotEmpty) 'tag': tag,
        if (developer != null && developer.isNotEmpty) 'developer': developer,
        if (sort != null && sort.isNotEmpty) 'sort': sort,
      },
    );

    if (data is! Map<String, dynamic>) {
      throw const ApiException('应用列表返回格式异常');
    }
    final items = data['items'];
    if (items is! List) return const [];
    return items
        .whereType<Map<String, dynamic>>()
        .map(AppSummary.fromJson)
        .toList(growable: false);
  }

  /// 查询公开应用的启用分区列表，供类型筛选与标签展示。
  Future<List<AppSection>> listSections() async {
    final data = await ApiClient.instance.getJson('/api/public/sections');
    if (data is! Map<String, dynamic>) {
      throw const ApiException('分区列表返回格式异常');
    }
    final items = data['items'];
    if (items is! List) return const [];
    return items
        .whereType<Map<String, dynamic>>()
        .map(AppSection.fromJson)
        .toList(growable: false);
  }

  /// 按访问标识查询应用详情。
  Future<AppDetail> getApp(String slug) async {
    final data = await ApiClient.instance.getJson('/api/public/apps/$slug');
    if (data is! Map<String, dynamic>) {
      throw const ApiException('应用详情返回格式异常');
    }
    return AppDetail.fromJson(data);
  }

  /// 查询应用的全部已发布版本（含更新日志与包信息）。
  Future<List<VersionSummary>> listReleases(String slug) async {
    final data = await ApiClient.instance.getJson(
      '/api/public/apps/$slug/releases',
    );
    if (data is! Map<String, dynamic>) {
      throw const ApiException('版本列表返回格式异常');
    }
    final items = data['items'];
    if (items is! List) return const [];
    return items
        .whereType<Map<String, dynamic>>()
        .map(VersionSummary.fromJson)
        .toList(growable: false);
  }

  /// 查询从指定旧版本到目标版本的增量补丁信息。
  ///
  /// 服务端未生成补丁或补丁不划算时返回 `available = false`，调用方应回退全量下载。
  Future<PatchInfo> patchInfo(String releaseId, int fromVersionCode) async {
    final data = await ApiClient.instance.getJson(
      '/api/public/releases/$releaseId/patch',
      query: {'from': '$fromVersionCode'},
    );
    if (data is! Map<String, dynamic>) {
      throw const ApiException('补丁信息返回格式异常');
    }
    return PatchInfo.fromJson(data);
  }

  /// 获取某个版本的签名下载地址。
  ///
  /// 返回的地址可能是服务端的绝对地址，下载前需经 AppConfig.resolve 重写主机。
  Future<String> downloadTicket(String releaseId) async {
    final data = await ApiClient.instance.getJson('/api/public/releases/$releaseId/download-ticket');
    if (data is! Map<String, dynamic>) {
      throw const ApiException('下载票据返回格式异常');
    }
    final url = data['url'];
    if (url is! String || url.isEmpty) {
      throw const ApiException('下载票据缺少地址');
    }
    return url;
  }
}
