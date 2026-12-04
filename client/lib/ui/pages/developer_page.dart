import 'package:flutter/material.dart';

import '../../core/api_exception.dart';
import '../../core/design.dart';
import '../../core/glass.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../widgets/app_tile.dart';
import '../widgets/glass_kit.dart';
import '../widgets/round_glass_button.dart';
import '../widgets/state_views.dart';

/// 开发者主页：展示该开发者名下的全部应用，并支持按名称搜索。
///
/// 公开列表接口没有开发者筛选参数，这里一次拉取全量应用后按开发者 ID
/// 本地过滤，搜索同样在本地完成，避免每输入一个字都请求一次服务端。
class DeveloperPage extends StatefulWidget {
  /// 创建开发者主页。
  const DeveloperPage({super.key, required this.developer});

  /// 开发者信息。
  final AppDeveloper developer;

  @override
  State<DeveloperPage> createState() => _DeveloperPageState();
}

class _DeveloperPageState extends State<DeveloperPage> {
  final TextEditingController _search = TextEditingController();

  List<AppSummary> _apps = const [];
  bool _loading = true;
  String? _error;
  String _query = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  /// 拉取全量应用并筛出当前开发者的作品。
  ///
  /// 新版本服务端支持 `developer` 参数直接筛选；旧服务端会忽略该参数，
  /// 因此本地仍按开发者 ID 过滤一次，保证两种服务端表现一致。
  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final id = widget.developer.id;
      final username = widget.developer.username;
      final all = await AppRepository.instance.listApps(
        sort: 'downloads',
        developer: id.isNotEmpty ? id : username,
      );
      final apps = all.where((app) {
        final developer = app.developer;
        if (developer == null) return false;
        // 优先按稳定的开发者 ID 匹配，缺 ID 时回退用户名
        return id.isNotEmpty
            ? developer.id == id
            : developer.username == username;
      }).toList()
        ..sort((a, b) => b.downloadCount.compareTo(a.downloadCount));
      if (!mounted) return;
      setState(() {
        _apps = apps;
        _loading = false;
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.message;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = '加载开发者应用失败：$error';
      });
    }
  }

  /// 当前搜索词过滤后的应用列表。
  List<AppSummary> get _filtered {
    final query = _query.trim().toLowerCase();
    if (query.isEmpty) return _apps;
    return _apps.where((app) {
      return app.name.toLowerCase().contains(query) ||
          app.summary.toLowerCase().contains(query) ||
          (app.packageName ?? '').toLowerCase().contains(query);
    }).toList(growable: false);
  }

  /// 清空搜索并恢复全部应用。
  void _clearSearch() {
    _search.clear();
    setState(() => _query = '');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final developer = widget.developer;
    final title = developer.displayName.isEmpty
        ? '@${developer.username}'
        : developer.displayName;

    return Scaffold(
      appBar: AppBar(
        centerTitle: true,
        title: Text(
          title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(
            fontSize: 17,
            fontWeight: FontWeight.w600,
            letterSpacing: -0.2,
          ),
        ),
        leadingWidth: 56,
        leading: Padding(
          padding: const EdgeInsets.only(left: 12),
          child: RoundGlassButton(
            icon: Icons.arrow_back_ios_new_rounded,
            tooltip: '返回',
            onTap: () => Navigator.of(context).maybePop(),
          ),
        ),
      ),
      body: SafeArea(
        top: false,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(pageInset, 8, pageInset, 12),
              child: Column(
                children: [
                  _DeveloperCard(
                    developer: developer,
                    count: _apps.length,
                  ),
                  const SizedBox(height: 10),
                  _SearchBar(
                    controller: _search,
                    hint: '搜索 $title 的应用',
                    onChanged: (value) => setState(() => _query = value),
                    onClear: _query.isEmpty ? null : _clearSearch,
                  ),
                ],
              ),
            ),
            Expanded(child: _buildList(scheme)),
          ],
        ),
      ),
    );
  }

  /// 加载、错误、空状态与结果列表。
  Widget _buildList(ColorScheme scheme) {
    if (_loading && _apps.isEmpty) {
      return const LoadingView(message: '正在加载开发者应用…');
    }
    if (_error != null && _apps.isEmpty) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }

    final apps = _filtered;
    if (apps.isEmpty) {
      return _query.trim().isEmpty
          ? const EmptyView(
              title: '该开发者还没有公开应用',
              subtitle: '稍后再来看看',
              icon: Icons.apps_rounded,
            )
          : EmptyView(
              title: '没有找到相关应用',
              subtitle: '换个关键词试试',
              icon: Icons.search_off_rounded,
            );
    }

    return ListView.builder(
      padding: EdgeInsets.fromLTRB(
        pageInset,
        0,
        pageInset,
        24 + MediaQuery.viewPaddingOf(context).bottom,
      ),
      itemCount: apps.length,
      itemBuilder: (context, index) => AppTile(app: apps[index]),
    );
  }
}

