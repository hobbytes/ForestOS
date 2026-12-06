// fo-shader
// name: Дождь
// name_en: Rain
// order: 80
// preview: background:repeating-linear-gradient(105deg, rgba(174,209,231,.15) 0 1px, transparent 1px 14px), radial-gradient(ellipse at 70% 80%, #354a54 0%, #14252f 38%, #080f18 85%);
//
// Cinematic rain behind wet glass. All dimensions are relative to screen height.
































const float RN_RAIN = 0.5; // rain brightness
const float RN_GLASS = 0.85; // glass effect; 0.0 disables it
const float RN_WIND = 0.1; // mean slope; positive = down-right
const float RN_SPEED = 0.1; // animation speed
































float rnHash(vec2 p){
p = fract(p * vec2(0.1031, 0.11369));
p += dot(p, p.yx + 19.19);
return fract((p.x + p.y) * p.x);
}
































float rnNoise(vec2 p){
vec2 i = floor(p), g = fract(p);
g = g*g*(3.0-2.0*g);
return mix(mix(rnHash(i), rnHash(i+vec2(1.0,0.0)), g.x),
mix(rnHash(i+vec2(0.0,1.0)), rnHash(i+1.0), g.x), g.y);
}
































// Soft, deliberately defocused lights in the distance.
vec3 rnScene(vec2 uv, float aspect){
float y = clamp(uv.y, 0.0, 1.0);
vec3 c = mix(vec3(0.075,0.115,0.145), vec3(0.016,0.029,0.050), y);
float cloud = rnNoise(uv*vec2(2.2,3.8))*0.65 + rnNoise(uv*7.0)*0.35;
c += vec3(0.021,0.030,0.039)*cloud;
vec2 d = uv - vec2(aspect*0.75,0.29);
c += vec3(0.035,0.064,0.075)*exp(-dot(d,d)*5.5);
float horizon = 0.16 + 0.045*rnNoise(vec2(uv.x*5.0,2.0))
+ 0.018*rnNoise(vec2(uv.x*16.0,7.0));
c = mix(c,vec3(0.012,0.024,0.032),0.70*(1.0-smoothstep(horizon-0.09,horizon+0.12,y)));
// Sparse bokeh; no sharp silhouettes competing with desktop icons.
for(int i=0;i<9;i++){
float k = float(i);
vec2 s = vec2(k+31.0,67.0);
vec2 pos = vec2(aspect*(k+rnHash(s))/9.0,0.07+0.24*rnHash(s+4.0));
float radius = mix(0.015,0.060,rnHash(s+11.0));
float r = length(uv-pos)/radius;
float light = 0.60*(1.0-smoothstep(0.25,1.25,r)) + 0.40*exp(-r*r*0.65);
vec3 tint = mix(vec3(0.17,0.36,0.43),vec3(0.49,0.28,0.12),rnHash(s+19.0));
c += tint*light*mix(0.12,0.38,rnHash(s+23.0));
}
return c;
}
































// Moving streaks. Per-column speed is stable across cell boundaries.
// A streak fits entirely in its cell and is tapered toward its upper tail.
float rnRain(vec2 uv,float t,vec2 spacing,float speed,float wind,
float width,float density,float seed){
float x = (uv.x+wind*uv.y)/spacing.x;
float lane = floor(x);
float v = speed*mix(0.70,1.30,rnHash(vec2(lane,seed)));
float yy = (uv.y+t*v)/spacing.y;
vec2 id = vec2(lane,floor(yy));
vec2 s = id+vec2(seed,seed*1.71);
if(rnHash(s+3.0)>density) return 0.0;
float center = mix(0.18,0.82,rnHash(s+7.0));
float head = mix(0.12,0.35,rnHash(s+13.0));
float len = mix(0.20,0.57,rnHash(s+17.0));
float dy = fract(yy)-head;
float tail = clamp(dy/len,0.0,1.0);
float w = width*mix(0.65,1.35,rnHash(s+21.0))*mix(1.0,0.18,tail);
float dx = abs(fract(x)-center)*spacing.x;
float aa = 0.00055;
float across = 1.0-smoothstep(max(0.0,w-aa),w+aa,dx);
float along = smoothstep(-0.027,0.042,dy)*(1.0-smoothstep(0.05,1.0,tail));
return across*along*mix(0.35,1.0,rnHash(s+29.0));
}
































