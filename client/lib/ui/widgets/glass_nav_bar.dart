import 'dart:io';
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

import '../../core/design.dart';
import 'liquid_glass_shader.dart';

/// 玻璃档位：按刷新率、设备能力与无障碍设置自动选择。
///
/// 顺序即成本顺序，降档时按索引递增。
enum GlassTier {
  /// 完整玻璃：blur 34 + 66% 填充。
  full,

  /// 轻玻璃：blur 12 + 82% 填充。
  light,

  /// 不透明：零模糊。
  opaque,
}

/// 自适应玻璃质量：按实测光栅耗时逐级降档，整个会话只降不升。
///
/// 高刷屏每帧预算只有 8.3ms（120Hz）或 6.2ms（160Hz），
/// 实时模糊一旦吃满预算就会掉帧，因此用真实帧耗时而不是机型猜测定档。
class GlassQuality {
  GlassQuality._();

  /// 全局单例，导航与详情页浮动操作条共用同一档位。
  static final GlassQuality instance = GlassQuality._();

  /// 已降档级数：0 保持基础档位，1 降一档，2 直接不透明。
  final ValueNotifier<int> steps = ValueNotifier<int>(0);

  /// 是否已开始统计，避免重复注册回调。
  bool _started = false;

  /// 单帧预算，单位微秒。
  double _budget = 16600;

  /// 统计窗口内的总帧数与超预算帧数。
  int _window = 0;
  int _slow = 0;

  /// 连续超预算的窗口数，连续两次才降档，避免偶发卡顿误判。
  int _badWindows = 0;

  /// 启动后的热身帧数，避免首帧解码把档位误降。
  int _warmup = 60;

  /// 开始按给定刷新率统计帧耗时。
  ///
  /// [refreshRate] 为屏幕刷新率，小于等于 0 时按 60Hz 处理。
  void start(double refreshRate) {
    if (_started) return;
    _started = true;
    _budget = 1000000 / (refreshRate > 0 ? refreshRate : 60);
    // 真机自查用：logcat 里能直接看到识别到的刷新率与预算
    debugPrint(
      '[GlassQuality] 刷新率 ${refreshRate.toStringAsFixed(0)}Hz '
      '单帧预算 ${(_budget / 1000).toStringAsFixed(1)}ms',
    );
    SchedulerBinding.instance.addTimingsCallback(_onTimings);
  }

  /// 统计回调：窗口内超过 30% 的帧超预算就降一档。
  void _onTimings(List<FrameTiming> timings) {
    for (final timing in timings) {
      if (_warmup > 0) {
        _warmup--;
        continue;
      }
      _window++;
      if (timing.rasterDuration.inMicroseconds > _budget) _slow++;
    }
    if (_window < 45) return;

    final ratio = _slow / _window;
    _window = 0;
    _slow = 0;
    _badWindows = ratio > 0.3 ? _badWindows + 1 : 0;
    if (_badWindows < 2 || steps.value >= 2) return;

    _badWindows = 0;
    steps.value += 1;
    debugPrint('[GlassQuality] 光栅连续超预算，降档 steps=${steps.value}');
    // 已到不透明档，再统计没有意义
    if (steps.value >= 2) {
      SchedulerBinding.instance.removeTimingsCallback(_onTimings);
    }
  }
}

/// 悬浮胶囊玻璃导航：内容从它下方穿过，5 个一级入口常驻。
///
/// 性能上做了四件事：
/// 1. 玻璃层与图标层分离，药丸动画不会触发背景重模糊；
/// 2. ImageFilter 静态复用，避免每次 build 新建滤镜导致图层失效；
/// 3. 滚动过程中挂起模糊（提高不透明度补偿），停止滚动后恢复；
/// 4. 120Hz 及以上默认轻玻璃，并按实测帧耗时继续降档。
class GlassNavBar extends StatefulWidget {
  /// 创建玻璃胶囊导航。
  const GlassNavBar({
    super.key,
    required this.index,
    required this.onSelected,
    this.updateCount = 0,
    this.suspendBlur = false,
  });

  /// 当前选中的一级页序号。
  final int index;

  /// 切换一级页回调。
  final ValueChanged<int> onSelected;

  /// 可更新数量，大于 0 时在「更新」上显示角标。
  final int updateCount;

  /// 是否为挂起模糊状态（滚动中），挂起时用更高不透明度补偿。
  final bool suspendBlur;

  /// 胶囊高度。
  static const double _height = 60;

