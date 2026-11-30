import 'package:flutter/material.dart';

/// Apple 设计令牌：颜色取自 getdesign.md/apple 规范。
class AppColors {
  /// 品牌交互蓝，用于所有可点击元素。
  static const Color primary = Color(0xFF0066CC);

  /// 键盘聚焦与高亮蓝。
  static const Color primaryFocus = Color(0xFF0071E3);

  /// 深色底上的链接蓝。
  static const Color primaryOnDark = Color(0xFF2997FF);

  /// 默认页面底色。
  static const Color canvas = Color(0xFFFFFFFF);

  /// 标志性米白画布。
  static const Color parchment = Color(0xFFF5F5F7);

  /// 标题与正文墨色。
  static const Color ink = Color(0xFF1D1D1F);

  /// 次级文字与禁用态。
  static const Color inkMuted = Color(0xFF7A7A7A);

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
