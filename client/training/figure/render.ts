// Draws the figure with WebGL 2: the poses along a repetition are on the graphics chip, which blends between them. Light
// from one lamp and from twelve parts of the sky, each with its shadows, so muscles and equipment sit where they are.
import type { Figure, Frame } from './types.ts'
import { D, type V, add, clamp, cross, dot, len, mul, norm } from './vec.ts'

const SKY = 12
/** The poses are kept as small numbers: places as shares of so many metres from the middle of the room, to 0.1 mm. */
const ROOM = 4
export type Colors = Record<'body' | 'flesh' | 'ten' | 'tenon' | 'hit' | 'help' | 'gear' | 'shade', V> & { dark: number }
export type Look = { yaw: number; pitch: number; zoom?: number; /** Where the middle of the picture is, as shares of it. */ centre?: [number, number] }

const vertexHead = `#version 300 es
precision highp float;layout(location=0)in vec3 p0;layout(location=1)in vec3 n0;layout(location=2)in vec3 p1;layout(location=3)in vec3 n1;layout(location=4)in vec4 sa;layout(location=5)in vec4 sb;layout(location=6)in float hl;uniform float f;
vec3 place(){return mix(p0,p1,f)*${ROOM}.;}`
const vertexShader =
  vertexHead +
  `uniform vec3 rt,up,cam,ctr;uniform vec4 F;uniform vec2 size;centroid out vec3 P,N;out vec3 Q;out vec2 uv;flat out vec4 I;flat out vec2 T;flat out float H;
void main(){vec3 p=place();P=Q=p;N=mix(n0,n1,f);uv=sa.xy;I=vec4(sa.zw,sb.xy);T=sb.zw;H=hl;vec3 q=p;gl_Position=vec4((F.y+dot(q,rt)*F.x)/size.x*2.-1.,1.-(F.z-dot(q,up)*F.x)/size.y*2.,-dot(q-ctr,cam)/6.,1.);}`
const depthVertexShader = vertexHead + `uniform mat3 M;uniform vec4 C;void main(){vec3 q=M*(place()-C.xyz)/C.w;gl_Position=vec4(q.xy*.98,-q.z,1.);}`
const depthFragmentShader = `#version 300 es
precision mediump float;void main(){}`
// (Depths asked of a shadow map stop at 1, its far end: a chip that keeps the map in floats would shade the floor beyond.)
// (Edges are smoothed: at one, light and shadow are asked for at a place that is on the surface (`centroid`), slopes at the
// pixel's own middle, or they would be off there and glint.)
const fragmentShader = `#version 300 es
precision highp float;precision highp sampler2DShadow;centroid in vec3 P,N;in vec3 Q;in vec2 uv;flat in vec4 I;flat in vec2 T;flat in float H;out vec4 o;
uniform sampler2DShadow keyT,skyT;uniform mat3 KM,SM[${SKY}];uniform vec4 C;uniform vec3 cam,cBody,cFlesh,cTen,cTenOn,cHit,cHelp,cGear,cShade;uniform float dark,pick;uniform int mode;
float key(vec3 p,float r){vec3 q=KM*(p-C.xyz)/C.w;if(max(abs(q.x),abs(q.y))>.99)return 1.;vec3 u=vec3(q.xy*.49+.5,min(-q.z*.5+.5-.0015,1.));float s=0.;
 int m=mode==2?12:7;for(int i=0;i<m;i++){float a=float(i)*2.4,d=sqrt((float(i)+.5)/float(m))*r;s+=texture(keyT,u+vec3(cos(a)*d,sin(a)*d,0.));}return s/float(m);}
float sky(vec3 p,vec3 n,float r){float s=0.,w=0.;for(int i=0;i<${SKY};i++){vec3 d=vec3(SM[i][0].z,SM[i][1].z,SM[i][2].z);float c=max(dot(n,d),0.);c*=mode==2?c*c:1.;w+=c;if(c<=0.)continue;vec3 q=SM[i]*(p-C.xyz)/C.w;float v=1.;
  if(max(abs(q.x),abs(q.y))<.97){vec3 u=vec3(q.xy*.49+.5,min(-q.z*.5+.5-.006,1.));vec2 g=vec2(float(i%4),float(i/4)),k=vec2(4.,3.);
   int m=mode==2?14:2;float rr=mode==2?min(r/max(dot(n,d),.3),.1):r;v=0.;for(int j=0;j<m;j++){float t=mode==2?float(j)*2.4+float(i)*.7:float(j)*3.1416+float(i)*.7;vec2 e=vec2(cos(t),sin(t))*rr*(mode==2?sqrt((float(j)+.5)/14.):1.);v+=texture(skyT,vec3((g+clamp(u.xy+e,.004,.996))/k,u.z));}v/=float(m);}
  s+=c*v;}return w>0.?s/w:1.;}
float hash(float x){return fract(sin(x*91.17)*4373.5);}
float strand(float x){float i=floor(x),t=fract(x);return mix(.35,1.,hash(i))*(1.-pow(abs(t*2.-1.),3.));}
void main(){
 if(mode==1){o=I.y<.5?vec4(mod(I.x,256.)/255.,floor(I.x/256.)/255.,1.,1.):vec4(0.,0.,0.,1.);return;}
 if(mode==2){float k=key(P+vec3(0,.004,0),.016),a=sky(P+vec3(0,.006,0),vec3(0,1,0),.035);vec2 e=P.xz-C.xz;float fade=1.-smoothstep(.75,1.25,length(e)/C.w);o=vec4(cShade,1.)*clamp((1.-k)*.42+(1.-a)*.85-.05,0.,1.)*dark*fade;return;}
 if(mode==3){if(I.y>.5||(pick>.5?ceil(I.x/2.)!=pick:H<.5||H>1.5)||uv.y<T.x||uv.y>1.-T.y)discard;o=vec4(cHit*(.75+.35*abs(dot(normalize(N),cam))),1.)*.5;return;}
 vec3 n=normalize(N);float fc=dot(n,cam);n=normalize(n*(fc<-.6?-1.:1.)+cam*(fc<0.&&fc>=-.6?.02-fc:0.));vec3 b=n;vec3 c=cBody;float spec=.05,gl=18.,cav=1.,kind=I.y,rel=0.;
 if(kind<.5){                                                        // muscle: fibres along it, tendon where it ends
  float x=uv.x*I.z+I.w*abs(uv.x*2.-1.)*0.+I.w*uv.y*.5*(uv.x<.25||uv.x>.75?1.:-1.),wx=fwidth(uv.x*I.z)+abs(I.w)*fwidth(uv.y)*.5,fine=1.-smoothstep(.35,.9,wx),big=1.-smoothstep(.35,.9,wx/3.5);
  float st=strand(x+.25*sin(uv.y*9.+hash(I.x)*6.)),bu=strand(x/3.5+hash(I.x)*9.+.12*sin(uv.y*7.));
  float jag=(hash(floor(x))-.5)*.07+(hash(floor(x/3.5)+3.)-.5)*.08,v=uv.y+jag*(T.x<.99?1.:0.);
  float ten=T.x>.99?1.:max(1.-smoothstep(T.x-.035,T.x+.035,v),smoothstep(1.-T.y-.035,1.-T.y+.035,v));
  float lit=pick>.5?(ceil(I.x/2.)==pick?1.:0.):H;vec3 fl=lit>1.5?cHelp:lit>.5?cHit:cFlesh,te=T.x>.99&&lit>.5?cTenOn:mix(cTen,fl,lit>.5?.12:.0);
  fl*=mix(1.,.74+.36*st,fine)*mix(1.,.86+.2*bu,big);te*=mix(1.,.9+.12*st,fine);
  c=mix(fl,te,ten);spec=mix(.10,.28,ten);gl=mix(16.,34.,ten);rel=(st*fine*.00035+bu*big*.0008)*(1.-ten*.6);
  float side=abs(sin(uv.x*6.2832));cav=mix(.80,1.,smoothstep(.0,.5,side));}
 else if(kind<1.5){c=mix(cBody*.93,cFlesh*vec3(.70,.62,.57),I.z>.5?.9:0.);spec=.04;}else if(kind<2.5){c=mix(cGear,vec3(.84,.80,.76),.6);spec=.5;gl=40.;}else if(kind<3.5){c=cGear*(uv.y>.06&&uv.y<.166?.82:1.);spec=.12;}else if(kind<4.5){c=cGear*.8;}else if(kind<5.5){c=mix(cTen,cBody,.35);spec=.12;}else if(kind<6.5){c=mix(cGear,vec3(.52,.36,.62),.8);spec=.16;}else if(kind<7.5){c=cGear*.55;spec=.3;}else if(kind<8.5){c=mix(cGear,vec3(.74,.56,.38),.75);spec=.08;}else if(kind<9.5){c=mix(cGear,cBody,.55);spec=.02;}else if(kind<10.5){c=cGear*.62;spec=.14;}else{c=mix(cGear,vec3(.30,.50,.55),.7);spec=.12;}
 if(rel>0.){vec3 dx=dFdx(Q),dy=dFdy(Q),r1=cross(dy,n),r2=cross(n,dx);float det=dot(dx,r1);vec3 g=sign(det)*(dFdx(rel)*r1+dFdy(rel)*r2);g*=min(1.,1.5*abs(det)/max(length(g),1e-20));b=normalize(abs(det)*n-g);}
 vec3 L=vec3(KM[0].z,KM[1].z,KM[2].z),p=P+n*.010;float nl=dot(b,L),k=key(p,.004)*smoothstep(-.05,.35,dot(n,L)),a=.11+.89*sky(p,n,.004),up=.5+.5*b.y;
 float amb=a*mix(.52,1.,up)+.34*(1.-up);vec3 li=vec3(.88,.85,.83)*amb+vec3(.46,.43,.38)*max(nl,0.)*k;
 c*=li*mix(vec3(.80,.67,.61),vec3(1),clamp((a+.35*(1.-up))*cav,0.,1.));c*=mix(.86,1.,cav);
 float fr=pow(1.-max(dot(n,cam),0.),4.);c+=fr*.10*a*vec3(1.,.93,.85);c+=spec*pow(max(dot(b,normalize(L+cam)),0.),gl)*k;o=vec4(min(c,1.),1.);}`

