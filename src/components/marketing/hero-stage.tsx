import { SpikeMark } from "./spike-mark";

/**
 * 首屏宽幅产品舞台：左侧客户端更新列表预览，右侧更新检查接口响应。
 * 属于纯装饰性产品示意（aria-hidden），不承载真实应用数据；
 * 真实下载入口与统计由页面数据区负责。
 * @param props.siteName 站点名称，仅用于舞台标题
 * @returns 深色舞台结构
 */
export function HeroStage({ siteName }: { siteName: string }) {
  return (
    <div className="mk-hero__stage">
      <div className="mk-stage-wrap">
        <div className="mk-stage" aria-hidden="true">
          <div className="mk-stage__bar">
            <span className="mk-stage__dots">
              <i />
              <i />
              <i />
            </span>
            <span className="mk-stage__url">apps.01iot.top</span>
            <span className="mk-stage__live">
              <i />
              已连接 · 3 个可用更新
            </span>
          </div>

          <div className="mk-stage__body">
            <div className="mk-stage__product">
              <div className="mk-stage__product-head">
                <div className="mk-stage__product-title">
                  <SpikeMark className="mk-spike" />
                  <b>{siteName}</b>
                  <span className="mk-stage__badge">3 个更新</span>
                </div>
                <div className="mk-stage__tabs">
                  <span className="on">更新</span>
                  <span>排行</span>
                  <span>分类</span>
                  <span>我的</span>
                </div>
              </div>

              <div className="mk-stage__apps">
                <div className="mk-appc">
                  <span className="mk-appc__icon">仓</span>
                  <div className="mk-appc__meta">
                    <b>{siteName}</b>
                    <span>1.7.0 · 18.8 MB</span>
                  </div>
                  <span className="mk-appc__btn">更新</span>
                </div>
                <div className="mk-appc">
                  <span className="mk-appc__icon c">记</span>
                  <div className="mk-appc__meta">
                    <b>笔记同步</b>
                    <span>2.3.1 · 12.4 MB</span>
                  </div>
                  <span className="mk-appc__btn">更新</span>
                </div>
                <div className="mk-appc">
                  <span className="mk-appc__icon t">作</span>
                  <div className="mk-appc__meta">
                    <b>作品集</b>
                    <span>1.4.0 · 9.6 MB</span>
                  </div>
                  <span className="mk-appc__btn">更新</span>
                </div>
                <div className="mk-appc">
                  <span className="mk-appc__icon d">钥</span>
                  <div className="mk-appc__meta">
                    <b>密钥管理</b>
                    <span>0.9.2 · 已是最新</span>
                  </div>
                  <span className="mk-appc__btn muted">打开</span>
                </div>
                <div className="mk-appc">
                  <span className="mk-appc__icon p">相</span>
                  <div className="mk-appc__meta">
                    <b>相册备份</b>
                    <span>2.1.0 · 24.6 MB</span>
                  </div>
                  <span className="mk-appc__btn">更新</span>
                </div>
                <div className="mk-appc">
                  <span className="mk-appc__icon s">历</span>
                  <div className="mk-appc__meta">
                    <b>日程</b>
                    <span>3.0.4 · 已是最新</span>
                  </div>
                  <span className="mk-appc__btn muted">打开</span>
                </div>
              </div>

              <div className="mk-stage__queue">
                <span className="mk-stage__queue-label">正在更新</span>
                <b>{siteName}</b>
                <span className="mk-stage__queue-track">
                  <i />
                </span>
                <span className="mk-stage__queue-pct">62%</span>
              </div>

              <div className="mk-stage__product-foot">
                <span>
                  <i className="mk-stage__dot" />
                  3,906 台设备在线
                </span>
                <span>最近同步 2 分钟前</span>
              </div>
            </div>

            <div className="mk-stage__code">
              <div className="mk-stage__code-head">
                <span className="mk-stage__verb">GET</span>
                <code>/api/update/check</code>
                <span className="mk-stage__ok">200 OK</span>
              </div>
              <pre>
                {"{\n"}
                {'  '}
                <span className="k">&quot;hasUpdate&quot;</span>
                {": "}
                <span className="n">true</span>
                {",\n  "}
                <span className="k">&quot;appName&quot;</span>
                {": "}
                <span className="s">&quot;{siteName}&quot;</span>
                {",\n  "}
                <span className="k">&quot;versionName&quot;</span>
                {": "}
                <span className="s">&quot;1.7.0&quot;</span>
                {",\n  "}
                <span className="k">&quot;versionCode&quot;</span>
                {": "}
                <span className="n">17</span>
                {",\n  "}
                <span className="k">&quot;force&quot;</span>
                {": "}
                <span className="n">false</span>
                {",\n  "}
                <span className="k">&quot;size&quot;</span>
                {": "}
                <span className="n">18874368</span>
                {",\n  "}
                <span className="k">&quot;sha256&quot;</span>
                {": "}
                <span className="s">&quot;9f2c…a41d&quot;</span>
                {",\n  "}
                <span className="k">&quot;changelog&quot;</span>
                {": "}
                <span className="s">&quot;修复同步…&quot;</span>
                {",\n  "}
                <span className="k">&quot;downloadUrl&quot;</span>
                {": "}
                <span className="s">&quot;https://…&quot;</span>
                {"\n}"}
              </pre>
              <div className="mk-stage__code-foot">
                <span>128 ms · 下载地址 30 分钟有效</span>
                <span className="mk-stage__json">application/json</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
