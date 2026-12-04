import 'package:flutter/material.dart';

import 'glass.dart';

/// 设计令牌：颜色取自 compose-glass-kit 的 KitTokens。
///
/// 与 `glass.dart` 中的 [GlassColors] 同源，这里保留一层静态常量，
/// 供未持有 BuildContext 的旧组件继续引用。
class AppColors {
  /// 主色，唯一强调色：只用于主操作与可点击文字。
  static const Color primary = Color(0xFF3D5BFF);

  /// 深色底上的主色文字。
  static const Color primaryOnDark = Color(0xFF6C8CFF);

  /// 默认页面底色。
  static const Color canvas = Color(0xFFF6F8FC);

  /// 浅色纸面（弹窗、输入框等需要实色的位置）。
  static const Color parchment = Color(0xFFFFFFFF);

  /// 标题与正文墨色。
  static const Color ink = Color(0xFF0F1621);

  /// 次级文字与禁用态，浅底对比度 8:1 级。
  static const Color inkMuted = Color(0xFF475467);

  /// 深色底次级文案。
  static const Color bodyOnDark = Color(0xFFA7B2C6);

  /// 1px 发丝线，对应深蓝 9% 的视觉权重。
  static const Color hairline = Color(0xFFE7EAF2);

  /// 珍珠按钮填充。
  static const Color surfacePearl = Color(0xFFF1F4FA);

  /// 浅色分隔线。
  static const Color dividerSoft = Color(0xFFEFF2F7);

  /// 深色 tile 底色。
  static const Color tileDark = Color(0xFF10141C);

  /// 次级深色 tile。
  static const Color tileDark2 = Color(0xFF171C26);

  /// 导航选中态药丸（浅色模式：墨色）。
  static const Color navPill = Color(0xFF10141C);

  /// 导航选中态药丸（深色模式：近白）。
  static const Color navPillOnDark = Color(0xFFE9EEF7);

  /// 玻璃胶囊填充，完整档：浅色 45%。
  static const Color glassFill = Color(0x73FFFFFF);

  /// 玻璃胶囊填充，完整档：深色 46%。
  static const Color glassFillOnDark = Color(0x7510141C);

  /// 玻璃胶囊填充，轻玻璃档：浅色 56%。
  static const Color glassFillSoft = Color(0x8FFFFFFF);

  /// 玻璃胶囊填充，轻玻璃档：深色 58%。
  static const Color glassFillSoftOnDark = Color(0x94171C26);

  /// 玻璃 1px 高光边，浅色。
  static const Color glassStroke = Color(0x99FFFFFF);

  /// 玻璃 1px 高光边，深色。
  static const Color glassStrokeOnDark = Color(0x1AFFFFFF);

  /// 深色模式下实心动作底的蓝。
  ///
  /// 与浅色保持一致用 #3D5BFF：白字对比度 5.7:1，达到 WCAG AA；
  /// 更亮的 #6C8CFF 配白字只有 2.8:1，白字会发虚。
  static const Color actionFillOnDark = Color(0xFF3D5BFF);

  /// 实心动作上的文字色：浅色深色都用白字。
  static const Color onActionFill = Color(0xFFFFFFFF);

  /// 实心动作底色：明暗两套都用 #3D5BFF，配白字。
  ///
  /// [brightness] 为当前明暗模式。
  static Color actionFill(Brightness brightness) =>
      brightness == Brightness.dark ? actionFillOnDark : primary;

  /// 深色卡片与弹窗表面：比画布 #07090F 亮一级。
  static const Color surfaceOnDark = Color(0xFF10141C);

  /// 深色下抬起的表面（分段选中、弹层顶部）。
  static const Color surfaceRaisedOnDark = Color(0xFF171C26);

  /// 深色发丝线：白色 10%。
  static const Color hairlineOnDark = Color(0x1AFFFFFF);

  /// 浅蓝胶囊底的不透明度：浅色 8%，深色 14%（8% 在黑底上等于没有）。
  ///
  /// [brightness] 为当前明暗模式。
  static double tintAlpha(Brightness brightness) =>
      brightness == Brightness.dark ? 0.14 : 0.08;
}

/// 圆角令牌：工具 10 → 珍珠 12 → 卡片 20 → 胶囊。
class AppRadius {
  /// 商品/内容卡圆角，与设计稿 20px 对齐。
  static const double card = GlassRadius.lg;

  /// 工具按钮圆角。
  static const double utility = GlassRadius.sm;

  /// 珍珠胶囊圆角。
  static const double pearl = 12;

  /// 全圆角胶囊。
  static const double pill = 999;
}

/// 间距令牌：基准 8px，常用 17 / 21。
class AppSpacing {
  /// 4px。
  static const double xxs = 4;

  /// 8px。
  static const double xs = 8;

  /// 12px。
  static const double sm = 12;

  /// 17px。
  static const double md = 17;

  /// 24px。
  static const double lg = 24;

  /// 32px。
  static const double xl = 32;
}

/// 动效时长：整个应用只保留一次编排，就是导航选中态塑形。
class AppMotion {
  /// 药丸位移与塑形。
  static const Duration navSwitch = Duration(milliseconds: 320);

  /// 选中项文字淡入。
  static const Duration navLabel = Duration(milliseconds: 200);

  /// 页面内容入场。
  static const Duration pageEnter = Duration(milliseconds: 240);
}

/// 可商用字体回退栈：系统自带的 Noto Sans CJK / 思源黑体均为 SIL OFL 1.1，
/// iOS 的 PingFang SC 随系统授权。不内置字体文件，避免 APK 体积与分发授权风险。
const List<String> appFontFallback = [
  'Noto Sans CJK SC',
  'Source Han Sans SC',
  'Noto Sans SC',
  'PingFang SC',
  'Microsoft YaHei',
];

/// 一级页内容左右内边距，与底部胶囊的 18 内缩对齐。
const double pageInset = 18;

/// 一级页底部留白：胶囊 60 + 距底 12 + 缓冲 38 + 底部安全区。
///
/// [context] 用于读取系统手势区高度；悬浮胶囊覆盖在内容之上，
/// 页面必须自行留出这段空间，否则最后一行会被遮挡。
double bottomNavInset(BuildContext context) =>
    110 + MediaQuery.viewPaddingOf(context).bottom;