type Program = { p: WebGLProgram; u: (name: string) => WebGLUniformLocation | null }
type ShadowMap = { t: WebGLTexture; f: WebGLFramebuffer; w: number; h: number }

/** The columns of the turn that looks along z, for M * (p - c). */
const basis = (z: V) => {
  const x = norm(cross(Math.abs(z[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], z))
  const y = cross(z, x)
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]
}
const skyDirections = Array.from({ length: SKY }, (_, i): V => {
  const y = Math.sqrt(1 - ((i + 0.5) / SKY) * 0.97)
  const r = Math.sqrt(1 - y * y)
  const a = i * 2.39996 + 0.4
  return [Math.cos(a) * r, y, Math.sin(a) * r]
})

/** The camera's directions, and where the figure's outline puts a point on a canvas of this size. */
export function camera(outline: V[], { yaw, pitch, zoom = 1, centre = [0.5, 0.5] }: Look, w: number, h: number, frame?: Frame) {
  const [y, p] = [yaw * D, pitch * D]
  const towards: V = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)]
  const right: V = [Math.cos(y), 0, -Math.sin(y)]
  const up: V = [-Math.sin(y) * Math.sin(p), Math.cos(p), -Math.cos(y) * Math.sin(p)]
  const box = [9, 9, -9, -9]
  for (const v of outline) {
    const [a, b] = [dot(v, right), -dot(v, up)]
    box[0] = Math.min(box[0], a)
    box[1] = Math.min(box[1], b)
    box[2] = Math.max(box[2], a)
    box[3] = Math.max(box[3], b)
  }
  const margin = 0.075
  let fit = Math.min(w / (box[2] - box[0] + margin * 2), h / (box[3] - box[1] + margin * 2), h / 1.3)
  if (frame) {
    const [a, b, half] = [dot(frame.at, right), -dot(frame.at, up), frame.size / 2]
    box.splice(0, 4, a - half, b - half, a + half, b + half)
    fit = Math.min(w, h) / frame.size
  }
  const k = fit * zoom
  const x0 = (w / 2 - ((box[0] + box[2]) / 2) * fit - w * centre[0]) * zoom + w / 2
  const y0 = (h / 2 - ((box[1] + box[3]) / 2) * fit - h * centre[1]) * zoom + h / 2
  return { towards, right, up, scale: k, x0, y0 }
}

