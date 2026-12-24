precision highp float;
precision highp sampler2D;

uniform sampler2D splatData; // four texels a splat
uniform sampler2D partData;  // five texels a part: matrix columns, then colour and skin weight
uniform float sweep, land, landTurn, raw, time;

attribute float splatIndex;

varying vec2 vCorner;
varying vec4 vColor;

vec4 fetchSplat(int splat, int texel) {
  int i = splat * 4 + texel;
  return texelFetch(splatData, ivec2(i % DATA_WIDTH, i / DATA_WIDTH), 0);
}

void main() {
  int splat = int(splatIndex + .5);
  vec4 positionPart = fetchSplat(splat, 0);
  vec4 tangentSize = fetchSplat(splat, 1);
  vec4 normalSize = fetchSplat(splat, 2);
  vec4 colorRandom = fetchSplat(splat, 3);

  vec3 p = positionPart.xyz;
  vec3 tangent = tangentSize.xyz;
  vec3 normal_ = normalSize.xyz;
  vec3 color = colorRandom.rgb;
  float random = colorRandom.a;
  float scale = 1.;
  bool onCrow = positionPart.w >= 0.;
  vCorner = position.xy * 2.6;

  if (onCrow) {
    int part = int(positionPart.w + .5);
    mat4 m = mat4(
      texelFetch(partData, ivec2(0, part), 0),
      texelFetch(partData, ivec2(1, part), 0),
      texelFetch(partData, ivec2(2, part), 0),
      texelFetch(partData, ivec2(3, part), 0)
    );
    vec4 partColor = texelFetch(partData, ivec2(4, part), 0); // a: 1 for unpainted skin
    p = (m * vec4(p, 1.)).xyz;
    tangent = mat3(m) * tangent;
    normal_ = normalize(mat3(m) * normal_);

    vec3 view = normalize(cameraPosition - p);
    if (dot(normal_, view) < 0.) normal_ = -normal_;

    // simple lighting, with a blue-to-violet film standing in for iridescence
    float fresnel = 1. - max(dot(normal_, view), 0.);
    float diffuse = max(dot(normal_, normalize(vec3(.4, .8, .5))), 0.);
    float specular = pow(max(dot(normal_, normalize(normalize(vec3(-.3, .75, .6)) + view)), 0.), 18.);
    vec3 film = mix(vec3(.004, .045, .075), vec3(.06, .018, .12), smoothstep(.15, .8, fresnel));
    color = partColor.rgb * (.35 + 1.1 * diffuse) * colorRandom.rgb
      + partColor.a * film * (.35 + diffuse) * colorRandom.rgb
      + vec3(.75, .85, 1.) * specular * mix(.75, .3 * colorRandom.r, partColor.a);

    // new splats drop in from just off the surface as the sweep passes
    scale = smoothstep(0., .35, sweep - p.x + .3 * (random - .5));
    p += normal_ * (1. - scale) * .5 + vec3(0., .25 * (1. - scale), 0.);
    p += normal_ * .012 * sin(time * 1.4 + random * 40.);
  } else {
    // the landscape gathers from the middle outward
    float radius = length(p.xz) / 3.7;
    scale = smoothstep(0., 1., clamp(land * 2.1 - radius * .75 - random * .35, 0., 1.));
    p += (1. - scale) * vec3(sin(random * 90.) * 2., 1.5 + random * 3., cos(random * 70.) * 2.);
    // wind: only upright splats, and not the waymarker
    p.x += .018 * sin(time * 1.1 + p.x * 2. + p.z)
      * smoothstep(-2.95, -2., p.y)
      * step(.001, abs(tangent.y))
      * step(1., abs(p.x) + abs(p.z) * .5);

    // turn the whole scene about the waymarker, before lighting so the sun stays put
    float c = cos(landTurn), s = sin(landTurn);
    mat3 turn = mat3(c, 0., -s, 0., 1., 0., s, 0., c);
    p = turn * p;
    tangent = turn * tangent;
    normal_ = turn * normal_;
    color *= .72 + .62 * max(dot(normalize(normal_), normalize(vec3(.35, .8, .5))), 0.);
  }

  scale *= mix(1., .62, raw);
  p += tangent * vCorner.x * tangentSize.w * scale;
  p += normalize(cross(normal_, tangent)) * vCorner.y * normalSize.w * scale * (onCrow ? length(tangent) : 1.);

  bool visible = scale > .001;
  vColor = vec4(color, 1.);
  gl_Position = visible ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(2., 2., 2., 1.);
}
