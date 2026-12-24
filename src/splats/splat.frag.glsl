uniform float raw;

varying vec2 vCorner;
varying vec4 vColor;

void main() {
  float r = dot(vCorner, vCorner);
  vec3 color = vColor.rgb;
  float alpha;
  if (raw > .5) { // solid discs with a dark outline
    if (r > 2.6) discard;
    alpha = 1.;
    color = r > 1.7 ? color * .35 : color * 1.5 + .03;
  } else {
    alpha = exp(-.5 * r) * .96;
    if (alpha < .035) discard;
  }
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}
