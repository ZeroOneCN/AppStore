import '../core/api_client.dart';
import '../core/api_exception.dart';
import 'models.dart';

/// 更新检查接口仓库。
class UpdateRepository {
  UpdateRepository._();

  /// 全局单例。
  static final UpdateRepository instance = UpdateRepository._();

  /// 按包名与已安装版本号检查更新。
  ///
  /// [channel] 为发布通道（stable / beta），[deviceId] 用于灰度分桶；
  /// 两者缺省时服务端按正式通道与「未命中灰度」处理。
  /// 应用不存在时接口仍返回 200 与 `hasUpdate=false`，由 [UpdateCheck.reason] 标记。
  Future<UpdateCheck> check(
    String packageName,
    int versionCode, {
    String? channel,
    String? deviceId,
  }) async {
    final data = await ApiClient.instance.getJson(
      '/api/update/check',
      query: {
        'packageName': packageName,
        'versionCode': '$versionCode',
        if (channel != null && channel.isNotEmpty) 'channel': channel,
        if (deviceId != null && deviceId.isNotEmpty) 'deviceId': deviceId,
      },
    );
    if (data is! Map<String, dynamic>) {
      throw const ApiException('更新检查返回格式异常');
    }
    return UpdateCheck.fromJson(data);
  }

  /// 一站式同步：上报本机已安装版本并批量取回更新结果。
  ///
  /// [selfPackage] 与 [selfVersionCode] 为商店自身版本，[installed] 为
  /// 本机已安装的仓库应用包名到版本号的映射。服务端会在同一次请求里写入
  /// 设备版本快照并推导安装/更新事件，因此无需再单独调用上报接口。
  Future<SyncResult> sync({
    required String deviceId,
    required String selfPackage,
    required int selfVersionCode,
    required Map<String, int> installed,
    String? deviceModel,
    String? deviceMac,
    String? osVersion,
    String? channel,
  }) async {
    final data = await ApiClient.instance.postJson('/api/client/sync', {
      'deviceId': deviceId,
      'self': {'packageName': selfPackage, 'versionCode': selfVersionCode},
      'installed': installed.entries
          .where((item) => item.key.isNotEmpty && item.value > 0)
          .map((item) => {'packageName': item.key, 'versionCode': item.value})
          .toList(),
      if (deviceModel != null && deviceModel.isNotEmpty) 'deviceModel': deviceModel,
      if (deviceMac != null && deviceMac.isNotEmpty) 'deviceMac': deviceMac,
      if (osVersion != null && osVersion.isNotEmpty) 'osVersion': osVersion,
      if (channel != null && channel.isNotEmpty) 'channel': channel,
    });
    if (data is! Map<String, dynamic>) {
      throw const ApiException('同步接口返回格式异常');
    }
    return SyncResult.fromJson(data);
  }
}
