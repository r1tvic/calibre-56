// Studio, camera and lens: lighting, ambient occlusion, depth of field, bloom and the final grade.
import * as THREE from 'three';
const RAD = Math.PI / 180;

function studio(renderer) { // softboxes in a dark room; polished metal is mostly a picture of its room
  const s = new THREE.Scene(), box = (w, h, p, v, c = '#fff') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(v), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); s.add(m); };
  const room = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 p;void main(){float h=p.y*.5+.5;vec3 c=mix(vec3(.035,.032,.03),vec3(.26,.25,.245),smoothstep(.2,1.,h));c+=vec3(.25,.24,.23)*smoothstep(.35,1.,p.z);gl_FragColor=vec4(c,1.);}' })); s.add(room);
  box(26, 11, [-14, 26, 20], 9); box(7, 34, [-32, 4, 12], 6, '#fff3e6'); box(5, 30, [33, 2, 8], 5.5, '#eaf1ff'); box(30, 3, [0, -24, 20], 1.8, '#ffe8d2'); box(9, 4, [16, 14, 30], 8); box(3, 16, [-10, -4, 34], 3.2); box(12, 1.2, [6, -8, 34], 4); box(20, 20, [0, 10, -34], 1.4);
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0.012, 0.1, 200).texture; g.dispose(); return t;
}
const VS = 'varying vec2 uv_;void main(){uv_=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const Z = 'uniform float near,far;float lin(float d){float z=d*2.-1.;return 2.*near*far/(far+near-z*(far-near));}';

