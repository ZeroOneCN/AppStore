import 'package:appstore_client/services/release_channel.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('默认正式通道，切换测试版后写入本地并通知监听者', () async {
    SharedPreferences.setMockInitialValues({});
    final service = ReleaseChannelService.instance;

    await service.ensureLoaded();
    expect(service.channel, ReleaseChannelService.stable);
    expect(service.isBeta, isFalse);

    var notified = 0;
    service.addListener(() => notified++);

    await service.setBeta(true);
    expect(service.isBeta, isTrue);
    expect(notified, greaterThan(0));

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('release_channel_v1'), ReleaseChannelService.beta);

    await service.setBeta(false);
    expect(service.channel, ReleaseChannelService.stable);
  });
}
