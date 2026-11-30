import 'package:flutter/material.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../../core/api_exception.dart';
import '../../core/app_config.dart';
import '../../data/app_repository.dart';
import '../../services/install_service.dart';
import '../../services/update_scanner.dart';
import '../widgets/brand_mark.dart';

/// 我的页：展示商店信息、更新入口、服务端地址设置与安装权限状态。
class MinePage extends StatefulWidget {
  /// 创建我的页。
  const MinePage({super.key, required this.onOpenUpdates});

  /// 切换到「更新」标签的回调。
  final VoidCallback onOpenUpdates;

  @override
  State<MinePage> createState() => _MinePageState();
}

class _MinePageState extends State<MinePage> {
  final TextEditingController _controller = TextEditingController(
    text: AppConfig.instance.baseUrl,
  );

  bool _saving = false;
  bool _testing = false;
  String? _message;
  bool _messageIsError = false;
  bool? _canInstall;
  PackageInfo? _packageInfo;

  @override
  void initState() {
    super.initState();
    _loadMeta();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  /// 读取应用版本信息与「安装未知应用」权限状态。
  Future<void> _loadMeta() async {
    try {
      final info = await PackageInfo.fromPlatform();
      final allowed = await InstallService.instance.canInstallPackages();
      if (!mounted) return;
      setState(() {
        _packageInfo = info;
        _canInstall = allowed;
      });
    } catch (_) {
      // 读取失败时保持占位状态，不影响其他功能
    }
  }

  /// 更新提示信息。
  void _setMessage(String message, {bool isError = false}) {
    setState(() {
      _message = message;
      _messageIsError = isError;
    });
  }

  /// 保存基地址；保存成功后通知其他页面重新加载数据。
  Future<void> _save() async {
    final input = _controller.text.trim();
    if (input.isEmpty) {
      _setMessage('请输入服务端地址', isError: true);
      return;
    }

    setState(() => _saving = true);
    final saved = await AppConfig.instance.save(input);
    if (!mounted) return;
    setState(() => _saving = false);

    if (!saved) {
      _setMessage('地址格式不正确，示例：http://192.168.1.10:3000', isError: true);
      return;
    }
    _controller.text = AppConfig.instance.baseUrl;
    _setMessage('已保存：${AppConfig.instance.baseUrl}');
  }

  /// 使用当前基地址请求应用列表，验证服务端可达性。
  Future<void> _testConnection() async {
    setState(() => _testing = true);
    final stopwatch = Stopwatch()..start();
    try {
      final apps = await AppRepository.instance.listApps();
      stopwatch.stop();
      if (!mounted) return;
      _setMessage(
        '连接成功，获取到 ${apps.length} 个应用（${stopwatch.elapsedMilliseconds} ms）',
      );
    } on ApiException catch (error) {
      if (!mounted) return;
      _setMessage('连接失败：${error.message}', isError: true);
    } catch (error) {
      if (!mounted) return;
      _setMessage('连接失败：$error', isError: true);
    } finally {
      if (mounted) setState(() => _testing = false);
    }
  }

  /// 跳转系统「安装未知应用」授权页，返回后刷新权限状态。
  Future<void> _openInstallSettings() async {
    await InstallService.instance.openInstallSettings();
    await Future<void>.delayed(const Duration(milliseconds: 600));
    final allowed = await InstallService.instance.canInstallPackages();
    if (!mounted) return;
    setState(() => _canInstall = allowed);
  }

  /// 使用系统浏览器打开商店网页版。
  Future<void> _openWebStore() async {
    final opened = await InstallService.instance.openUrl(
      AppConfig.instance.baseUrl,
    );
    if (!mounted) return;
    if (!opened) _setMessage('无法打开浏览器', isError: true);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final info = _packageInfo;

    return Scaffold(
      appBar: AppBar(
        title: const Text('我的'),
        actions: [
          IconButton(
            onPressed: _loadMeta,
            icon: const Icon(Icons.refresh_rounded),
            tooltip: '刷新状态',
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
        children: [
          _buildProfile(info),
          const SizedBox(height: 12),
          _UpdateEntry(onTap: widget.onOpenUpdates),
          const SizedBox(height: 12),
          _SectionCard(
            title: '服务端地址',
            subtitle: '填写自建商店的访问地址，支持局域网 IP 或域名',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextField(
                  controller: _controller,
                  keyboardType: TextInputType.url,
                  textInputAction: TextInputAction.done,
                  autocorrect: false,
                  decoration: const InputDecoration(
                    hintText: 'http://192.168.1.10:3000',
                    prefixIcon: Icon(Icons.dns_rounded),
                  ),
                  onSubmitted: (_) => _save(),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _saving ? null : _save,
                        icon: _saving
                            ? SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: scheme.onPrimary,
                                ),
                              )
                            : const Icon(Icons.save_rounded),
                        label: Text(_saving ? '保存中…' : '保存'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: _testing ? null : _testConnection,
                        icon: _testing
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Icon(Icons.wifi_tethering_rounded),
                        label: Text(_testing ? '测试中…' : '测试连接'),
                      ),
                    ),
                  ],
                ),
                if (_message != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: _messageIsError
                          ? scheme.errorContainer
                          : scheme.secondaryContainer,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      _message!,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: _messageIsError
                            ? scheme.onErrorContainer
                            : scheme.onSecondaryContainer,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 12),
          _SectionCard(
            title: '安装权限',
            subtitle: '安装下载的安装包需要「安装未知应用」权限',
            child: Row(
              children: [
                Icon(
                  _canInstall == true
                      ? Icons.verified_rounded
                      : Icons.info_outline_rounded,
                  color: _canInstall == true ? scheme.primary : scheme.outline,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    _canInstall == null
                        ? '正在检测…'
                        : (_canInstall! ? '已授权，可直接安装' : '未授权，安装时需允许'),
                    style: theme.textTheme.bodyMedium,
                  ),
                ),
                TextButton(
                  onPressed: _openInstallSettings,
                  child: const Text('去设置'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          _SectionCard(
            title: '关于',
            subtitle: '应用仓库客户端',
            child: Column(
              children: [
                _InfoRow(
                  label: '版本',
                  value: info == null
                      ? '—'
                      : 'v${info.version}（${info.buildNumber}）',
                ),
                _InfoRow(label: '包名', value: info?.packageName ?? '—'),
                _InfoRow(label: '当前地址', value: AppConfig.instance.baseUrl),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: _openWebStore,
                    icon: const Icon(Icons.public_rounded),
                    label: const Text('在浏览器中打开商店'),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          Text(
            '下载的安装包来自你自建的商店服务端，安装前会校验 SHA-256，下载中断支持断点续传。',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodySmall?.copyWith(color: scheme.outline),
          ),
        ],
      ),
    );
  }

  /// 顶部品牌卡片：LOGO、名称、版本与一句话说明。
  Widget _buildProfile(PackageInfo? info) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: scheme.outlineVariant.withValues(alpha: 0.4),
        ),
      ),
      child: Row(
        children: [
          const BrandMark(size: 52),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '应用仓库',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  '自建应用分发中心',
                  style: theme.textTheme.bodySmall?.copyWith(
                    fontSize: 11.5,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  info == null
                      ? '版本读取中…'
                      : 'v${info.version}（${info.buildNumber}）',
                  style: theme.textTheme.labelSmall?.copyWith(
                    fontSize: 10.5,
                    color: scheme.outline,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// 更新入口：展示可更新数量并跳转到更新标签。
class _UpdateEntry extends StatelessWidget {
  const _UpdateEntry({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Material(
      color: scheme.surface,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 14, 12, 14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
              color: scheme.outlineVariant.withValues(alpha: 0.4),
            ),
          ),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: scheme.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(13),
                ),
                child: Icon(
                  Icons.system_update_alt_rounded,
                  size: 21,
                  color: scheme.primary,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: ValueListenableBuilder<int>(
                  valueListenable: UpdateScanner.updateCount,
                  builder: (context, count, _) {
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text(
                              '应用更新',
                              style: theme.textTheme.titleSmall?.copyWith(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            if (count > 0) ...[
                              const SizedBox(width: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 6,
                                  vertical: 1,
                                ),
                                decoration: BoxDecoration(
                                  color: scheme.error,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  count > 99 ? '99+' : '$count',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w600,
                                    color: scheme.onError,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                        const SizedBox(height: 2),
                        Text(
                          count > 0 ? '发现 $count 个可更新项' : '已安装应用均为最新版本',
                          style: theme.textTheme.labelSmall?.copyWith(
                            fontSize: 11,
                            color: scheme.outline,
                          ),
                        ),
                      ],
                    );
                  },
                ),
              ),
              Icon(
                Icons.chevron_right_rounded,
                size: 20,
                color: scheme.outline,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 带标题的分组卡片。
class _SectionCard extends StatelessWidget {
  const _SectionCard({required this.title, required this.child, this.subtitle});

  final String title;
  final String? subtitle;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: theme.colorScheme.outlineVariant.withValues(alpha: 0.4),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
          if (subtitle != null) ...[
            const SizedBox(height: 2),
            Text(
              subtitle!,
              style: theme.textTheme.bodySmall?.copyWith(
                fontSize: 11.5,
                color: theme.colorScheme.outline,
              ),
            ),
          ],
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }
}

/// 左标签右取值的单行信息。
class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 76,
            child: Text(
              label,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.outline,
              ),
            ),
          ),
          Expanded(child: Text(value, style: theme.textTheme.bodySmall)),
        ],
      ),
    );
  }
}