  /// 内边距，使 44 高的命中区正好填满胶囊。
  static const double _inset = 8;

  /// 完整玻璃滤镜，静态复用。
  static final ImageFilter _blurFull = ImageFilter.blur(
    sigmaX: 34,
    sigmaY: 34,
    tileMode: TileMode.clamp,
  );

  /// 轻玻璃滤镜，静态复用。
  static final ImageFilter _blurLight = ImageFilter.blur(
    sigmaX: 24,
    sigmaY: 24,
    tileMode: TileMode.clamp,
  );

  /// 五个一级入口的图标与文案。
  static const List<({IconData icon, IconData activeIcon, String label})>
  _items = [
    (icon: Icons.explore_outlined, activeIcon: Icons.explore_rounded, label: '推荐'),
    (
      icon: Icons.leaderboard_outlined,
      activeIcon: Icons.leaderboard_rounded,
      label: '排行',
    ),
    (
      icon: Icons.grid_view_outlined,
      activeIcon: Icons.grid_view_rounded,
      label: '分类',
    ),
    (
      icon: Icons.system_update_alt_outlined,
      activeIcon: Icons.system_update_alt_rounded,
      label: '更新',
    ),
    (icon: Icons.person_outline_rounded, activeIcon: Icons.person_rounded, label: '我的'),
  ];

  /// 安卓 API 等级，解析失败时返回 null，按完整玻璃处理。
  static final int? _androidApi = _parseAndroidApi();

  /// 从系统版本串里提取 API 等级，例如「Android 14 (API 34)」。
  static int? _parseAndroidApi() {
    if (!Platform.isAndroid) return null;
    final match = RegExp(r'API (\d+)').firstMatch(Platform.operatingSystemVersion);
    return match == null ? null : int.tryParse(match.group(1)!);
  }

  /// 读取屏幕刷新率，取不到时按 60Hz 处理。
  static double refreshRateOf(BuildContext context) {
    final rate = View.of(context).display.refreshRate;
    return rate > 0 ? rate : 60;
  }

  /// 解析基础档位，未叠加自适应降档。
  ///
  /// 高刷屏（≥120Hz）默认轻玻璃：每帧预算只有 6–8ms，完整模糊很容易吃满；
  /// 高对比或关闭动画时直接不透明；安卓 9 及以下退回轻玻璃。
  static GlassTier resolveTier(BuildContext context) {
    final media = MediaQuery.maybeOf(context);
    if (media != null && (media.highContrast || media.disableAnimations)) {
      return GlassTier.opaque;
    }
    final api = _androidApi;
    if (api != null && api < 29) return GlassTier.light;
    if (refreshRateOf(context) >= 120) return GlassTier.light;
    return GlassTier.full;
  }

  /// 把基础档位与自适应降档级数合并为最终档位。
  static GlassTier effectiveTier(GlassTier base, int steps) {
    if (steps <= 0) return base;
    final index = base.index + steps;
    return GlassTier.values[index > 2 ? 2 : index];
  }

  /// 解析当前档位下的玻璃填充色。
  ///
  /// [suspended] 为真时提高不透明度，补偿挂起模糊带来的可读性损失。
  static Color fillFor(GlassTier tier, bool isDark, bool suspended) {
    switch (tier) {
      case GlassTier.full:
        return isDark
            ? (suspended ? const Color(0xE61C1C1E) : AppColors.glassFillOnDark)
            : (suspended ? const Color(0xE6FFFFFF) : AppColors.glassFill);
      case GlassTier.light:
        return isDark ? AppColors.glassFillSoftOnDark : AppColors.glassFillSoft;
      case GlassTier.opaque:
        return isDark ? const Color(0xFF1C1C1E) : const Color(0xFFF2F2F7);
    }
  }

  @override
  State<GlassNavBar> createState() => _GlassNavBarState();
}

class _GlassNavBarState extends State<GlassNavBar> {
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    GlassQuality.instance.start(GlassNavBar.refreshRateOf(context));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final radius = BorderRadius.circular(GlassNavBar._height / 2);

