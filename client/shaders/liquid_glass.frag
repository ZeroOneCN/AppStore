#version 460 core
#include <flutter/runtime_effect.glsl>

// 背景输入：ImageFilter.shader 会把上游滤镜结果绑定到第一个 sampler
uniform sampler2D uTexture;
// 输入图层尺寸，单位物理像素
uniform vec2 uSize;
// 圆角半径，物理像素
uniform float uRadius;
// 边缘折射位移强度，物理像素
uniform float uRefract;
// 折射影响带宽，物理像素
uniform float uBand;

out vec4 fragColor;

// 圆角矩形的有向距离场，内部为负
float sdRoundRect(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + vec2(radius);
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2(0.0))) - radius;
}

void main() {
  vec2 frag = FlutterFragCoord().xy;
  vec2 halfSize = uSize * 0.5;
  vec2 p = frag - halfSize;

  float d = sdRoundRect(p, halfSize, uRadius);
  // SDF 梯度近似边缘法线，指向玻璃外侧
  float gx = sdRoundRect(p + vec2(1.0, 0.0), halfSize, uRadius) - d;
  float gy = sdRoundRect(p + vec2(0.0, 1.0), halfSize, uRadius) - d;
  vec2 normal = normalize(vec2(gx, gy) + vec2(1e-6));

  // 越贴近内边缘折射越强，向里 uBand 像素衰减到 0
  float band = 1.0 - smoothstep(0.0, uBand, max(-d, 0.0));
  vec2 toward = normal * uRefract * band;

  // 主体采样
  vec3 center = texture(uTexture, (frag - toward) / uSize).rgb;
  // 轻微色散：红通道多折一点、蓝通道少折一点，边缘出现冷色偏折
  vec3 dispersed = vec3(
    texture(uTexture, (frag - toward * 1.18) / uSize).r,
    center.g,
    texture(uTexture, (frag - toward * 0.86) / uSize).b
  );

  // 圆角外输出透明：Impeller 在滚动中偶发跳过 backdrop 圆角裁剪，
  // 靠 mask 保证任何情况下都不会露出矩形亮块
  float mask = 1.0 - smoothstep(-1.0, 1.0, d);
  fragColor = vec4(dispersed * mask, mask);
}
