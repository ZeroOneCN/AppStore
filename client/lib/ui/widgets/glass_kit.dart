import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/glass.dart';

/// 玻璃页面底：纯色底 + 两团主色光斑，卡片叠在上面才有透出感。
///
/// 没有这一层时半透明表面会落在实色上，玻璃边界变成"贴纸感"。
class GlassBackdrop extends StatelessWidget {
  /// 创建玻璃页面底。
  const GlassBackdrop({super.key, required this.child, this.glow = true});

  /// 叠在背景之上的页面内容。
  final Widget child;

  /// 是否绘制光斑；弹层等不需要重复光斑的场景可关闭。
  final bool glow;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);

    return Stack(
      children: [
        Positioned.fill(child: ColoredBox(color: c.background)),
        if (glow) ...[
          Positioned(
            top: -240,
            right: -180,
            child: _GlowBlob(color: c.glow, size: 560),
          ),
          Positioned(
            bottom: -260,
            left: -200,
            child: _GlowBlob(
              color: c.glow.withValues(alpha: c.glow.a * 0.55),
              size: 520,
            ),
          ),
        ],
        Positioned.fill(child: child),
      ],
    );
  }
}

/// 单团径向光斑：中心最亮，向外衰减到全透明。
class _GlowBlob extends StatelessWidget {
  const _GlowBlob({required this.color, required this.size});

  /// 光斑颜色，透明度已由调用方按主题衰减。
  final Color color;

  /// 光斑直径。
  final double size;

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: SizedBox(
        width: size,
        height: size,
        child: DecoratedBox(
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: RadialGradient(
              colors: [color, color.withValues(alpha: 0)],
              stops: const [0, 0.72],
            ),
          ),
        ),
      ),
    );
  }
}

/// 玻璃面板：半透明表面 + 1dp 描边 + 可选按压缩放。
///
/// 不使用 Card / Surface：M3 的 surfaceColorAtElevation 会用不透明色
/// 盖掉半透明填充，叠色效果直接消失。
class GlassPanel extends StatelessWidget {
  /// 创建玻璃面板。
  const GlassPanel({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(14),
    this.radius = GlassRadius.md,
    this.color,
    this.borderColor,
    this.onTap,
    this.raised = false,
  });

  /// 面板内容。
  final Widget child;

  /// 内边距，需要自己控制布局时传 [EdgeInsets.zero]。
  final EdgeInsetsGeometry padding;

  /// 圆角半径。
  final double radius;

  /// 自定义填充色，缺省按 [raised] 选择表面层级。
  final Color? color;

  /// 自定义描边色。
  final Color? borderColor;

  /// 点击回调，非空时附加按压缩放反馈。
  final VoidCallback? onTap;

  /// 是否抬高一档（下载卡、预览框）。
  final bool raised;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);
    final panel = DecoratedBox(
      decoration: BoxDecoration(
        color: color ?? (raised ? c.surfaceRaised : c.surface),
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: borderColor ?? c.border),
      ),
      child: Padding(padding: padding, child: child),
    );

    return onTap == null ? panel : PressScale(onTap: onTap, child: panel);
  }
}

/// 按压缩放：触摸设备没有 hover，只能用 press 表达可点。
///
/// 放大还是缩小由 [pressedScale] 决定：卡片与方形元件取 0.97，
/// 宽扁胶囊可传大于 1 的值做"鼓起"反馈。
class PressScale extends StatefulWidget {
  /// 创建按压缩放包装。
  const PressScale({
    super.key,
    required this.child,
    this.onTap,
    this.pressedScale = 0.97,
  });

  /// 被包装的内容。
  final Widget child;

  /// 点击回调，为空时只保留动画能力但不接收手势。
  final VoidCallback? onTap;

  /// 按下时的缩放比例。
  final double pressedScale;

  @override
  State<PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<PressScale> {
  /// 当前是否处于按下态。
  bool _pressed = false;

  /// 统一改写按下态并触发重建。
  void _setPressed(bool value) {
    if (_pressed == value) return;
    setState(() => _pressed = value);
  }

  @override
  Widget build(BuildContext context) {
    final scaled = AnimatedScale(
      scale: _pressed ? widget.pressedScale : 1,
      duration: GlassDuration.feedback,
      curve: glassEase,
      child: widget.child,
    );

    final onTap = widget.onTap;
    if (onTap == null) return scaled;

    return Semantics(
      button: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        onTapDown: (_) => _setPressed(true),
        onTapUp: (_) => _setPressed(false),
        onTapCancel: () => _setPressed(false),
        child: scaled,
      ),
    );
  }
}