/// 开发者资料卡：首字圆形头像、名称、用户名与作品数。
class _DeveloperCard extends StatelessWidget {
  const _DeveloperCard({required this.developer, required this.count});

  /// 开发者信息。
  final AppDeveloper developer;

  /// 已公开的作品数。
  final int count;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final c = GlassColors.of(context);
    final name = developer.displayName.isEmpty
        ? developer.username
        : developer.displayName;
    final initial = name.isEmpty ? '?' : name.substring(0, 1).toUpperCase();

    return SizedBox(
      width: double.infinity,
      child: GlassPanel(
        padding: const EdgeInsets.all(14),
        child: Row(
          children: [
            Container(
              width: 46,
              height: 46,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: c.surfaceRaised,
                shape: BoxShape.circle,
                border: Border.all(color: c.border),
              ),
              child: Text(
                initial,
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                  color: scheme.onSurface,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      letterSpacing: -0.2,
                      color: scheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '@${developer.username}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 11.5, color: c.textFaint),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 10),
            Text(
              '$count 款应用',
              style: TextStyle(fontSize: 11.5, color: c.textDim),
            ),
          ],
        ),
      ),
    );
  }
}

/// 胶囊搜索框：与推荐页搜索入口同一套材质，可直接输入。
class _SearchBar extends StatelessWidget {
  const _SearchBar({
    required this.controller,
    required this.hint,
    required this.onChanged,
    this.onClear,
  });

  /// 输入控制器。
  final TextEditingController controller;

  /// 占位文案。
  final String hint;

  /// 输入变化回调。
  final ValueChanged<String> onChanged;

  /// 清空回调，为空时不显示清空按钮。
  final VoidCallback? onClear;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);

    return Container(
      height: 42,
      padding: const EdgeInsets.symmetric(horizontal: 14),
      decoration: BoxDecoration(
        // 只保留柔和底色，不要描边外框
        color: c.surfaceRaised,
        borderRadius: BorderRadius.circular(AppRadius.pill),
      ),
      child: Row(
        children: [
          Icon(Icons.search_rounded, size: 16, color: c.textFaint),
          const SizedBox(width: 9),
          Expanded(
            child: TextField(
              controller: controller,
              onChanged: onChanged,
              textInputAction: TextInputAction.search,
              textAlignVertical: TextAlignVertical.center,
              style: TextStyle(fontSize: 12.5, color: c.text),
              cursorColor: Theme.of(context).colorScheme.primary,
              strutStyle: const StrutStyle(
                fontSize: 12.5,
                height: 1.2,
                forceStrutHeight: true,
              ),
              decoration: InputDecoration(
                isCollapsed: true,
                contentPadding: EdgeInsets.zero,
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
                disabledBorder: InputBorder.none,
                hintText: hint,
                hintStyle: TextStyle(fontSize: 12.5, color: c.textDim),
              ),
            ),
          ),
          if (onClear != null)
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: onClear,
              child: Padding(
                padding: const EdgeInsets.only(left: 6),
                child: Icon(
                  Icons.close_rounded,
                  size: 16,
                  color: c.textFaint,
                ),
              ),
            ),
        ],
      ),
    );
  }
}
