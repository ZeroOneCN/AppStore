import '../data/models.dart';

/// 排序项：key 与公开接口的 sort 参数一致。
class AppSortOption {
  /// 创建排序项。
  const AppSortOption(this.key, this.label);

  /// 排序标识。
  final String key;

  /// 展示文案。
  final String label;
}

/// 客户端排序项集合，与后台接口保持一致。
const List<AppSortOption> appSortOptions = [
  AppSortOption('recent', '最近更新'),
  AppSortOption('downloads', '下载最多'),
  AppSortOption('name', '名称排序'),
];

/// 取应用的版本发布时间，缺失时回退到应用更新时间。
String publishedAtOf(AppSummary app) {
  final published = app.currentVersion?.publishedAt;
  if (published != null && published.isNotEmpty) return published;
  return app.updatedAt ?? '';
}

/// 仅把置顶应用移到最前，其余元素保持原有顺序。
///
/// 用于搜索等依赖服务端相关度排序、但需要置顶优先的列表。
List<AppSummary> pinnedFirst(Iterable<AppSummary> source) {
  final list = List<AppSummary>.from(source);
  return [
    ...list.where((app) => app.pinned),
    ...list.where((app) => !app.pinned),
  ];
}

/// 统一排序：置顶应用永远排在最前，组内按 [sortKey] 排序。
///
/// [sortKey] 取 recent / downloads / name 之一，未知值按最近更新处理。
List<AppSummary> sortApps(Iterable<AppSummary> source, String sortKey) {
  final list = List<AppSummary>.from(source);

  int compareByKey(AppSummary a, AppSummary b) {
    switch (sortKey) {
      case 'downloads':
        return b.downloadCount.compareTo(a.downloadCount);
      case 'name':
        return a.name.compareTo(b.name);
      default:
        return publishedAtOf(b).compareTo(publishedAtOf(a));
    }
  }

  list.sort((a, b) {
    if (a.pinned != b.pinned) return a.pinned ? -1 : 1;
    return compareByKey(a, b);
  });
  return list;
}