/// 入场揭示：淡入 + 上移 16dp，按序号错峰 60ms 且最多叠加 6 项。
///
/// 不封顶时第 20 张卡要等 1.1 秒才出现，用户滚到那里动画已经迟到。
class GlassReveal extends StatefulWidget {
  /// 创建入场揭示。
  const GlassReveal({
    super.key,
    required this.child,
    this.index = 0,
    this.distance = 16,
  });

  /// 揭示的内容。
  final Widget child;

  /// 同批第几项，用于计算 stagger 延迟。
  final int index;

  /// 起始下移距离，单位 dp。
  final double distance;

  @override
  State<GlassReveal> createState() => _GlassRevealState();
}

class _GlassRevealState extends State<GlassReveal>
    with SingleTickerProviderStateMixin {
  /// 揭示动画控制器。
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: GlassDuration.reveal,
  );

  /// 套用全站唯一曲线的动画值。
  late final Animation<double> _curve = CurvedAnimation(
    parent: _controller,
    curve: glassEase,
  );

  /// 错峰延迟计时器。
  Timer? _delay;

  @override
  void initState() {
    super.initState();
    final steps = math.min(widget.index, 6);
    if (steps == 0) {
      _controller.forward();
    } else {
      _delay = Timer(GlassDuration.stagger * steps, _controller.forward);
    }
  }

  @override
  void dispose() {
    _delay?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _curve,
      child: widget.child,
      builder: (context, child) {
        final t = _curve.value;
        return Opacity(
          opacity: t,
          child: Transform.translate(
            offset: Offset(0, (1 - t) * widget.distance),
            child: child,
          ),
        );
      },
    );
  }
}

/// 玻璃标签：纯标识、不可点，12sp 以下的小字。
class GlassTag extends StatelessWidget {
  /// 创建玻璃标签。
  const GlassTag({super.key, required this.text, this.color});

  /// 标签文案。
  final String text;

  /// 文字颜色，缺省用元信息色。
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: c.surfaceRaised,
        borderRadius: BorderRadius.circular(GlassRadius.pill),
        border: Border.all(color: c.border),
      ),
      child: Text(
        text,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          fontSize: 11.5,
          fontWeight: FontWeight.w500,
          letterSpacing: -0.1,
          color: color ?? c.textFaint,
        ),
      ),
    );
  }
}

/// 玻璃按钮：主按钮用实心主色，次按钮用半透明表面。
///
/// 主按钮不用 65% 透明主色：没有真背景模糊托底时，透出来的原始内容
/// 会把主色污染到发灰，实色是当前渲染条件下唯一稳定的选择。
class GlassButton extends StatelessWidget {
  /// 创建玻璃按钮。
  const GlassButton({
    super.key,
    required this.label,
    this.onPressed,
    this.primary = true,
    this.compact = false,
    this.leading,
  });

  /// 按钮文案。
  final String label;

  /// 点击回调，为空时置灰且不可点。
  final VoidCallback? onPressed;

  /// 是否为主按钮（实心主色）。
  final bool primary;

  /// 是否使用紧凑高度（30）而非标准高度（44）。
  final bool compact;

  /// 文案前的可选图标。
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    final c = GlassColors.of(context);
    final enabled = onPressed != null;
    final background = primary
        ? c.accent
        : (enabled ? c.surfaceRaised : c.surface);
    final foreground = primary ? c.accentInk : c.text;

    return PressScale(
      onTap: onPressed,
      child: Opacity(
        opacity: enabled ? 1 : 0.45,
        child: Container(
          height: compact ? 30 : 44,
          padding: EdgeInsets.symmetric(horizontal: compact ? 13 : 20),
          decoration: BoxDecoration(
            color: background,
            borderRadius: BorderRadius.circular(GlassRadius.pill),
            border: primary ? null : Border.all(color: c.border),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (leading != null) ...[leading!, const SizedBox(width: 6)],
              Text(
                label,
                maxLines: 1,
                style: TextStyle(
                  fontSize: compact ? 12 : 15,
                  fontWeight: FontWeight.w600,
                  letterSpacing: -0.1,
                  color: foreground,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
