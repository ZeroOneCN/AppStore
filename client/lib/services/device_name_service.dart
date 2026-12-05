import 'package:device_marketing_names/device_marketing_names.dart';

/// 设备展示名称解析：把型号代号映射成带品牌的厂商市场名称。
///
/// 原生侧优先读取 ROM 里的市场名属性，但不少机型（如小米 14 的
/// `23127PN0CC`）没有暴露该属性，只能拿到内部型号；部分设备库记录
/// 也只给出系列型号（如 `X100S`）而缺少品牌。这里统一补品牌，无需联网。
class DeviceNameService {
  DeviceNameService._();

  /// 全局单例。
  static final DeviceNameService instance = DeviceNameService._();

  /// 内置型号 → 市场名称映射。
  final DeviceMarketingNames _library = DeviceMarketingNames();

  /// 型号到展示名称的缓存，避免同一会话内重复查库。
  final Map<String, String> _cache = <String, String>{};

  /// 已知厂商与子品牌词。
  ///
  /// 名称里命中任一词就认为已带品牌，避免出现 `Xiaomi Redmi K70`
  /// 或 `vivo iQOO 12` 这类重复前缀。
  static const List<String> _brandWords = <String>[
    'xiaomi',
    'redmi',
    'poco',
    'vivo',
    'iqoo',
    'oppo',
    'oneplus',
    'realme',
    'huawei',
    'honor',
    'samsung',
    'google',
    'sony',
    'motorola',
    'moto',
    'nokia',
    'nothing',
    'meizu',
    'zte',
    'nubia',
    'lenovo',
    'asus',
    'rog',
    'black shark',
    'tecno',
    'infinix',
    'itel',
    'tcl',
    'sharp',
    'fujitsu',
  ];

  /// 解析用于界面展示的设备名称。
  ///
  /// [marketName] 为原生读取的厂商市场名，命中时直接使用；
  /// 否则用 [model] 查设备库（如 23127PN0CC → Xiaomi 14）；
  /// 名称缺少品牌时补上 [manufacturer]（如 X100S → vivo X100S）；
  /// 库内缺失时退化为「品牌 + 型号」，避免只显示一串代号。
  ///
  /// 返回展示名称，全部输入为空时返回空字符串。
  Future<String> resolve({
    String marketName = '',
    String model = '',
    String manufacturer = '',
  }) async {
    final vendor = _normalizeVendor(manufacturer);
    final marketing = marketName.trim();
    if (marketing.isNotEmpty) return _withBrand(marketing, vendor);

    final code = model.trim();
    if (code.isEmpty) return vendor;

    final cached = _cache[code];
    if (cached != null) return cached;

    var resolved = code;
    try {
      final name = _library
          .getSingleNameFromModel(DeviceType.android, code)
          .trim();
      if (name.isNotEmpty && name.toLowerCase() != code.toLowerCase()) {
        resolved = _withBrand(name, vendor);
      } else {
        resolved = _withBrand(code, vendor);
      }
    } catch (_) {
      // 设备库异常时退回品牌 + 型号，不影响页面展示
      resolved = _withBrand(code, vendor);
    }

    _cache[code] = resolved;
    return resolved;
  }

  /// 名称缺少品牌时拼接厂商名。
  ///
  /// [name] 为市场名或型号，[vendor] 为规范化后的厂商名。
  /// 已带品牌、厂商为空或名称本身已含厂商时原样返回。
  static String _withBrand(String name, String vendor) {
    final value = name.trim();
    if (value.isEmpty || vendor.isEmpty) return value;

    final lower = value.toLowerCase();
    if (lower.contains(vendor.toLowerCase())) return value;
    if (_brandWords.any(lower.contains)) return value;

    return '$vendor $value';
  }

  /// 规范化厂商名，去掉 `Inc.`、`Ltd.` 等公司后缀。
  static String _normalizeVendor(String manufacturer) {
    var vendor = manufacturer.trim();
    if (vendor.isEmpty) return '';
    vendor = vendor.replaceAll(
      RegExp(
        r'\s+(inc\.?|ltd\.?|co\.,?\s*ltd\.?|corporation|corp\.?)$',
        caseSensitive: false,
      ),
      '',
    );
    return vendor.trim();
  }
}
