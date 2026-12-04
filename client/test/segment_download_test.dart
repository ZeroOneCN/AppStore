import 'dart:io';
import 'dart:typed_data';

import 'package:appstore_client/core/app_config.dart';
import 'package:appstore_client/services/download_service.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';

/// 构造固定内容的安装包数据，便于逐字节比对下载结果。
///
/// [size] 为字节数，返回确定性填充的数据，保证每次运行摘要一致。
Uint8List buildPayload(int size) {
  final bytes = Uint8List(size);
  for (var i = 0; i < size; i++) {
    bytes[i] = (i * 31 + 7) % 256;
  }
  return bytes;
}

void main() {
  group('planSegments', () {
    test('按总大小均分且首尾相接、无重叠', () {
      const tuning = DownloadTuning(segments: 4, minSegmentBytes: 100);
      final plan = DownloadService.planSegments(1003, tuning)!;

      expect(plan.length, 4);
      expect(plan.first.start, 0);
      expect(plan.last.end, 1002);
      var covered = 0;
      for (var i = 0; i < plan.length; i++) {
        expect(plan[i].index, i);
        if (i > 0) expect(plan[i].start, plan[i - 1].end + 1);
        covered += plan[i].end - plan[i].start + 1;
      }
      expect(covered, 1003);
    });

    test('文件小于最小分片时不分段', () {
      const tuning = DownloadTuning(
        segments: 4,
        minSegmentBytes: 2 * 1024 * 1024,
      );
      expect(DownloadService.planSegments(1024, tuning), isNull);
      expect(DownloadService.planSegments(0, tuning), isNull);
    });

    test('只允许一段时不分段', () {
      const tuning = DownloadTuning(segments: 1, minSegmentBytes: 1);
      expect(DownloadService.planSegments(10 * 1024 * 1024, tuning), isNull);
    });
  });

  group('分段并发下载', () {
    late HttpServer server;
    late Directory dir;

    final payload = buildPayload(3 * 1024 * 1024 + 123);
    final digest = sha256.convert(payload).toString();

    var ignoreRange = false;
    var rangeRequests = 0;

    /// 处理下载请求：默认按 `Range` 返回 206 分片，[ignoreRange] 为真时返回整包。
    Future<void> handleRequest(HttpRequest request) async {
      final response = request.response;
      final range = request.headers.value('Range');
      if (range == null || ignoreRange) {
        response.statusCode = 200;
        response.headers.set('Accept-Ranges', 'bytes');
        response.contentLength = payload.length;
        response.add(payload);
      } else {
        rangeRequests++;
        final match = RegExp(r'bytes=(\d+)-(\d*)').firstMatch(range)!;
        final start = int.parse(match.group(1)!);
        final end = match.group(2)!.isEmpty
            ? payload.length - 1
            : int.parse(match.group(2)!);
        response.statusCode = 206;
        response.headers
            .set('Content-Range', 'bytes $start-$end/${payload.length}');
        response.contentLength = end - start + 1;
        response.add(payload.sublist(start, end + 1));
      }
      await response.close();
    }

    setUp(() async {
      dir = await Directory.systemTemp.createTemp('store_segment');
      ignoreRange = false;
      rangeRequests = 0;
      server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      await AppConfig.instance.save('http://127.0.0.1:${server.port}');
      server.listen(handleRequest);
    });

    tearDown(() async {
      await server.close(force: true);
      if (await dir.exists()) await dir.delete(recursive: true);
    });

    test('并发分片下载并合并，进度到达总量且分片被清理', () async {
      var lastReceived = 0;
      var lastTotal = 0;

      final file = await DownloadService.instance.download(
        url: '/api/download/demo',
        fileKey: 'demo-1',
        expectedSize: payload.length,
        expectedSha256: digest,
        tuning: const DownloadTuning(
          segments: 4,
          minSegmentBytes: 512 * 1024,
        ),
        dir: dir,
        onProgress: (received, total) {
          lastReceived = received;
          lastTotal = total;
        },
      );

      expect(await file.readAsBytes(), payload);
      expect(lastReceived, payload.length);
      expect(lastTotal, payload.length);
      expect(rangeRequests, greaterThanOrEqualTo(4));

      final leftovers = dir.listSync().where(
        (entity) =>
            entity.path.contains('.part') ||
            entity.path.endsWith('.segments.json'),
      );
      expect(leftovers, isEmpty);
    });

    test('服务端忽略 Range 时回退单连接下载', () async {
      ignoreRange = true;

      final file = await DownloadService.instance.download(
        url: '/api/download/demo',
        fileKey: 'demo-2',
        expectedSize: payload.length,
        expectedSha256: digest,
        tuning: const DownloadTuning(
          segments: 4,
          minSegmentBytes: 512 * 1024,
        ),
        dir: dir,
        onProgress: (_, _) {},
      );

      expect(await file.readAsBytes(), payload);
      expect(rangeRequests, 0);
    });
  });
}