// A small stationary bead on the window: lens distortion and two soft rims.
void rnBeads(vec2 uv,inout vec2 bend,inout float shine,inout float shade){
vec2 cell = vec2(0.077,0.092);
vec2 id = floor(uv/cell);
if(rnHash(id+71.0)>0.26) return;
vec2 center = (id+vec2(mix(0.24,0.76,rnHash(id+13.0)),
mix(0.24,0.76,rnHash(id+27.0))))*cell;
float radius = mix(0.0025,0.0075,rnHash(id+39.0));
vec2 d = (uv-center)/vec2(radius,radius*1.20);
float r = length(d);
float mask = 1.0-smoothstep(0.70,1.10,r);
float rim = smoothstep(0.65,0.88,r)*(1.0-smoothstep(0.91,1.15,r));
bend -= d*mask*radius*2.7;
shine += rim*clamp(0.22+0.65*(d.y-d.x),0.0,1.0)*0.28;
shade += rim*clamp(0.3-0.7*d.y,0.0,1.0)*0.24;
}
































// Large moving drops. Each lane follows a gently winding wet trail.
void rnDrops(vec2 uv,float t,inout vec2 bend,inout float shine,inout float shade){
float spacing = 0.145;
float lane = floor(uv.x/spacing);
vec2 s = vec2(lane,93.0);
if(rnHash(s+3.0)>0.73) return;
float phase = rnHash(s+9.0);
float speed = mix(0.048,0.120,rnHash(s+17.0));
float cycle = t*speed+phase;
// The reset occurs well beyond the screen, including the whole trail.
float y = 1.22-1.62*fract(cycle);
float x0 = (lane+mix(0.30,0.70,rnHash(s+27.0)))*spacing;
float wave = rnHash(s+31.0)*6.2831853;
float x = x0+0.010*sin(uv.y*8.0+wave)+0.004*sin(uv.y*21.0+wave);
float radius = mix(0.008,0.014,rnHash(s+41.0));
float dy = uv.y-y;
// Broader lower body and narrower upper neck.
float taper = mix(1.10,0.65,smoothstep(-radius,radius*1.6,dy));
vec2 d = vec2((uv.x-x)/(radius*taper),dy/(radius*1.6));
float r = length(d);
float mask = 1.0-smoothstep(0.70,1.09,r);
float rim = smoothstep(0.65,0.89,r)*(1.0-smoothstep(0.91,1.14,r));
bend -= d*mask*radius*3.1;
shine += rim*clamp(0.20+0.78*(d.y-d.x*0.65),0.0,1.0)*0.57;
shade += rim*clamp(0.25-d.y*0.70,0.0,1.0)*0.42;
float trail = smoothstep(radius*0.5,radius*2.2,dy)
*(1.0-smoothstep(0.06,0.27,dy));
float tw = mix(radius*0.39,radius*0.12,smoothstep(0.0,0.27,dy));
float tx = (uv.x-x)/max(tw,0.001);
float wet = (1.0-smoothstep(0.25,1.2,abs(tx)))*trail;
bend.x -= tx*wet*tw*1.8;
shine += wet*0.045;
shade += wet*0.13;
}
































void mainImage(out vec4 fragColor, in vec2 fragCoord){
vec2 f = foF(fragCoord);
vec2 ext = foExt();
float aspect = ext.x/max(ext.y,0.0001);
vec2 uv = vec2(f.x*aspect,f.y);
float t = uTime*RN_SPEED;
float wind = RN_WIND+0.035*sin(t*0.22)+0.015*sin(t*0.61);
































vec2 bend = vec2(0.0);
float shine = 0.0, shade = 0.0;
if(RN_GLASS>0.0){
rnBeads(uv,bend,shine,shade);
rnDrops(uv,t,bend,shine,shade);
}
vec2 lens = uv+bend*RN_GLASS;
vec3 col = rnScene(lens,aspect);
































float farRain = rnRain(lens,t,vec2(0.020,0.150),0.52,wind*0.7,0.00065,0.55,17.0);
float midRain = rnRain(lens,t,vec2(0.036,0.230),0.84,wind,0.00100,0.56,43.0);
float nearRain = rnRain(lens,t,vec2(0.065,0.350),1.25,wind*1.18,0.00165,0.43,79.0);
col += RN_RAIN*(farRain*vec3(0.065,0.090,0.115)
+ midRain*vec3(0.135,0.170,0.205)
+ nearRain*vec3(0.22,0.27,0.32));
































col *= 1.0-clamp(shade*RN_GLASS,0.0,0.65);
col += vec3(0.55,0.70,0.82)*shine*RN_GLASS*0.72;
vec2 v = (f-0.5)*vec2(1.05,0.85);
col *= 1.0-0.42*dot(v,v);
// Subtle static dithering to hide gradient banding.
col += (rnHash(floor(fragCoord)+113.0)-0.5)*0.005;
fragColor = vec4(clamp(col,0.0,1.0),1.0);
}































