    return ValueListenableBuilder<int>(
      valueListenable: GlassQuality.instance.steps,
      builder: (context, steps, _) {
        final tier = GlassNavBar.effectiveTier(
          GlassNavBar.resolveTier(context),
          steps,
        );
        final blurring =
            tier != GlassTier.opaque && !widget.suspendBlur;

        // 阴影放在外层，避免被后续的圆角裁剪吃掉
        return RepaintBoundary(
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: radius,
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: isDark ? 0.5 : 0.14),
                  blurRadius: 30,
                  offset: const Offset(0, 10),
                ),
              ],
            ),
            child: SizedBox(
              height: GlassNavBar._height,
              child: Stack(
                // 允许点击时的绽放光环溢出胶囊边界
                clipBehavior: Clip.none,
                children: [
                  // 玻璃层：只在档位或挂起状态变化时重建，药丸动画不触碰它
                  Positioned.fill(child: GlassSurface(
                    tier: tier,
                    isDark: isDark,
                    blurring: blurring,
                  )),
                  // 内容层：图标与药丸在滤镜之上，动画不触发背景重模糊
                  Positioned.fill(
                    child: Padding(
                      padding: const EdgeInsets.all(GlassNavBar._inset),
                      child: Row(
                        children: [
                          for (var i = 0; i < GlassNavBar._items.length; i++)
                            Expanded(
                              child: _NavItem(
                                item: GlassNavBar._items[i],
                                selected: i == widget.index,
                                badge: i == 3 ? widget.updateCount : 0,
                                isDark: isDark,
                                onTap: () => widget.onSelected(i),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

/// 玻璃表面：填充、1px 高光边与可选的背景模糊。
///
/// 导航胶囊与详情页浮动工具条共用这一处实现，保证全工程玻璃只有一种做法。
class GlassSurface extends StatelessWidget {
  /// 创建玻璃表面。
  const GlassSurface({
    super.key,
    required this.tier,
    required this.isDark,
    required this.blurring,
    this.radius = 30,
  });

  /// 当前档位。
  final GlassTier tier;

  /// 是否为深色模式。
  final bool isDark;

  /// 是否启用实时模糊。
  final bool blurring;

  /// 圆角半径，圆形按钮传直径的一半。
  final double radius;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<bool>(
      valueListenable: LiquidGlassShader.ready,
      builder: (context, shaderReady, _) => _buildSurface(context, shaderReady),
    );
  }

  /// 构建玻璃表面；`shaderReady` 为 false 时暂不启用背景模糊。
  Widget _buildSurface(BuildContext context, bool shaderReady) {
    final borderRadius = BorderRadius.circular(radius);
    final base = GlassNavBar.fillFor(tier, isDark, !blurring);
    // 纵向高光：顶部接近实白、中部透、底部回亮，模拟玻璃的厚边与内反光
    final highlight = isDark
        ? [
            Colors.white.withValues(alpha: 0.18),
            Colors.white.withValues(alpha: 0.03),
            Colors.white.withValues(alpha: 0.07),
          ]
        : [
            Colors.white.withValues(alpha: 0.5),
            Colors.white.withValues(alpha: 0.04),
            Colors.white.withValues(alpha: 0.24),
          ];

    final glass = Stack(
      children: [
        Positioned.fill(child: ColoredBox(color: base)),
        // 折射 shader 预热期先铺接近不透明的填充：此时不挂 backdrop，
        // 也就不会出现"未裁圆角的裸模糊"矩形，就绪后自动切回玻璃。
        if (blurring && !shaderReady)
          Positioned.fill(
            child: ColoredBox(
              color: isDark
                  ? const Color(0xC01C1C1E)
                  : const Color(0xC8FFFFFF),
            ),
          ),
        Positioned.fill(
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: borderRadius,
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: highlight,
                stops: const [0, 0.52, 1],
              ),
            ),
          ),
        ),
        // 镜面高光 A：左上斜射的纯白光斑
        Positioned.fill(
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: borderRadius,
              gradient: RadialGradient(
                center: const Alignment(-0.55, -1.1),
                radius: 1.25,
                colors: [
                  Colors.white.withValues(alpha: isDark ? 0.18 : 0.55),
                  Colors.white.withValues(alpha: 0),
                ],
                stops: const [0, 0.58],
              ),
            ),
          ),
        ),
        // 镜面高光 B：右下角的环境冷回光
        Positioned.fill(
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: borderRadius,
              gradient: RadialGradient(
                center: const Alignment(0.85, 1.3),
                radius: 1.1,
                colors: [
                  const Color(0xFF7EA8FF).withValues(alpha: isDark ? 0.1 : 0.22),
                  Colors.transparent,
                ],
                stops: const [0, 0.62],
              ),
            ),
          ),
        ),
        // 厚度内雾：中心通透、贴边泛白，玻璃看起来才有实体感
        Positioned.fill(
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: borderRadius,
              gradient: RadialGradient(
                center: Alignment.center,
                radius: 1.05,
                colors: [
                  Colors.transparent,
                  Colors.white.withValues(alpha: isDark ? 0.06 : 0.16),
                ],
                stops: const [0.55, 1],
              ),
            ),
          ),
        ),
        // 顶部 1.2px 内高光棱边，玻璃感主要来自这一道亮线
        Positioned(
          top: 0.9,
          left: radius * 0.75,
          right: radius * 0.75,
          child: Container(
            height: 1.2,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: isDark ? 0.3 : 0.9),
              borderRadius: BorderRadius.circular(1),
            ),
          ),
        ),
        // 内描边：深色用低透明白，浅色用 10% 墨色，勾勒玻璃边缘
        Positioned.fill(
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: borderRadius,
              border: Border.all(
                color: isDark
                    ? AppColors.glassStrokeOnDark
                    : AppColors.glassStroke,
              ),
            ),
          ),
        ),
        // 液态边缘透镜：沿圆角轮廓扫掠的明暗交替描边，模拟折射增亮
        Positioned.fill(
          child: IgnorePointer(
            child: CustomPaint(
              painter: _LensEdgePainter(radius: radius, isDark: isDark),
            ),
          ),
        ),
      ],
    );

    if (!blurring || !shaderReady) return glass;

    final blur = tier == GlassTier.full
        ? GlassNavBar._blurFull
        : GlassNavBar._blurLight;

    // 先模糊再折射：shader 拿到的就是糊开的背景，边缘弯折才自然
    return LayoutBuilder(
      builder: (context, constraints) {
        final refract = LiquidGlassShader.filter(
          size: Size(constraints.maxWidth, constraints.maxHeight),
          radius: radius,
          devicePixelRatio: MediaQuery.devicePixelRatioOf(context),
        );
        final filter = refract == null
            ? blur
            : ImageFilter.compose(outer: refract, inner: blur);

        return ClipRRect(
          borderRadius: borderRadius,
          child: BackdropFilter(filter: filter, child: glass),
        );
      },
    );
  }
}

