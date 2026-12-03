import 'package:appstore_client/services/install_task_service.dart';
import 'package:appstore_client/ui/widgets/inline_install.dart';
import 'package:flutter_test/flutter_test.dart';

/// 构造指定阶段的任务快照。
InstallTask buildTask({
  InstallPhase phase = InstallPhase.downloading,
  int received = 0,
  int total = 100,
  bool incremental = false,
  bool resumed = false,
}) {
  return InstallTask(
    key: 'com.demo.app',
    name: '演示应用',
    phase: phase,
    received: received,
    total: total,
    incremental: incremental,
    resumed: resumed,
  );
}

void main() {
  test('空闲时按钮显示原本文案', () {
    expect(installTaskLabel(null, '获取'), '获取');
    expect(installTaskDetailLabel(null, '安装'), '安装');
  });

  test('下载阶段按钮显示百分比', () {
    final task = buildTask(received: 42, total: 100);
    expect(installTaskLabel(task, '获取'), '42%');
    expect(installTaskDetailLabel(task, '安装'), '下载中 42%');
  });

  test('总量未知时退化为阶段文案', () {
    final task = buildTask(total: 0);
    expect(installTaskLabel(task, '获取'), '下载中');
  });

  test('增量与续传在详情页文案里区分', () {
    expect(
      installTaskDetailLabel(
        buildTask(received: 10, total: 100, incremental: true),
        '更新',
      ),
      '增量更新 10%',
    );
    expect(
      installTaskDetailLabel(
        buildTask(received: 10, total: 100, resumed: true),
        '更新',
      ),
      '继续下载 10%',
    );
  });

  test('排队中的任务显示排队并不可点', () {
    final queued = buildTask(phase: InstallPhase.queued);
    expect(installTaskLabel(queued, '更新'), '排队中');
    expect(installTaskDetailLabel(queued, '更新'), '排队中');
    expect(installTapAction(queued, 'com.demo.app', () {}), isNull);
    expect(queued.pending, isTrue);
    expect(queued.busy, isFalse);
  });

  test('授权、失败与完成各有独立文案', () {
    expect(
      installTaskLabel(buildTask(phase: InstallPhase.needPermission), '获取'),
      '去授权',
    );
    expect(
      installTaskLabel(buildTask(phase: InstallPhase.failed), '获取'),
      '重试',
    );
    expect(
      installTaskLabel(buildTask(phase: InstallPhase.done), '获取'),
      '已下载',
    );
  });

  test('进行中不可重复点击，失败与缺权限各自可点', () {
    const key = 'com.demo.app';
    void idle() {}

    expect(
      installTapAction(buildTask(phase: InstallPhase.downloading), key, idle),
      isNull,
    );
    expect(
      installTapAction(buildTask(phase: InstallPhase.installing), key, idle),
      isNull,
    );
    expect(
      installTapAction(buildTask(phase: InstallPhase.needPermission), key, idle),
      isNotNull,
    );
    expect(
      installTapAction(buildTask(phase: InstallPhase.failed), key, idle),
      isNotNull,
    );
    expect(installTapAction(null, key, idle), idle);
  });
}
