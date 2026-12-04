import 'package:appstore_client/services/install_failure.dart';
import 'package:appstore_client/services/source_capabilities.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('能力表按固定优先级排序，并始终保留系统安装回退', () {
    final order = InstallerBackendSelector.resolve([
      'standard',
      'dhizuku',
      'shizuku',
    ]);

    expect(order, [
      InstallerBackend.shizuku,
      InstallerBackend.dhizuku,
      InstallerBackend.standard,
    ]);

    final fallback = InstallerBackendSelector.resolve(const []);
    expect(fallback, [InstallerBackend.standard]);
  });

  test('原生错误码映射到固定失败码', () {
    expect(
      InstallFailure.parseCode('UNKNOWN_SOURCES_PERMISSION'),
      InstallFailureCode.unknownSourcesPermission,
    );
    expect(
      InstallFailure.parseCode('SHIZUKU_PERMISSION_DENIED'),
      InstallFailureCode.shizukuPermissionDenied,
    );
    expect(
      InstallFailure.parseCode('INVALID_PATH'),
      InstallFailureCode.storage,
    );
    expect(
      InstallFailure.parseCode('SOMETHING_NEW'),
      InstallFailureCode.unknown,
    );
  });

  test('只有后端不可用的失败才值得换下一个后端重试', () {
    const shizuku = InstallFailure(InstallFailureCode.shizukuPermissionDenied);
    const storage = InstallFailure(InstallFailureCode.storage);

    expect(shizuku.retryableOnOtherBackend, isTrue);
    expect(storage.retryableOnOtherBackend, isFalse);
  });

  test('能力位按安装后端推导静默安装与回退状态', () {
    const withShizuku = SourceCapabilities(
      segmentedDownload: true,
      resumeDownload: true,
      incrementalPatch: true,
      sha256Verify: true,
      notifications: true,
      installBackends: [InstallerBackend.shizuku, InstallerBackend.standard],
    );
    const standardOnly = SourceCapabilities(
      segmentedDownload: true,
      resumeDownload: true,
      incrementalPatch: true,
      sha256Verify: true,
      notifications: true,
      installBackends: [InstallerBackend.standard],
    );

    expect(withShizuku.silentInstall, isTrue);
    expect(withShizuku.silentBackendLabel, 'Shizuku');
    expect(standardOnly.silentInstall, isFalse);
    expect(standardOnly.silentBackendLabel, isNull);
  });
}