/// 边缘透镜：用扫掠渐变沿圆角矩形画 1.2px 描边，做出镜片折射的明暗交替。
class _LensEdgePainter extends CustomPainter {
  _LensEdgePainter({required this.radius, required this.isDark});

  /// 圆角半径。
  final double radius;

  /// 深色模式，压低高光亮度。
  final bool isDark;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final rrect = RRect.fromRectAndRadius(
      rect.deflate(0.6),
      Radius.circular(radius - 0.6),
    );
    final white = Colors.white.withValues(alpha: isDark ? 0.5 : 0.92);
    final dim = Colors.white.withValues(alpha: isDark ? 0.08 : 0.14);
    final cool = const Color(0xFF9CC2FF).withValues(alpha: isDark ? 0.3 : 0.46);

    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2
      ..shader = SweepGradient(
        startAngle: 3.5,
        endAngle: 3.5 + 6.28318,
        colors: [white, dim, cool, dim, white, white],
        stops: const [0, 0.22, 0.42, 0.62, 0.82, 1],
      ).createShader(rect);

    canvas.drawRRect(rrect, paint);
  }

  @override
  bool shouldRepaint(covariant _LensEdgePainter oldDelegate) {
    return oldDelegate.isDark != isDark || oldDelegate.radius != radius;
  }
}

/// 单个导航项：始终只显示图标，选中项用浅蓝圆底标识，点击时播放一次绽放光环。
class _NavItem extends StatefulWidget {
  const _NavItem({
    required this.item,
    required this.selected,
    required this.badge,
    required this.isDark,
    required this.onTap,
  });

  /// 图标与文案。
  final ({IconData icon, IconData activeIcon, String label}) item;

  /// 是否为当前页。
  final bool selected;

  /// 角标数量，0 时不显示。
  final int badge;

  /// 是否为深色模式。
  final bool isDark;

  /// 点击回调。
  final VoidCallback onTap;

  @override
  State<_NavItem> createState() => _NavItemState();
}

