import 'package:appstore_client/data/models.dart';
import 'package:appstore_client/ui/widgets/self_update_dialog.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// 构造测试用版本信息。
ReleaseInfo buildRelease(String changelog) {
  return ReleaseInfo(
    id: 'rel-1',
    versionName: '1.4.3',
    versionCode: 28,
    changelog: changelog,
    fileSize: 55 * 1024 * 1024,
    sha256: '',
    downloadUrl: 'https://example.com/api/download/rel-1',
  );
}

void main() {
  testWidgets('长更新日志完整渲染且可滚动查看', (tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final changelog = List.generate(
      12,
      (index) => '${index + 1}. 第 ${index + 1} 条更新说明：用于验证更新日志在弹窗内完整展示并可上下滚动查看。',
    ).join('\n');

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SelfUpdateDialog(
            latest: buildRelease(changelog),
            force: false,
            packageName: 'com.appstore.appstore_client',
            installedVersionCode: 27,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(find.byType(Scrollbar), findsOneWidget);
    // 更新日志不再限制行数，完整交给滚动容器展示
    expect(tester.widget<Text>(find.text(changelog)).maxLines, isNull);

    final scrollable = find.descendant(
      of: find.byType(SelfUpdateDialog),
      matching: find.byType(SingleChildScrollView),
    );
    expect(scrollable, findsOneWidget);

    final position = tester
        .state<ScrollableState>(
          find.descendant(of: scrollable, matching: find.byType(Scrollable)),
        )
        .position;
    expect(position.maxScrollExtent, greaterThan(0));

    await tester.drag(scrollable, const Offset(0, -160));
    await tester.pumpAndSettle();
    expect(position.pixels, greaterThan(0));
  });

  testWidgets('强制更新不可取消', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SelfUpdateDialog(
            latest: buildRelease('1. 修复若干问题'),
            force: true,
            packageName: 'com.appstore.appstore_client',
            installedVersionCode: 27,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('立即更新'), findsOneWidget);
    expect(find.text('稍后'), findsNothing);
  });
}
