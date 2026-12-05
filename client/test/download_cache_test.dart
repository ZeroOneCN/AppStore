import 'dart:io';

import 'package:appstore_client/services/download_service.dart';
import 'package:flutter_test/flutter_test.dart';

/// 在临时目录里造一个安装包文件，并指定修改时间。
Future<File> makeApk(Directory dir, String name, int bytes, int minutesAgo) async {
  final file = File('${dir.path}/$name');
  await file.writeAsBytes(List<int>.filled(bytes, 0));
  final stamp = DateTime.now().subtract(Duration(minutes: minutesAgo));
  await file.setLastModified(stamp);
  return file;
}

void main() {
  late Directory dir;

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('store_cache_test');
  });

  tearDown(() async {
    if (await dir.exists()) await dir.delete(recursive: true);
  });

  test('只保留最近 keep 个安装包，其余按时间从旧到新删除', () async {
    final old = await makeApk(dir, 'a-1.apk', 1000, 40);
    final mid = await makeApk(dir, 'b-2.apk', 1000, 30);
    final recent = await makeApk(dir, 'c-3.apk', 1000, 10);
    final newest = await makeApk(dir, 'd-4.apk', 1000, 1);

    final freed = await DownloadService.instance.pruneCache(
      keep: 2,
      maxBytes: 10 * 1024 * 1024,
      dir: dir,
    );

    expect(freed, 2000);
    expect(await old.exists(), isFalse);
    expect(await mid.exists(), isFalse);
    expect(await recent.exists(), isTrue);
    expect(await newest.exists(), isTrue);
  });

  test('keepKey 指向的包无论多旧都保留', () async {
    final keep = await makeApk(dir, 'keep-1.apk', 500, 90);
    final other = await makeApk(dir, 'other-2.apk', 500, 5);

    final freed = await DownloadService.instance.pruneCache(
      keepKey: 'keep-1',
      keep: 0,
      maxBytes: 10 * 1024 * 1024,
      dir: dir,
    );

    expect(freed, 500);
    expect(await keep.exists(), isTrue);
    expect(await other.exists(), isFalse);
  });

  test('总量超过上限时继续删到阈值以下', () async {
    await makeApk(dir, 'a.apk', 2 * 1024 * 1024, 40);
    await makeApk(dir, 'b.apk', 2 * 1024 * 1024, 30);
    final newest = await makeApk(dir, 'c.apk', 2 * 1024 * 1024, 10);

    final freed = await DownloadService.instance.pruneCache(
      keep: 99,
      maxBytes: 3 * 1024 * 1024,
      dir: dir,
    );

    expect(freed, greaterThanOrEqualTo(4 * 1024 * 1024 - 1));
    expect(await newest.exists(), isTrue);
    expect(await DownloadService.instance.cacheSize(dir: dir), lessThanOrEqualTo(3 * 1024 * 1024));
  });

  test('非下载产物不会被清理，但计入目录占用', () async {
    final note = File('${dir.path}/note.txt');
    await note.writeAsString('keep me');
    await makeApk(dir, 'a.apk', 100, 40);
    await makeApk(dir, 'b.apk', 100, 30);

    await DownloadService.instance.pruneCache(keep: 0, dir: dir);

    expect(await note.exists(), isTrue);
    // 目录统计与文件管理器一致：note.txt 的 7 字节仍占用空间
    expect(await DownloadService.instance.cacheSize(dir: dir), 7);
  });

  test('清理安装包时同步删除完成标记', () async {
    final apk = await makeApk(dir, 'done-1.apk', 300, 10);
    final marker = File('${dir.path}/done-1.ok');
    await marker.writeAsString('1');

    final freed = await DownloadService.instance.pruneCache(keep: 0, dir: dir);

    expect(freed, 301);
    expect(await apk.exists(), isFalse);
    expect(await marker.exists(), isFalse);
  });

  test('增量补丁临时文件随安装包一起清理，并计入缓存占用', () async {
    final kept = await makeApk(dir, 'keep-3.apk', 600, 1);
    await makeApk(dir, 'old-2.apk', 400, 30);
    final patch = await makeApk(dir, 'patch-keep-3-2.patch', 150, 1);

    expect(
      await DownloadService.instance.cacheSize(dir: dir),
      1150,
    );

    final freed = await DownloadService.instance.pruneCache(
      keepKey: 'keep-3',
      keep: 0,
      dir: dir,
    );

    expect(freed, 550);
    expect(await kept.exists(), isTrue);
    expect(await patch.exists(), isFalse);
    expect(await DownloadService.instance.cacheSize(dir: dir), 600);
  });

  test('目录不存在时安全返回 0', () async {
    final missing = Directory('${dir.path}/nope');
    expect(
      await DownloadService.instance.pruneCache(keep: 0, dir: missing),
      0,
    );
  });
}
