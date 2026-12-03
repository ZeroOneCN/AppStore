#version 460 core
#include <flutter/runtime_effect.glsl>

// 背景输入：ImageFilter.shader 会把上游图层绑定到第一个 sampler
uniform sampler2D uTexture;
// 输入图层尺寸，单位物理像素
uniform vec2 uSize;
// 圆角半径，物理像素
uniform float uRadius;
// 边缘折射位移强度，物理像素
uniform float uRefract;
// 折射影响带宽，物理像素
uniform float uBand;
// 模糊半径，物理像素
uniform float uBlur;
// 饱和度增益
uniform float uSaturation;

out vec4 fragColor;

// 圆角矩形的有向距离场，内部为负
float sdRoundRect(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + vec2(radius);
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2(0.0))) - radius;
}

// 13 点近似高斯：中心 + 内圈 8 + 外圈 4，避免依赖宿主滤镜链
vec3 gaussBlur(vec2 frag) {
  vec2 uv = frag / uSize;
  vec3 acc = texture(uTexture, uv).rgb * 0.22;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982;
    vec2 offset = vec2(cos(a), sin(a)) * uBlur;
    acc += texture(uTexture, (frag + offset) / uSize).rgb * 0.08;
  }
  for (int j = 0; j < 4; j++) {
    float a = float(j) * 1.5707963 + 0.7853982;
    vec2 offset = vec2(cos(a), sin(a)) * uBlur * 1.9;
    acc += texture(uTexture, (frag + offset) / uSize).rgb * 0.03;
  }
  return acc;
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

  // 模糊在 shader 内完成：整条滤镜链只剩这一层，圆角外由 mask 保证透明
  vec3 blurred = gaussBlur(frag - toward);
  // 轻微色散：红通道多折一点、蓝通道少折一点
  float rEdge = texture(uTexture, (frag - toward * 1.18) / uSize).r;
  float bEdge = texture(uTexture, (frag - toward * 0.86) / uSize).b;
  vec3 col = mix(blurred, vec3(rEdge, blurred.g, bEdge), 0.35);

  // 饱和度与亮度接近 CSS 的 saturate(190%) brightness(1.05)
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSaturation) * 1.03;

  // 圆角外输出全透明，即使宿主跳过裁剪也不会露出四个矩形角
  float mask = 1.0 - smoothstep(-1.0, 1.0, d);
  fragColor = vec4(col * mask, mask);
}
