import 'package:appstore_client/ui/widgets/glass_nav_bar.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// 在指定条件下渲染悬浮胶囊导航。
///
/// [textScale] 控制字号缩放，[highContrast] 用于验证不透明降级，
/// 视口按 360×800 的窄屏手机设置。
Future<void> pumpNav(
  WidgetTester tester, {
  double textScale = 1.0,
  bool highContrast = false,
  int index = 0,
  int updateCount = 0,
  ValueChanged<int>? onSelected,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      home: MediaQuery(
        data: MediaQueryData(
          size: const Size(360, 800),
          textScaler: TextScaler.linear(textScale),
          highContrast: highContrast,
        ),
        child: Scaffold(
          body: Center(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 18),
              child: GlassNavBar(
                index: index,
                updateCount: updateCount,
                onSelected: onSelected ?? (_) {},
              ),
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('五个入口常驻，选中项只换图标不展开文字', (tester) async {
    await pumpNav(tester);

    expect(tester.takeException(), isNull);
    expect(find.byIcon(Icons.explore_rounded), findsOneWidget);
    expect(find.byIcon(Icons.leaderboard_outlined), findsOneWidget);
    expect(find.byIcon(Icons.person_outline_rounded), findsOneWidget);
    // 页面顶部已有大标题，导航不再重复文字
    expect(find.text('推荐'), findsNothing);
    expect(find.text('排行'), findsNothing);
  });

  testWidgets('大字体下玻璃选中块不溢出且不丢失选中态', (tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await pumpNav(tester, textScale: 1.6);

    expect(tester.takeException(), isNull);
    expect(find.byIcon(Icons.explore_rounded), findsOneWidget);
    final tile = tester.getSize(find.byType(AnimatedScale).first);
    // 选中底固定 56×56 玻璃块，字号放大也不会撑破胶囊
    expect(tile.width, lessThanOrEqualTo(56));
    expect(tile.height, greaterThanOrEqualTo(56));
  });

  testWidgets('长按后横向拖动按距离放大，松手复位', (tester) async {
    await pumpNav(tester);

    final gesture = await tester.startGesture(
      tester.getCenter(find.byType(GlassNavBar)),
    );
    await tester.pump(const Duration(milliseconds: 600));
    await gesture.moveBy(const Offset(80, 0));
    await tester.pump();

    final scales = tester
        .widgetList<AnimatedScale>(find.byType(AnimatedScale))
        .map((item) => item.scale)
        .toList();
    expect(scales.any((scale) => scale > 1.05), isTrue);

    await gesture.up();
    await tester.pump();
    final reset = tester
        .widgetList<AnimatedScale>(find.byType(AnimatedScale))
        .map((item) => item.scale)
        .toList();
    expect(reset.every((scale) => scale == 1), isTrue);
  });

  testWidgets('高对比模式下退回不透明底，不使用实时模糊', (tester) async {
    await pumpNav(tester, highContrast: true);

    expect(tester.takeException(), isNull);
    expect(find.byType(BackdropFilter), findsNothing);
  });

  testWidgets('点击未选中项回调对应序号', (tester) async {
    int? tapped;
    await pumpNav(tester, onSelected: (index) => tapped = index);

    await tester.tap(find.byIcon(Icons.leaderboard_outlined));
    await tester.pump();

    expect(tapped, 1);
  });

  testWidgets('更新数量大于零时显示红色角标', (tester) async {
    await pumpNav(tester, updateCount: 3);

    expect(find.text('3'), findsOneWidget);
  });
}
