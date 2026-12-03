import 'package:flutter/material.dart';

/// Apple 设计令牌：颜色取自 getdesign.md/apple 规范。
class AppColors {
  /// 动作蓝，唯一强调色：只用于主操作与可点击文字，不做背景。
  static const Color primary = Color(0xFF0066CC);

  /// 深色底上的动作蓝。
  static const Color primaryOnDark = Color(0xFF2997FF);

  /// 默认页面底色。
  static const Color canvas = Color(0xFFFFFFFF);

  /// 标志性米白画布。
  static const Color parchment = Color(0xFFF5F5F7);

  /// 标题与正文墨色。
  static const Color ink = Color(0xFF1D1D1F);

  /// 次级文字与禁用态，白底对比度 5.0:1（原 0xFF7A7A7A 为 4.29:1）。
  static const Color inkMuted = Color(0xFF6E6E73);

  /// 深色底次级文案。
  static const Color bodyOnDark = Color(0xFFCCCCCC);

  /// 1px 发丝线。
  static const Color hairline = Color(0xFFE0E0E0);

  /// 珍珠按钮填充。
  static const Color surfacePearl = Color(0xFFFAFAFC);

  /// 浅色分隔线。
  static const Color dividerSoft = Color(0xFFF0F0F0);

  /// 深色 tile 底色。
  static const Color tileDark = Color(0xFF1D1D1F);

  /// 次级深色 tile。
  static const Color tileDark2 = Color(0xFF272729);

  /// 导航选中态药丸（浅色模式：墨色）。
  static const Color navPill = Color(0xFF1D1D1F);

  /// 导航选中态药丸（深色模式：近白）。
  static const Color navPillOnDark = Color(0xFFF5F5F7);

  /// 玻璃胶囊填充，完整档：浅色 45%。
  static const Color glassFill = Color(0x73FFFFFF);

  /// 玻璃胶囊填充，完整档：深色 46%。
  static const Color glassFillOnDark = Color(0x751C1C1E);

  /// 玻璃胶囊填充，轻玻璃档：浅色 56%。
  static const Color glassFillSoft = Color(0x8FFFFFFF);

  /// 玻璃胶囊填充，轻玻璃档：深色 58%。
  static const Color glassFillSoftOnDark = Color(0x941C1C1E);

  /// 玻璃 1px 高光边，浅色。
  static const Color glassStroke = Color(0x99FFFFFF);

  /// 玻璃 1px 高光边，深色。
  static const Color glassStrokeOnDark = Color(0x1AFFFFFF);

  /// 深色模式下实心动作底的蓝。
  ///
  /// `primaryOnDark`（#2997FF）配白字只有 3.0:1，13px 的白字在上面发虚；
  /// 换成 #0A6FDB 后白字 4.87:1，达到 WCAG AA 正文标准，观感仍是同一个蓝。
  static const Color actionFillOnDark = Color(0xFF0A6FDB);

  /// 实心动作上的文字色：浅色深色都用白字，深色下不再出现"蓝底黑字"。
  static const Color onActionFill = Color(0xFFFFFFFF);

  /// 实心动作底色：浅色 #0066CC、深色 #0A6FDB，两者都配白字。
  ///
  /// [brightness] 为当前明暗模式。
  static Color actionFill(Brightness brightness) =>
      brightness == Brightness.dark ? actionFillOnDark : primary;

  /// 深色卡片与弹窗表面：比画布 #0B0B0C 亮一级，用来做层次而不是靠描边。
  static const Color surfaceOnDark = Color(0xFF1C1C1E);

  /// 深色下抬起的表面（分段选中、弹层顶部）。
  static const Color surfaceRaisedOnDark = Color(0xFF2C2C2E);

  /// 深色发丝线：白色 10%。
  ///
  /// 主题里原先用 white24，落在纯黑画布上是肉眼可见的"白边"，
  /// 每条卡片边框都在抢注意力；10% 只留一道若有若无的分界。
  static const Color hairlineOnDark = Color(0x1AFFFFFF);

  /// 浅蓝胶囊底的不透明度：浅色 8%，深色 14%（8% 在黑底上等于没有）。
  ///
  /// [brightness] 为当前明暗模式。
  static double tintAlpha(Brightness brightness) =>
      brightness == Brightness.dark ? 0.14 : 0.08;
}

/// 圆角令牌：tile 0 → 工具 8 → 珍珠 11 → 卡片 18 → 胶囊。
class AppRadius {
  /// 商品/内容卡圆角。
  static const double card = 18;

  /// 工具按钮圆角。
  static const double utility = 8;

  /// 珍珠胶囊圆角。
  static const double pearl = 11;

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
