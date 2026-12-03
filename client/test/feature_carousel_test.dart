import 'package:appstore_client/data/models.dart';
import 'package:appstore_client/ui/widgets/feature_carousel.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

/// 构建用于布局验证的应用卡片数据。
///
/// 名称长度刻意超过单行宽度，用于验证大字体下的换行与截断表现。
AppSummary sampleApp() {
  return const AppSummary(
    id: 'app-1',
    slug: 'demo-app',
    name: '多功能的效率工具箱',
    summary: '一句话简介，用于验证大字体环境下的卡片布局是否稳定',
    type: 'ANDROID',
    section: AppSection(key: 'ANDROID', name: 'Android', mode: 'RELEASE'),
    category: '工具',
    tags: ['效率'],
    iconUrl: null,
    packageName: 'com.demo.toolbox',
    pinned: false,
    downloadCount: 1200,
    updatedAt: null,
    currentVersion: VersionSummary(
      versionName: '1.0.0',
      versionCode: 1,
      changelog: '',
      fileSize: 20971520,
      sha256: '',
    ),
  );
}

/// 在指定字号缩放下渲染焦点轮播。
///
/// 视口按 360×800 的手机尺寸设置，贴近真机窄屏场景。
Future<void> pumpCarousel(WidgetTester tester, double textScale) async {
  final app = sampleApp();
  await tester.pumpWidget(
    MaterialApp(
      home: MediaQuery(
        data: MediaQueryData(
          size: const Size(360, 800),
          textScaler: TextScaler.linear(textScale),
        ),
        child: Scaffold(body: FeatureCarousel(apps: [app])),
      ),
    ),
  );
  await tester.pump();
}

void main() {
  testWidgets('大字体下焦点卡片标题完整显示且不溢出', (tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await pumpCarousel(tester, 1.6);

    expect(tester.takeException(), isNull);
    final paragraph = tester.renderObject<RenderParagraph>(
      find.text('多功能的效率工具箱'),
    );
    expect(paragraph.didExceedMaxLines, isFalse);
  });

  testWidgets('默认字体下焦点卡片正常渲染', (tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await pumpCarousel(tester, 1.0);

    expect(tester.takeException(), isNull);
    expect(find.text('获取'), findsOneWidget);
  });
}
