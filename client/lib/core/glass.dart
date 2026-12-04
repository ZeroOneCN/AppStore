import 'package:flutter/material.dart';

/// 玻璃设计系统颜色令牌，逐项移植自 compose-glass-kit 的 KitTokens。
///
/// 表面色一律是「叠加量」而非实色：叠在渐变与光斑之上时边缘才像浮起
/// 的玻璃，而不是贴在背景上的实心方块。
@immutable
class GlassColors {
  const GlassColors({
    required this.background,
    required this.surface,
    required this.surfaceRaised,
    required this.border,
    required this.borderStrong,
    required this.text,
    required this.textDim,
    required this.textFaint,
    required this.accent,
    required this.accentSoft,
    required this.accentInk,
    required this.glow,
    required this.solid,
    required this.solidRaised,
  });

  /// 深色令牌：近黑蓝底，表面用白色低透明度叠加。
  static const GlassColors dark = GlassColors(
    background: Color(0xFF070B14),
    // 与设计稿 --glass 对齐：深蓝 52%
    surface: Color(0x85182232),
    // --glass-strong：62%
    surfaceRaised: Color(0x9E243042),
    border: Color(0x14FFFFFF),
    borderStrong: Color(0x2EFFFFFF),
    text: Color(0xFFE9EEF7),
    textDim: Color(0xFFA7B2C6),
    textFaint: Color(0xFF6B7688),
    accent: Color(0xFF6C8CFF),
    accentSoft: Color(0xFF8FB0FF),
    accentInk: Color(0xFF04060C),
    glow: Color(0x406C8CFF),
    // 无模糊托底时弹窗必须读得清，用接近画布但更亮的实色
    solid: Color(0xFF10141C),
    solidRaised: Color(0xFF171C26),
  );

  /// 浅色令牌：米白底，表面用白色玻璃叠加。
  static const GlassColors light = GlassColors(
    background: Color(0xFFF5F8FF),
    // 与设计稿 --glass 对齐：白色 52%
    surface: Color(0x85FFFFFF),
    // --glass-strong：74%
    surfaceRaised: Color(0xBDFFFFFF),
    border: Color(0x14102038),
    borderStrong: Color(0x24102038),
    text: Color(0xFF0B1220),
    textDim: Color(0xFF4D5B6E),
    textFaint: Color(0xFF8593A6),
    accent: Color(0xFF3D5BFF),
    accentSoft: Color(0xFF6C8CFF),
    accentInk: Color(0xFFFFFFFF),
    glow: Color(0x243D5BFF),
    solid: Color(0xFFFFFFFF),
    solidRaised: Color(0xFFF1F4FA),
  );

  /// 按当前明暗模式取出对应令牌。
  ///
  /// [context] 为任意可读取 Theme 的上下文。
  static GlassColors of(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? dark : light;

  /// 页面底色。
  final Color background;

  /// 卡片、chip、输入框底：半透明叠加量。
  final Color surface;

  /// 比卡片再高一层的表面（下载卡、预览框）。
  final Color surfaceRaised;

  /// 常规 1dp 描边。
  final Color border;

  /// 强调表面的描边。
  final Color borderStrong;

  /// 正文色，深色不用纯白以避免振铃感。
  final Color text;

  /// 次要文字，保证 8:1 级对比度。
  final Color textDim;

  /// 元信息小字，仅用于 12sp 及以下。
  final Color textFaint;

  /// 主色。
  final Color accent;

  /// 主色上的文字与选中态文字。
  final Color accentSoft;

  /// 主色按钮上的文字。
  final Color accentInk;

  /// Hero 光斑色。
  final Color glow;

  /// 弹窗实色底。
  final Color solid;

  /// 抬起的实色表面（分段选中、弹层顶部）。
  final Color solidRaised;
}

/// 圆角令牌：小容器 10、图标块 14、卡片 20、胶囊 999。
class GlassRadius {
  /// 小图标容器与内嵌块。
  static const double sm = 10;

  /// 卡片。
  static const double md = 14;

  /// 下载卡与预览框。
  static const double lg = 20;

  /// 胶囊：999 在任何高度下都是完整胶囊，不会像百分比圆角那样算成椭圆。
  static const double pill = 999;
}

/// 动效时长令牌，两处不对称是故意的，不要顺手统一。
class GlassDuration {
  /// 入场揭示。
  static const Duration reveal = Duration(milliseconds: 600);

  /// stagger 间隔，最多 6 项。
  static const Duration stagger = Duration(milliseconds: 60);

  /// 按压反馈。
  static const Duration feedback = Duration(milliseconds: 180);

  /// 表面属性变化。
  static const Duration surface = Duration(milliseconds: 220);

  /// 顶栏主题渐变：面积越大看起来越快，所以比表面长。
  static const Duration header = Duration(milliseconds: 320);

  /// 高度折叠·展开：用户正在等东西出现，慢一点显得从容。
  static const Duration collapse = Duration(milliseconds: 200);

  /// 高度折叠·收起：用户已经决定不要了，慢就是拖沓。
  static const Duration collapseOut = Duration(milliseconds: 150);
}

/// 全站唯一缓动曲线，与 CSS cubic-bezier(.22,.61,.36,1) 逐位相同。
const Curve glassEase = Cubic(0.22, 0.61, 0.36, 1);

/// 玻璃模式下的透明度令牌。
class GlassAlpha {
  /// 有采样模糊托底时的卡片透明度。
  static const double card = 0.12;

  /// 弹窗：比卡片实 2.5 倍，透太多就读不清内容。
  static const double dialog = 0.30;

  /// 开关关闭态轨道。
  static const double neutralTrack = 0.16;

  /// 主色按钮底：低于 0.55 主色被背景污染到发灰。
  static const double accentFill = 0.65;

  /// 非采样模式的胶囊底，上面压着图标，要比卡片实。
  static const double capsule = 0.40;

  /// 边缘 1dp 高光，超过 0.08 开始像塑料边框。
  static const double edgeHighlight = 0.055;
}