export class Stage {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setClearColor(0, 0);
    this.scene = new THREE.Scene(); this.scene.environment = studio(r); this.cam = new THREE.PerspectiveCamera(28, 1, 1, 900);
    const L = this.key = new THREE.DirectionalLight('#fff6ec', 2.6); L.castShadow = true; L.shadow.mapSize.set(2048, 2048); L.shadow.bias = -0.0004; L.shadow.normalBias = 0.04; L.shadow.radius = 5; this.scene.add(L, L.target);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(quad); this.quad = quad; this.qc = new THREE.Camera();
    const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false });
    this.ao = mat(`varying vec2 uv_;uniform sampler2D tD;uniform vec2 px,pr,off;uniform float rad;${Z}
      vec3 P(vec2 u){u=(floor(u/px*2.)+.5)*px*.5;float z=lin(texture2D(tD,u).r);return vec3((u*2.-1.+off)*pr*z,-z);}
      void main(){float d=texture2D(tD,uv_).r;if(d>=.9999){gl_FragColor=vec4(1.);return;}vec3 p=P(uv_);
        vec3 a=P(uv_+vec2(px.x,0.))-p,b=p-P(uv_-vec2(px.x,0.)),c=P(uv_+vec2(0.,px.y))-p,e=p-P(uv_-vec2(0.,px.y));
        vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(e.z)?c:e));
        float s=0.,ph=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.283,R=rad/(-p.z)/pr.y*.5;
        for(int i=0;i<14;i++){float k=(float(i)+.5)/14.,t=ph+float(i)*2.4;vec2 o=vec2(cos(t)*px.x/px.y,sin(t))*k*R;vec3 v=P(uv_+o)-p;float vv=dot(v,v),vn=dot(v,n),f=max(rad*rad-vv,0.);s+=f*f*f*max((vn-.012*rad)/(vv+.01*rad*rad),0.);}
        s*=5./(14.*pow(rad,5.));gl_FragColor=vec4(clamp(1.-s*1.35,0.,1.));}`, { tD: null, px: new THREE.Vector2(), pr: new THREE.Vector2(), off: new THREE.Vector2(), rad: 2.2, near: 1, far: 900 });
    this.blur = mat('varying vec2 uv_;uniform sampler2D t;uniform vec2 d;void main(){vec4 c=texture2D(t,uv_)*.1964;c+=(texture2D(t,uv_+d*1.41)+texture2D(t,uv_-d*1.41))*.2969;c+=(texture2D(t,uv_+d*3.29)+texture2D(t,uv_-d*3.29))*.0945;c+=(texture2D(t,uv_+d*5.18)+texture2D(t,uv_-d*5.18))*.0104;gl_FragColor=c;}', { t: null, d: new THREE.Vector2() });
    this.bright = mat('varying vec2 uv_;uniform sampler2D t;void main(){vec4 c=min(texture2D(t,uv_),vec4(12.));float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c.rgb*smoothstep(1.1,2.8,l),1.);}', { t: null });
    this.fin = mat(`varying vec2 uv_;uniform sampler2D t,tD,tA,tB,tC;uniform vec2 res;uniform float focus,ap,time,expo,split,fade,grain,glowA;uniform vec3 top,bot;uniform vec2 ctr;${Z}
      float coc(float z){return clamp((z-focus)/z*ap,-1.,1.)*res.y*.028;}
      vec4 S(vec2 u){vec4 c=texture2D(t,u);c.rgb*=mix(1.,texture2D(tA,u).r,.88);return min(c,vec4(30.));}
      vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      vec3 enc(vec3 c){return mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));}
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){vec4 c=S(uv_);
        if(ap>.001){float z=lin(texture2D(tD,uv_).r),cs=abs(coc(z)),mx=res.y*.028,n=1.;float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.283;
          for(int i=1;i<72;i++){float r=sqrt(float(i)/72.)*mx,a=float(i)*2.39996+j;vec2 u=uv_+vec2(cos(a),sin(a))*r/res;float sz=lin(texture2D(tD,u).r),ss=abs(coc(sz));if(sz>z)ss=min(ss,cs*2.);float m=smoothstep(r-1.,r+1.,ss);c+=mix(c/n,S(u),m);n+=1.;}c/=n;}
        vec3 bl=texture2D(tB,uv_).rgb*.10+texture2D(tC,uv_).rgb*.12;
        vec3 o=aces((c.rgb/max(c.a,.001))*expo);o=mix(vec3(dot(o,vec3(.3,.59,.11))),o,1.06);
        vec3 bg=uv_.y>split?top:bot;vec2 q=(uv_-ctr)*vec2(res.x/res.y,1.);bg*=1.+glowA*(exp(-dot(q,q)*3.2)*.55-.12);
        vec3 k=mix(bg,o,clamp(c.a,0.,1.));k=1.-(1.-k)*(1.-aces(bl*expo*.9));
        gl_FragColor=vec4(enc(k*fade)+(h(gl_FragCoord.xy+time)-.5)*grain,1.);}`, { t: null, tD: null, tA: null, tB: null, tC: null, res: new THREE.Vector2(), focus: 100, ap: 0, time: 0, expo: 0.92, split: -1, fade: 1, grain: 0.018, glowA: 1, top: new THREE.Color(), bot: new THREE.Color(), ctr: new THREE.Vector2(0.5, 0.5), near: 1, far: 900 });
    this.scale = 1; this.tgt = {};
  }
  resize(w, h, dpr) {
    this.w = w; this.h = h; const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr)); this.r.setPixelRatio(1); this.r.setSize(W, H, false);
    for (const k in this.tgt) { this.tgt[k].depthTexture?.dispose(); this.tgt[k].dispose(); }
    const T = (a, b, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    const dt = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    this.tgt = { main: T(W, H, { samples: 4, depthBuffer: true, depthTexture: dt }), a1: T(W / 2, H / 2), a2: T(W / 2, H / 2), b1: T(W / 4, H / 4), b2: T(W / 4, H / 4), c1: T(W / 12, H / 12), c2: T(W / 12, H / 12) };
    this.fin.uniforms.res.value.set(W, H); this.W = W; this.H = H; this.cam.aspect = w / h;
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  // v: camera view. az/el/roll in degrees, target in world mm, sx/sy move the picture across the screen
  view(v) {
    const c = this.cam, a = v.az * RAD, e = v.el * RAD, d = v.dist; c.fov = v.fov; c.near = Math.max(1, d * 0.12); c.far = d + 260;
    c.position.set(v.x + d * Math.sin(a) * Math.cos(e), v.y + d * Math.sin(e), v.z + d * Math.cos(a) * Math.cos(e)); c.up.set(0, 1, 0); c.lookAt(v.x, v.y, v.z); c.rotateZ(v.roll * RAD);
    c.setViewOffset(this.w, this.h, -v.sx * this.w, v.sy * this.h, this.w, this.h); c.updateMatrixWorld();
    this.scene.environmentRotation.set(0, a + v.light * RAD, 0);
    const s = v.shadow || 26, L = this.key, off = new THREE.Vector3(-0.5, 0.75, 0.9).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).multiplyScalar(110);
    L.target.position.set(v.x * (s < 20 ? 1 : 0), v.y * (s < 20 ? 1 : 0), v.z * (s < 20 ? 1 : 0)); L.position.copy(L.target.position).add(off); const sc = L.shadow.camera; if (sc.right !== s) { sc.left = sc.bottom = -s; sc.right = sc.top = s; sc.near = 1; sc.far = 260; L.shadow.normalBias = s * 0.0026; sc.updateProjectionMatrix(); }
    const f = this.fin.uniforms; f.focus.value = v.focus ?? d; f.ap.value = v.ap; f.expo.value = v.expo ?? 0.92; f.ctr.value.set(0.5 + v.sx, 0.5 + v.sy);
  }
  render(time) {
    const { r, tgt: t, cam } = this, a = this.ao.uniforms, f = this.fin.uniforms;
    r.setRenderTarget(t.main); r.clear(); r.render(this.scene, cam);
    const tf = Math.tan(cam.fov * RAD / 2); a.tD.value = t.main.depthTexture; a.px.value.set(2 / this.W, 2 / this.H); a.pr.value.set(tf * cam.aspect, tf); a.near.value = f.near.value = cam.near; a.far.value = f.far.value = cam.far; a.off.value.set(cam.view.offsetX / this.w * 2, -cam.view.offsetY / this.h * 2);
    this.pass(this.ao, t.a1); const B = (src, dst, x, y) => { this.blur.uniforms.t.value = src.texture; this.blur.uniforms.d.value.set(x / dst.width, y / dst.height); this.pass(this.blur, dst); };
    B(t.a1, t.a2, 0.8, 0); B(t.a2, t.a1, 0, 0.8);
    this.bright.uniforms.t.value = t.main.texture; this.pass(this.bright, t.b1); B(t.b1, t.b2, 1, 0); B(t.b2, t.b1, 0, 1); B(t.b1, t.c1, 1, 0); B(t.c1, t.c2, 0, 1); B(t.c2, t.c1, 1.8, 0); B(t.c1, t.c2, 0, 1.8);
    f.t.value = t.main.texture; f.tD.value = t.main.depthTexture; f.tA.value = t.a1.texture; f.tB.value = t.b1.texture; f.tC.value = t.c2.texture; f.time.value = time % 10; this.pass(this.fin, null);
  }
}
