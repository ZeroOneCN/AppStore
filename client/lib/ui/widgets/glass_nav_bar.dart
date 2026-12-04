import 'dart:io';
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

import '../../core/design.dart';
import 'lucide_icon.dart';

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
/// 性能上做了三件事：
/// 1. 玻璃层与图标层分离，药丸动画不会触发背景重模糊；
/// 2. ImageFilter 静态复用，避免每次 build 新建滤镜导致图层失效；
/// 3. 120Hz 及以上默认轻玻璃，并按实测帧耗时继续降档。
///
/// 模糊档位只随设备与帧耗时变化，不随滚动开关，避免导航透明度忽有忽无。
class GlassNavBar extends StatefulWidget {
  /// 创建玻璃胶囊导航。
  const GlassNavBar({
    super.key,
    required this.index,
    required this.onSelected,
    this.updateCount = 0,
  });

  /// 当前选中的一级页序号。
  final int index;

  /// 切换一级页回调。
  final ValueChanged<int> onSelected;

  /// 可更新数量，大于 0 时在「更新」上显示角标。
  final int updateCount;

  /// 胶囊高度。
  static const double _height = 72;

  /// 内边距，56 高的玻璃选中块上下各留 8。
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

  /// 五个一级入口的 Lucide 图标与无障碍文案。
  static const List<({LucideGlyph glyph, String label})> _items = [
    (glyph: LucideGlyph.home, label: '推荐'),
    (glyph: LucideGlyph.ranking, label: '排行'),
    (glyph: LucideGlyph.category, label: '分类'),
    (glyph: LucideGlyph.refresh, label: '更新'),
    (glyph: LucideGlyph.user, label: '我的'),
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
  /// 内容行 Key，用于把长按指针位置换算成行内坐标。
  final GlobalKey _rowKey = GlobalKey();

  /// 是否处于长按拖动放大状态。
  bool _dragging = false;

  /// 长按拖动时指针在内容行内的横坐标。
  double? _dragDx;

  /// 长按拖动时指针落在的项，聚焦玻璃块跟随它移动。
  int? _dragIndex;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    GlassQuality.instance.start(GlassNavBar.refreshRateOf(context));
  }

  /// 长按开始：记录指针位置，进入跟随状态。
  void _handleDragStart(LongPressStartDetails details) {
    _updateDrag(details.globalPosition);
  }

  /// 长按拖动：指针移动时同步更新放大倍数与聚焦项。
  void _handleDragMove(LongPressMoveUpdateDetails details) {
    if (!_dragging) return;
    _updateDrag(details.globalPosition);
  }

  /// 把全局坐标换算成行内横坐标，并定位当前聚焦项。
  ///
  /// 拖到哪一项，玻璃选中块就临时移到哪一项；松手后 [_dragIndex] 清空，
  /// 选中态自动回到真正的当前页。
  void _updateDrag(Offset globalPosition) {
    final box = _rowKey.currentContext?.findRenderObject() as RenderBox?;
    if (box == null) return;
    final dx = box.globalToLocal(globalPosition).dx;
    final itemWidth = box.size.width / GlassNavBar._items.length;
    final index = (dx / itemWidth)
        .floor()
        .clamp(0, GlassNavBar._items.length - 1);
    setState(() {
      _dragging = true;
      _dragDx = dx;
      _dragIndex = index;
    });
  }

  /// 结束拖动：所有按钮回到原尺寸，聚焦块回到当前页。
  void _endDrag() {
    if (!_dragging) return;
    setState(() {
      _dragging = false;
      _dragDx = null;
      _dragIndex = null;
    });
  }

