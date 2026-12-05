import 'package:device_marketing_names/device_marketing_names.dart';

/// 设备展示名称解析：把型号代号映射成厂商市场名称。
///
/// 原生侧优先读取 ROM 里的市场名属性，但不少机型（如小米 14 的
/// `23127PN0CC`）没有暴露该属性，只能拿到内部型号。这里接入内置设备库，
/// 按型号反查市场名称，无需联网。
class DeviceNameService {
  DeviceNameService._();

  /// 全局单例。
  static final DeviceNameService instance = DeviceNameService._();

  /// 内置型号 → 市场名称映射。
  final DeviceMarketingNames _library = DeviceMarketingNames();

  /// 型号到展示名称的缓存，避免同一会话内重复查库。
  final Map<String, String> _cache = <String, String>{};

  /// 解析用于界面展示的设备名称。
  ///
  /// [marketName] 为原生读取的厂商市场名，命中时直接使用；
  /// 否则用 [model] 查设备库（如 23127PN0CC → Xiaomi 14）；
  /// 库内缺失时退化为「厂商 + 型号」，避免只显示一串代号。
  ///
  /// 返回展示名称，全部输入为空时返回空字符串。
  Future<String> resolve({
    String marketName = '',
    String model = '',
    String manufacturer = '',
  }) async {
    final marketing = marketName.trim();
    if (marketing.isNotEmpty) return marketing;

    final code = model.trim();
    final vendor = manufacturer.trim();
    if (code.isEmpty) return vendor;

    final cached = _cache[code];
    if (cached != null) return cached;

    var resolved = code;
    try {
      final name = _library
          .getSingleNameFromModel(DeviceType.android, code)
          .trim();
      if (name.isNotEmpty && name.toLowerCase() != code.toLowerCase()) {
        resolved = name;
      } else if (vendor.isNotEmpty &&
          !code.toLowerCase().startsWith(vendor.toLowerCase())) {
        resolved = '$vendor $code';
      }
    } catch (_) {
      // 设备库异常时退回厂商 + 型号，不影响页面展示
      if (vendor.isNotEmpty) resolved = '$vendor $code';
    }

    _cache[code] = resolved;
    return resolved;
  }
}