export class Renderer {
  private gl: WebGL2RenderingContext
  private main: Program
  private depth: Program
  private keyMap: ShadowMap
  private skyMap: ShadowMap
  private buffers: Record<'info' | 'corners' | 'lamp', WebGLBuffer>
  private poses: (WebGLBuffer | undefined)[] = []
  private figure?: Figure
  private count = 0
  private middle: V = [0, 0, 0]
  private radius = 1
  private shadowsOf = ''

  /** Throws when the browser has no WebGL 2, or its chip can't run the shaders. */
  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true })
    if (!gl) throw new Error('No WebGL 2')
    this.gl = gl
    this.main = this.program(vertexShader, fragmentShader)
    this.depth = this.program(depthVertexShader, depthFragmentShader)
    this.keyMap = this.shadowMap(1536, 1536)
    this.skyMap = this.shadowMap(2048, 1536)
    this.buffers = { info: gl.createBuffer(), corners: gl.createBuffer(), lamp: gl.createBuffer() }
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
  }

  private program(vertex: string, fragment: string): Program {
    const { gl } = this
    const p = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
      gl.attachShader(p, shader)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program')
    const places = new Map<string, WebGLUniformLocation | null>()
    return {
      p,
      u: (name) => {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(p, name))
        return places.get(name)!
      },
    }
  }

  private shadowMap(w: number, h: number): ShadowMap {
    const { gl } = this
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h)
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    ])
      gl.texParameteri(gl.TEXTURE_2D, key, value)
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0)
    gl.drawBuffers([gl.NONE])
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return { t, f, w, h }
  }

  /** Another exercise: what is the same in all its poses. `keys`: how many steps its poses are apart. */
  show(figure: Figure, keys: number) {
    const { gl, buffers } = this
    for (const pose of this.poses) if (pose) gl.deleteBuffer(pose)
    this.poses = new Array(keys + 1).fill(undefined)
    this.figure = figure
    this.shadowsOf = ''
    this.count = figure.corners.length
    const n = figure.points
    const info = new Float32Array(figure.info.length + 32)
    info.set(figure.info)
    for (let i = 0; i < 4; i++) info[n * 8 + i * 8 + 3] = 99 // the floor's corners
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.info)
    gl.bufferData(gl.ARRAY_BUFFER, info, gl.STATIC_DRAW)
    const corners = new Uint32Array(this.count + 6)
    corners.set(figure.corners)
    corners.set(
      [0, 1, 2, 2, 1, 3].map((i) => i + n),
      this.count,
    )
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.corners)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners, gl.STATIC_DRAW)
    const lamp = new Uint8Array(n + 4)
    lamp.set(figure.lamp)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.lamp)
    gl.bufferData(gl.ARRAY_BUFFER, lamp, gl.STATIC_DRAW)
    const [low, high]: [V, V] = [
      [9, 9, 9],
      [-9, -9, -9],
    ]
    for (const p of figure.outline) for (let i = 0; i < 3; i++) [low[i], high[i]] = [Math.min(low[i], p[i]), Math.max(high[i], p[i])]
    if (!figure.air) low[1] = Math.min(low[1], 0)
    this.middle = mul(add(low, high), 0.5)
    this.radius = len(add(high, mul(low, -1))) / 2 + 0.12
  }

  /** The surface at step i of the way. */
  pose(i: number, places: Float32Array) {
    const { gl } = this
    const n = this.figure!.points
    // Twelve bytes a point: its place (3 × 2, and 2 spare) and which way it faces (3 × 1, and 1 spare).
    const all = new ArrayBuffer((n + 4) * 12)
    const [place, faces] = [new Int16Array(all), new Int8Array(all)]
    const put = (i: number, from: ArrayLike<number>, at: number) => {
      for (let a = 0; a < 3; a++) {
        place[i * 6 + a] = Math.round(clamp(from[at + a] / ROOM, -1, 1) * 32767)
        faces[i * 12 + 8 + a] = Math.round(clamp(from[at + 3 + a], -1, 1) * 127)
      }
    }
    for (let i = 0; i < n; i++) put(i, places, i * 6)
    const c = this.middle
    for (const [j, [x, z]] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].entries())
      put(n + j, [c[0] + x * 1.7, 0, c[2] + z * 1.7, 0, 1, 0], 0)
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW)
    if (this.poses[i]) gl.deleteBuffer(this.poses[i]!)
    this.poses[i] = b
  }

  /** Sets the two poses round `step` up to be blended, and answers how much of the second. */
  private bind(step: number) {
    const { gl, poses } = this
    const keys = poses.length - 1
    const x = clamp(step, 0, keys)
    let i = Math.min(keys - 1, Math.floor(x))
    let j = i + 1
    while (i > 0 && !poses[i]) i--
    while (j < keys && !poses[j]) j++
    if (!poses[j]) j = i
    for (const [b, first] of [
      [poses[i]!, 0],
      [poses[j]!, 2],
    ] as const) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      for (const o of [0, 1]) gl.enableVertexAttribArray(first + o)
      gl.vertexAttribPointer(first, 3, gl.SHORT, true, 12, 0)
      gl.vertexAttribPointer(first + 1, 3, gl.BYTE, true, 12, 8)
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.info)
    for (const o of [0, 1]) {
      gl.enableVertexAttribArray(4 + o)
      gl.vertexAttribPointer(4 + o, 4, gl.FLOAT, false, 32, o * 16)
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.lamp)
    gl.enableVertexAttribArray(6)
    gl.vertexAttribPointer(6, 1, gl.UNSIGNED_BYTE, false, 1, 0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.corners)
    return j === i ? 0 : (x - i) / (j - i)
  }

  private shadows(step: number, light: V) {
    const { gl, depth, keyMap, skyMap } = this
    const f = this.bind(step)
    const key = [step, light.join(), this.poses.filter(Boolean).length].join('|')
    if (key === this.shadowsOf) return f
    this.shadowsOf = key
    gl.useProgram(depth.p)
    gl.uniform1f(depth.u('f'), f)
    gl.uniform4f(depth.u('C'), ...this.middle, this.radius)
    gl.disable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER, keyMap.f)
    gl.viewport(0, 0, keyMap.w, keyMap.h)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.uniformMatrix3fv(depth.u('M'), false, basis(light))
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, skyMap.f)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    for (const [i, d] of skyDirections.entries()) {
      gl.viewport((i % 4) * 512, (i >> 2) * 512, 512, 512)
      gl.uniformMatrix3fv(depth.u('M'), false, basis(d))
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return f
  }

  /** Draws the figure at stored pose `step` (a fraction: between two) on a canvas of w × h CSS pixels, `density` device pixels each; `picked`: only this muscle (index) lit. */
  draw(step: number, look: Look, w: number, h: number, density: number, colors: Colors, picked?: number) {
    this.paint(step, look, w, h, density, colors, picked, false)
  }

  /** The muscle (its index in muscles.ts) at a place of the picture, if any. */
  at(x: number, y: number, step: number, look: Look, w: number, h: number, colors: Colors): number | undefined {
    const { gl } = this
    // On a picture of its own: the canvas smooths its edges, and a mean of two muscles' numbers is a third muscle's.
    const [picture, ...layers] = [gl.createFramebuffer(), gl.createRenderbuffer(), gl.createRenderbuffer()] as const
    this.shadows(step, this.light(look)) // (draws on pictures of its own too, so before this one is bound)
    gl.bindFramebuffer(gl.FRAMEBUFFER, picture)
    for (const [i, [format, place]] of (
      [
        [gl.RGBA8, gl.COLOR_ATTACHMENT0],
        [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
      ] as const
    ).entries()) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, layers[i])
      gl.renderbufferStorage(gl.RENDERBUFFER, format, Math.round(w), Math.round(h))
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, layers[i])
    }
    this.paint(step, look, w, h, 1, colors, undefined, true)
    const q = new Uint8Array(4)
    gl.readPixels(Math.round(x), Math.round(h) - 1 - Math.round(y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, q)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.deleteFramebuffer(picture)
    for (const layer of layers) gl.deleteRenderbuffer(layer)
    const id = q[0] + q[1] * 256
    return q[2] > 200 && id > 0 ? (id - 1) >> 1 : undefined
  }

  /** Where the light comes from: over the viewer's left shoulder, also when the figure is turned. */
  private light({ yaw, pitch }: Look) {
    const { right } = camera([], { yaw, pitch }, 1, 1)
    const behind: V = [Math.sin(yaw * D), 0, Math.cos(yaw * D)]
    return norm(add(add(mul(right, -0.42), [0, 1, 0]), mul(behind, 0.5))).map((v) => Math.round(v * 50) / 50) as V
  }

  private paint(step: number, look: Look, w: number, h: number, density: number, colors: Colors, picked: number | undefined, ids: boolean) {
    const { gl, main, figure } = this
    if (!figure || !this.poses[0]) return
    const [W, H] = [Math.round(w * density), Math.round(h * density)]
    const view = camera(figure.outline, look, w, h, figure.frame)
    const light = this.light(look)
    const f = this.shadows(step, light)
    const canvas = gl.canvas
    if (!ids && (canvas.width !== W || canvas.height !== H)) {
      canvas.width = W
      canvas.height = H
    }
    const { u } = main
    gl.viewport(0, 0, W, H)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.disable(gl.BLEND)
    gl.useProgram(main.p)
    gl.uniform1f(u('f'), f)
    gl.uniform3fv(u('cam'), view.towards)
    gl.uniform3fv(u('rt'), view.right)
    gl.uniform3fv(u('up'), view.up)
    gl.uniform3fv(u('ctr'), this.middle)
    gl.uniform4f(u('F'), view.scale, view.x0, view.y0, 0)
    gl.uniform2f(u('size'), w, h)
    gl.uniform4f(u('C'), ...this.middle, this.radius)
    gl.uniformMatrix3fv(u('KM'), false, basis(light))
    gl.uniformMatrix3fv(u('SM'), false, new Float32Array(skyDirections.flatMap(basis)))
    for (const [i, [name, map]] of (
      [
        ['keyT', this.keyMap],
        ['skyT', this.skyMap],
      ] as const
    ).entries()) {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, map.t)
      gl.uniform1i(u(name), i)
    }
    const names = { cBody: 'body', cFlesh: 'flesh', cTen: 'ten', cTenOn: 'tenon', cHit: 'hit', cHelp: 'help', cGear: 'gear', cShade: 'shade' } as const
    for (const [name, color] of Object.entries(names)) gl.uniform3fv(u(name), colors[color])
    gl.uniform1f(u('dark'), colors.dark)
    gl.uniform1f(u('pick'), picked === undefined ? 0 : picked + 1)
    gl.uniform1i(u('mode'), ids ? 1 : 0)
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0)
    if (ids) return
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    if (figure.through) {
      gl.uniform1i(u('mode'), 3)
      gl.depthFunc(gl.GREATER)
      gl.depthMask(false)
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0)
      gl.depthMask(true)
      gl.depthFunc(gl.LEQUAL)
    }
    if (figure.air) return
    gl.uniform1i(u('mode'), 2)
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, this.count * 4)
  }

  /** Gives the graphics chip its memory back. */
  free() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
