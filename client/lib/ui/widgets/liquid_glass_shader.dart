import 'dart:ui' as ui;

import 'package:flutter/widgets.dart';

/// 液态玻璃折射：用 `FragmentProgram` 对背景做 SDF 边缘折射与轻微色散。
///
/// `ImageFilter.shader` 会把上游（模糊后的背景）作为纹理交给 shader，
/// 这里按圆角距离场在边缘向内压缩采样，玻璃边缘因此出现真实弯折；
/// 设备或渲染后端不支持时静默回退为纯模糊玻璃，不影响启动。
class LiquidGlassShader {
  LiquidGlassShader._();

  static ui.FragmentProgram? _program;
  static ui.FragmentShader? _shader;
  static bool _started = false;
  static bool _available = false;

  /// shader 就绪状态：玻璃层监听它，决定何时从实色过渡到模糊折射。
  static final ValueNotifier<bool> ready = ValueNotifier<bool>(false);

  static ui.ImageFilter? _cached;
  static double _cachedWidth = 0;
  static double _cachedHeight = 0;
  static double _cachedRadius = 0;

  /// shader 是否已成功加载。
  static bool get isReady => _available;

  /// 预加载 shader，失败时保留纯模糊降级方案。
  static Future<void> preload() async {
    if (_started) return;
    _started = true;
    try {
      _program = await ui.FragmentProgram.fromAsset(
        'shaders/liquid_glass.frag',
      );
      _shader = _program!.fragmentShader();
      _available = true;
      ready.value = true;
    } catch (error) {
      debugPrint('[LiquidGlass] shader 加载失败，回退纯模糊：$error');
    }
  }

  /// 生成折射滤镜；尺寸非法或 shader 不可用时返回 null。
  static ui.ImageFilter? filter({
    required Size size,
    required double radius,
    required double devicePixelRatio,
    double refract = 20,
    double band = 30,
    double blur = 14,
    double saturation = 1.6,
  }) {
    final shader = _shader;
    if (!_available || shader == null) return null;

    final width = size.width * devicePixelRatio;
    final height = size.height * devicePixelRatio;
    if (width < 2 || height < 2) return null;

    // 尺寸不变时复用滤镜，避免每帧新建 filter 导致 backdrop 图层重建
    final radiusPixel = radius * devicePixelRatio;
    if (_cached != null &&
        _cachedWidth == width &&
        _cachedHeight == height &&
        _cachedRadius == radiusPixel) {
      return _cached;
    }

    try {
      shader
        ..setFloat(0, width)
        ..setFloat(1, height)
        ..setFloat(2, radiusPixel)
        ..setFloat(3, refract * devicePixelRatio)
        ..setFloat(4, band * devicePixelRatio)
        ..setFloat(5, blur * devicePixelRatio)
        ..setFloat(6, saturation);
      final filter = ui.ImageFilter.shader(shader);
      _cached = filter;
      _cachedWidth = width;
      _cachedHeight = height;
      _cachedRadius = radiusPixel;
      return filter;
    } catch (error) {
      debugPrint('[LiquidGlass] 折射滤镜创建失败，永久回退：$error');
      _available = false;
      ready.value = false;
      return null;
    }
  }
}