class _NavItemState extends State<_NavItem>
    with SingleTickerProviderStateMixin {
  /// 绽放动画：点击图标或切到该页时播放一次，560ms 结束。
  late final AnimationController _bloom = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 620),
  );

  @override
  void didUpdateWidget(covariant _NavItem oldWidget) {
    super.didUpdateWidget(oldWidget);
    // 滑动切页或其他入口切换时也放一次，保持反馈一致
    if (widget.selected && !oldWidget.selected) _bloom.forward(from: 0);
  }

  @override
  void dispose() {
    _bloom.dispose();
    super.dispose();
  }

  /// 点击：先起绽放，再通知外层切换页面。
  void _handleTap() {
    _bloom.forward(from: 0);
    widget.onTap();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final accent = scheme.primary;
    final ink = accent.withValues(alpha: widget.isDark ? 0.22 : 0.12);

    return Semantics(
      button: true,
      selected: widget.selected,
      label: widget.item.label,
      // 用 GestureDetector 而不是 InkWell：导航是玻璃层，Material 的矩形
      // 按压高亮会在切换时露出直角阴影，这里只保留绽放与颜色过渡
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: _handleTap,
        child: Center(
          child: AnimatedBuilder(
            animation: _bloom,
            builder: (context, _) {
              final t = _bloom.value;
              final eased = Curves.easeOutCubic.transform(t);
              // 内环跑得更快，两层错开才有「绽开」的层次
              final inner = Curves.easeOutCubic.transform(
                (t * 1.4).clamp(0.0, 1.0),
              );
              // 图标先放大 20% 再回落，形成呼吸感
              final pop = t < 0.34
                  ? Curves.easeOutCubic.transform(t / 0.34)
                  : 1 - Curves.easeInCubic.transform((t - 0.34) / 0.66);

              return Stack(
                clipBehavior: Clip.none,
                alignment: Alignment.center,
                children: [
                  if (t > 0 && t < 1) ...[
                    _Ring(
                      diameter: 96 * (0.32 + eased * 0.95),
                      color: accent.withValues(alpha: (1 - eased) * 0.18),
                      edge: accent.withValues(alpha: (1 - eased) * 0.42),
                    ),
                    _Ring(
                      diameter: 64 * (0.4 + inner),
                      color: accent.withValues(alpha: (1 - inner) * 0.28),
                      edge: accent.withValues(alpha: (1 - inner) * 0.62),
                    ),
                  ],
                  Transform.scale(
                    scale: 1 + 0.2 * pop,
                    child: _buildPill(scheme, ink, accent),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  /// 选中底与图标：选中为 56×46 浅蓝圆角底，未选中完全透明。
  Widget _buildPill(ColorScheme scheme, Color ink, Color accent) {
    final iconColor = widget.selected
        ? accent
        : scheme.onSurface.withValues(alpha: 0.55);
    final icon = Icon(
      widget.selected ? widget.item.activeIcon : widget.item.icon,
      size: 22,
      color: iconColor,
    );

    return AnimatedContainer(
      duration: AppMotion.navSwitch,
      curve: Curves.easeOutCubic,
      width: 56,
      height: 46,
      decoration: BoxDecoration(
        color: widget.selected ? ink : Colors.transparent,
        borderRadius: BorderRadius.circular(23),
      ),
      child: Center(
        child: widget.badge > 0
            ? Badge(
                label: Text(widget.badge > 99 ? '99+' : '${widget.badge}'),
                backgroundColor: const Color(0xFFD70015),
                child: icon,
              )
            : icon,
      ),
    );
  }
}

/// 绽放光环：中心径向柔光 + 1.4px 描边，尺寸由外层按动画进度放大。
class _Ring extends StatelessWidget {
  const _Ring({
    required this.diameter,
    required this.color,
    required this.edge,
  });

  /// 圆的直径。
  final double diameter;

  /// 径向填充色，透明度已带衰减。
  final Color color;

  /// 描边色，比填充更实，形成清晰的扩散边界。
  final Color edge;

  @override
  Widget build(BuildContext context) {
    // Stack 会给非定位子组件施加父级约束（56×46），光环必须先放宽再画，
    // 否则大直径会被压缩成椭圆甚至矩形。
    return IgnorePointer(
      child: OverflowBox(
        maxWidth: diameter,
        maxHeight: diameter,
        minWidth: diameter,
        minHeight: diameter,
        child: Container(
          width: diameter,
          height: diameter,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: RadialGradient(
              colors: [color, color.withValues(alpha: 0)],
              stops: const [0, 0.72],
            ),
            border: Border.all(color: edge, width: 1.4),
          ),
        ),
      ),
    );
  }
}