  /// 计算某一项的放大倍数：距指针越近越大，最大 1.18 倍。
  double _scaleFor(int index, double itemWidth) {
    final dx = _dragDx;
    if (!_dragging || dx == null) return 1;
    final center = itemWidth * (index + 0.5);
    final proximity = (1 - (dx - center).abs() / 120).clamp(0.0, 1.0);
    return 1 + 0.18 * proximity;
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
        final blurring = tier != GlassTier.opaque;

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
                  // 内容层：五个纯图标项；长按后横向拖动，按指针距离放大
                  Positioned.fill(
                    child: Padding(
                      padding: const EdgeInsets.all(GlassNavBar._inset),
                      child: LayoutBuilder(
                        builder: (context, constraints) {
                          final itemWidth =
                              constraints.maxWidth / GlassNavBar._items.length;
                          return GestureDetector(
                            key: _rowKey,
                            behavior: HitTestBehavior.deferToChild,
                            onLongPressStart: _handleDragStart,
                            onLongPressMoveUpdate: _handleDragMove,
                            onLongPressEnd: (_) => _endDrag(),
                            onLongPressCancel: _endDrag,
                            child: Row(
                              children: [
                                for (
                                  var i = 0;
                                  i < GlassNavBar._items.length;
                                  i++
                                )
                                  Expanded(
                                    child: _NavItem(
                                      item: GlassNavBar._items[i],
                                      selected:
                                          i == (_dragIndex ?? widget.index),
                                      badge: i == 3 ? widget.updateCount : 0,
                                      isDark: isDark,
                                      scale: _scaleFor(i, itemWidth),
                                      onTap: () => widget.onSelected(i),
                                    ),
                                  ),
                              ],
                            ),
                          );
                        },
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

    // 裁剪必须包在 BackdropFilter 外面：Impeller 的 backdrop 滤镜按裁剪区域采样，
    // 少了这一层就会把滤镜结果铺满整个图层，四角露出矩形（历史伪影的根因）
    final withBlur = blurring && tier != GlassTier.opaque
        ? BackdropFilter(
            filter: tier == GlassTier.full
                ? GlassNavBar._blurFull
                : GlassNavBar._blurLight,
            child: glass,
          )
        : glass;

    return ClipRRect(borderRadius: borderRadius, child: withBlur);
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

/// 单个导航项：纯图标，选中项为玻璃拟态方块，长按拖动时按距离放大。
///
/// 点击时从图标中心扩散一圈水波，模拟水滴入水的余韵；
/// 波纹只画在 56 的方块内，不会溢出到相邻页签。
class _NavItem extends StatefulWidget {
  const _NavItem({
    required this.item,
    required this.selected,
    required this.badge,
    required this.isDark,
    required this.scale,
    required this.onTap,
  });

  /// 图标与无障碍文案。
  final ({LucideGlyph glyph, String label}) item;

  /// 是否为当前页。
  final bool selected;

  /// 角标数量，0 时不显示。
  final int badge;

  /// 是否为深色模式。
  final bool isDark;

  /// 长按拖动时的放大倍数。
  final double scale;

  /// 点击回调。
  final VoidCallback onTap;

  @override
  State<_NavItem> createState() => _NavItemState();
}

class _NavItemState extends State<_NavItem>
    with SingleTickerProviderStateMixin {
  /// 水波纹动画，单击时从 0 播到 1。
  late final AnimationController _ripple = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 700),
  );

  @override
  void dispose() {
    _ripple.dispose();
    super.dispose();
  }

  /// 点击：先触发水波，再切换页面。
  void _handleTap() {
    _ripple.forward(from: 0);
    widget.onTap();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final selected = widget.selected;
    final isDark = widget.isDark;
    final badge = widget.badge;
    final iconColor = selected
        ? scheme.onSurface
        : scheme.onSurface.withValues(alpha: 0.68);
    final icon = LucideIcon(
      glyph: widget.item.glyph,
      size: 23,
      color: iconColor,
    );

    return Semantics(
      button: true,
      selected: selected,
      label: widget.item.label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: _handleTap,
        child: Center(
          child: AnimatedScale(
            scale: widget.scale,
            alignment: Alignment.bottomCenter,
            duration: const Duration(milliseconds: 90),
            curve: Curves.easeOut,
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 130),
              curve: Curves.easeOut,
              width: 56,
              height: 56,
              decoration: selected
                  ? BoxDecoration(
                      borderRadius: BorderRadius.circular(18),
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: isDark
                            ? [
                                Colors.white.withValues(alpha: 0.20),
                                Colors.white.withValues(alpha: 0.07),
                              ]
                            : [
                                Colors.white.withValues(alpha: 0.90),
                                Colors.white.withValues(alpha: 0.52),
                              ],
                      ),
                      border: Border.all(
                        color: isDark
                            ? Colors.white.withValues(alpha: 0.24)
                            : Colors.white.withValues(alpha: 0.78),
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(
                            alpha: isDark ? 0.42 : 0.14,
                          ),
                          blurRadius: 18,
                          offset: const Offset(0, 8),
                        ),
                      ],
                    )
                  : null,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    Positioned.fill(
                      child: IgnorePointer(
                        child: AnimatedBuilder(
                          animation: _ripple,
                          builder: (context, _) {
                            if (_ripple.value == 0) {
                              return const SizedBox.shrink();
                            }
                            return CustomPaint(
                              painter: _NavRipplePainter(
                                progress: _ripple.value,
                                color: scheme.onSurface,
                              ),
                            );
                          },
                        ),
                      ),
                    ),
                    badge > 0
                        ? _NavBadge(count: badge, child: icon)
                        : icon,
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 导航点击水波：一圈扩散描边 + 一枚快速淡出的柔和填充。
class _NavRipplePainter extends CustomPainter {
  const _NavRipplePainter({required this.progress, required this.color});

  /// 0 → 1 的动画进度。
  final double progress;

  /// 水波颜色，浅色用墨色、深色用近白。
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final maxRadius = size.shortestSide * 0.56;
    final t = Curves.easeOutCubic.transform(progress.clamp(0.0, 1.0));

    // 柔和水滴：先铺开一层淡填充，快速淡出
    canvas.drawCircle(
      center,
      maxRadius * (0.30 + 0.70 * t),
      Paint()..color = color.withValues(alpha: 0.14 * (1 - t)),
    );

    // 主波纹：从图标边缘外侧起扩，扩散到方块边缘
    canvas.drawCircle(
      center,
      maxRadius * (0.28 + 0.72 * t),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.8
        ..color = color.withValues(alpha: 0.55 * (1 - t)),
    );

    // 第二圈延迟出现，制造水滴回弹的层次
    if (progress > 0.20) {
      final t2 = ((progress - 0.20) / 0.80).clamp(0.0, 1.0);
      final eased2 = Curves.easeOutCubic.transform(t2);
      canvas.drawCircle(
        center,
        maxRadius * (0.24 + 0.62 * eased2),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.2
          ..color = color.withValues(alpha: 0.34 * (1 - t2)),
      );
    }
  }

  @override
  bool shouldRepaint(covariant _NavRipplePainter oldDelegate) {
    return oldDelegate.progress != progress || oldDelegate.color != color;
  }
}

/// 更新角标：固定白字红底，深色模式下也不依赖主题的 onError 颜色。
///
/// 用自绘容器而不是 Material `Badge`，避免深色主题把文字算成黑色、
/// 以及大字号无障碍设置把角标文字挤小。
class _NavBadge extends StatelessWidget {
  const _NavBadge({required this.count, required this.child});

  /// 数量，超过 99 显示 99+。
  final int count;

  /// 角标下方的图标。
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Stack(
      clipBehavior: Clip.none,
      children: [
        child,
        Positioned(
          right: -7,
          top: -6,
          child: Container(
            constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
            padding: const EdgeInsets.symmetric(horizontal: 4),
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: const Color(0xFFD70015),
              borderRadius: BorderRadius.circular(999),
              border: Border.all(
                color: Colors.white.withValues(alpha: 0.35),
                width: 0.6,
              ),
            ),
            child: Text(
              count > 99 ? '99+' : '$count',
              maxLines: 1,
              textScaler: TextScaler.noScaling,
              style: const TextStyle(
                fontSize: 10,
                height: 1.15,
                fontWeight: FontWeight.w700,
                color: Colors.white,
              ),
            ),
          ),
        ),
      ],
    );
  }
}
