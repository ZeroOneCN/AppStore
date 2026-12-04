import 'package:appstore_client/services/update_history.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await UpdateHistory.instance.clear();
  });

  test('同一应用重复完成只保留最新一条并置顶', () async {
    final history = UpdateHistory.instance;
    await history.record(
      packageName: 'app.a',
      appName: '应用 A',
      versionName: '1.0.0',
      versionCode: 1,
    );
    await history.record(
      packageName: 'app.b',
      appName: '应用 B',
      versionName: '2.0.0',
      versionCode: 2,
    );
    await history.record(
      packageName: 'app.a',
      appName: '应用 A',
      versionName: '1.1.0',
      versionCode: 3,
    );

    expect(history.entries.length, 2);
    expect(history.entries.first.packageName, 'app.a');
    expect(history.entries.first.versionName, '1.1.0');
    expect(history.entries.last.packageName, 'app.b');
  });

  test('最近完成最多返回指定条数', () async {
    final history = UpdateHistory.instance;
    for (var i = 0; i < 8; i++) {
      await history.record(
        packageName: 'app.$i',
        appName: '应用 $i',
        versionName: '1.0.$i',
        versionCode: i,
      );
    }

    expect(history.recent().length, 6);
    expect(history.recent(3).length, 3);
    expect(history.entries.length, 8);
  });
}
