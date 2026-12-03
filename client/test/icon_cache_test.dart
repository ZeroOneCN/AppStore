import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:appstore_client/services/icon_cache.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late Directory dir;
  const url = 'https://example.test/api/assets/icons/app-abc123def456.png';

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('icon_cache_test');
    IconCache.instance.overrideDirectory(dir);
  });

  tearDown(() async {
    if (await dir.exists()) await dir.delete(recursive: true);
  });

  test('磁盘命中后 invalidate 同时清掉内存与文件', () async {
    final name = md5.convert(utf8.encode(url)).toString();
    final file = File('${dir.path}/$name.img');
    await file.writeAsBytes(Uint8List.fromList([1, 2, 3]));

    final bytes = await IconCache.instance.load(url);
    expect(bytes, isNotNull);
    expect(IconCache.instance.peek(url), isNotNull);

    await IconCache.instance.invalidate(url);

    expect(IconCache.instance.peek(url), isNull);
    expect(await file.exists(), isFalse);
  });

  test('invalidate 不存在的地址时安全返回', () async {
    await IconCache.instance.invalidate('https://example.test/not-cached.png');
    expect(IconCache.instance.peek('https://example.test/not-cached.png'), isNull);
  });
}
