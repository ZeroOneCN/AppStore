import 'dart:async';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/api_exception.dart';
import '../../core/app_sort.dart';
import '../../data/app_repository.dart';
import '../../data/models.dart';
import '../../services/installed_apps_service.dart';
import '../widgets/app_tile.dart';
import '../widgets/state_views.dart';

/// 搜索页：输入关键词检索应用，支持搜索历史与结果直达安装。
class SearchPage extends StatefulWidget {
  /// 创建搜索页。
  const SearchPage({super.key});

  @override
  State<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends State<SearchPage> {
  /// 搜索历史在本地存储中的键名。
  static const String _historyKey = 'appstore_search_history';

  final TextEditingController _controller = TextEditingController();
  final FocusNode _focusNode = FocusNode();
  Timer? _debounce;

  List<AppSummary> _results = const [];
  List<String> _history = const [];
  bool _loading = false;
  bool _searched = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadHistory();
    // 进入页面自动聚焦，减少一次点击
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _focusNode.requestFocus();
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  /// 读取本地搜索历史。
  Future<void> _loadHistory() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getStringList(_historyKey) ?? const <String>[];
      if (!mounted) return;
      setState(() => _history = saved);
    } catch (_) {
      // 本地存储不可用时不影响搜索
    }
  }

  /// 记录关键词到搜索历史，去重并只保留最近 10 条。
  Future<void> _remember(String keyword) async {
    final text = keyword.trim();
    if (text.isEmpty) return;
    final next = <String>[
      text,
      ..._history.where((item) => item != text),
    ].take(10).toList();
    setState(() => _history = next);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(_historyKey, next);
    } catch (_) {
      // 写入失败时仅在内存中生效
    }
  }

  /// 清空搜索历史。
  Future<void> _clearHistory() async {
    setState(() => _history = const []);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_historyKey);
    } catch (_) {
      // 忽略清理失败
    }
  }

  /// 输入变化后 350 毫秒发起检索。
  void _onChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () {
      _search(value);
    });
  }

  /// 按关键词检索应用；关键词为空时回到历史与提示视图。
  Future<void> _search(String raw) async {
    final keyword = raw.trim();
    if (keyword.isEmpty) {
      setState(() {
        _searched = false;
        _results = const [];
        _loading = false;
        _error = null;
      });
      return;
    }

    setState(() {
      _loading = true;
      _searched = true;
      _error = null;
    });

    try {
      final apps = await AppRepository.instance.listApps(q: keyword);
      if (!mounted) return;
      setState(() {
        // 保持服务端相关度顺序，仅把置顶应用提到最前
        _results = pinnedFirst(apps);
        _loading = false;
      });
      InstalledAppsService.instance.refreshFrom(
        apps.map((app) => app.packageName),
      );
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
        _error = '搜索失败：$error';
      });
    }
  }

  /// 提交搜索：取消防抖、记录历史并立即检索。
  void _submit(String value) {
    _debounce?.cancel();
    _remember(value);
    _search(value);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 12,
        title: SizedBox(
          height: 40,
          child: TextField(
            controller: _controller,
            focusNode: _focusNode,
            textInputAction: TextInputAction.search,
            onChanged: _onChanged,
            onSubmitted: _submit,
            style: const TextStyle(fontSize: 14),
            decoration: const InputDecoration(
              hintText: '搜索应用、网页作品',
              prefixIcon: Icon(Icons.search_rounded, size: 19),
              prefixIconConstraints: BoxConstraints(minWidth: 36),
              contentPadding: EdgeInsets.symmetric(vertical: 10),
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('取消'),
          ),
        ],
      ),
      body: _buildBody(),
    );
  }

  /// 按输入状态构建主体：历史、加载、错误与结果列表。
  Widget _buildBody() {
    if (!_searched) return _buildHistory();

    if (_loading && _results.isEmpty) {
      return const LoadingView(message: '正在搜索…');
    }
    if (_error != null && _results.isEmpty) {
      return ErrorRetryView(
        message: _error!,
        onRetry: () => _search(_controller.text),
      );
    }
    if (_results.isEmpty) {
      return const EmptyView(
        title: '没有找到相关应用',
        subtitle: '试试更换关键词，例如应用名称的一部分',
        icon: Icons.search_off_rounded,
      );
    }

    return Column(
      children: [
        if (_loading) const LinearProgressIndicator(minHeight: 2),
        Expanded(
          child: ListView.separated(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
            itemCount: _results.length,
            separatorBuilder: (context, index) => const SizedBox(height: 8),
            itemBuilder: (context, index) =>
                AppTile(app: _results[index]),
          ),
        ),
      ],
    );
  }

  /// 搜索历史与使用提示，无历史时展示引导文案。
  Widget _buildHistory() {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
      children: [
        Row(
          children: [
            Text(
              '搜索历史',
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            const Spacer(),
            if (_history.isNotEmpty)
              TextButton(
                onPressed: _clearHistory,
                style: TextButton.styleFrom(
                  minimumSize: const Size(0, 28),
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  textStyle: const TextStyle(fontSize: 12),
                ),
                child: const Text('清空'),
              ),
          ],
        ),
        const SizedBox(height: 6),
        if (_history.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              '输入应用名称、简介关键词即可检索，点击结果可直接安装。',
              style: theme.textTheme.bodySmall?.copyWith(color: scheme.outline),
            ),
          )
        else
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final keyword in _history)
                ActionChip(
                  label: Text(keyword),
                  onPressed: () {
                    _controller.text = keyword;
                    _submit(keyword);
                  },
                  visualDensity: VisualDensity.compact,
                  labelStyle: TextStyle(
                    fontSize: 12,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
            ],
          ),
        const SizedBox(height: 26),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: scheme.primary.withValues(alpha: 0.06),
            borderRadius: BorderRadius.circular(14),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.lightbulb_outline_rounded,
                size: 18,
                color: scheme.primary,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  '搜索覆盖全部公开应用与网页作品；私有应用仅归属开发者可见。',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurfaceVariant,
                    height: 1.5,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
