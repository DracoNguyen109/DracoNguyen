import { AfterViewInit, Component, ElementRef, OnDestroy, inject, viewChild } from '@angular/core';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { holeCovered } from '../shared/hole-camera';

/**
 * Nền KHÔNG GIAN SAO độc lập (trang Ảnh của bạn) — KHÔNG có hố đen, không dính gì tới máy quay của hố đen.
 * Cùng kiểu sao lấp lánh + tinh vân tím như phần trời quanh hố đen (hàm sky() giống shader black-hole), WebGL thuần.
 *
 * Nhẹ: mỗi điểm ảnh chỉ tính nhiễu tinh vân (không dò tia), máy tính tối đa ~30 khung/giây, dpr tối đa 1.5;
 * điện thoại / giảm chuyển động: vẽ 1 khung đứng yên. Dừng khi ẩn tab hoặc đang mở ảnh phóng to (coverHole).
 * Không có WebGL → nền CSS tĩnh (sao lặp ô + tinh vân, biến --space-*).
 */
@Component({
  selector: 'app-star-field',
  template: `<canvas #canvas aria-hidden="true"></canvas>`,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: -1;
      display: block;
      overflow: hidden;
      pointer-events: none;
      background:
        radial-gradient(1px 1px at 23px 41px, var(--space-star), transparent 1.5px),
        radial-gradient(1px 1px at 131px 97px, var(--space-star-dim), transparent 1.5px),
        radial-gradient(1.5px 1.5px at 187px 23px, var(--space-star), transparent 2px),
        radial-gradient(1px 1px at 71px 173px, var(--space-star-dim), transparent 1.5px),
        radial-gradient(1px 1px at 211px 151px, var(--space-star-dim), transparent 1.5px),
        radial-gradient(120% 60% at 85% 10%, var(--space-neb-1), transparent 65%),
        radial-gradient(90% 50% at 10% 70%, var(--space-neb-2), transparent 70%),
        var(--bg);
      background-size: 240px 240px, 240px 240px, 240px 240px, 240px 240px, 240px 240px, 100% 100%, 100% 100%;
      background-repeat: repeat, repeat, repeat, repeat, repeat, no-repeat, no-repeat;
    }
    canvas { position: absolute; inset: 0; display: block; width: 100%; height: 100%; opacity: 0; }
  `,
})
export class StarFieldComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly motion = useMotion();
  private readonly still = prefersReducedMotion() || matchMedia('(max-width: 767px), (pointer: coarse)').matches;
  private gl: WebGLRenderingContext | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private lastDraw = 0;
  private destroyed = false;
  private readonly start = performance.now();
  private look = { x: 0, y: 0, tx: 0, ty: 0 };
  private cleanups: (() => void)[] = [];

  ngAfterViewInit(): void {
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const begin = () => !this.destroyed && this.init();
    if (idle) idle(begin, { timeout: 600 });
    else setTimeout(begin, 100);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.cleanups.forEach((f) => f());
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private init(): void {
    const canvas = this.canvasRef().nativeElement;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false });
    if (!gl) return;
    const program = buildProgram(gl, VERT, FRAG);
    if (!program) return;
    this.gl = gl;
    gl.useProgram(program);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const name of ['uRes', 'uTime', 'uLook']) this.u[name] = gl.getUniformLocation(program, name);

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.host.nativeElement);
    const onPointer = (e: PointerEvent) => {
      this.look.tx = (e.clientX / innerWidth) * 2 - 1;
      this.look.ty = (e.clientY / innerHeight) * 2 - 1;
    };
    const onVis = () => {
      this.lastDraw = 0;
      if (!document.hidden) this.loop();
    };
    if (!this.still) window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    this.cleanups.push(
      () => ro.disconnect(),
      () => window.removeEventListener('pointermove', onPointer),
      () => document.removeEventListener('visibilitychange', onVis),
    );
    this.resize();
    this.draw(this.still ? 20 : 0);
    this.loop();
    loadGsap().then(({ gsap }) => {
      if (this.destroyed) return;
      this.motion.add(gsap.to(canvas, { opacity: 1, duration: 0.6, ease: 'power2.out' }));
    });
  }

  private resize(): void {
    const canvas = this.canvasRef().nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const s = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(w * s));
    canvas.height = Math.max(1, Math.round(h * s));
    this.gl?.viewport(0, 0, canvas.width, canvas.height);
    if (this.still) this.draw(20);
  }

  private loop = (): void => {
    if (this.still || this.destroyed || document.hidden) return;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((now) => {
      // đang mở ảnh phóng to / video phủ kín màn hình: không vẽ
      if (holeCovered() || (this.lastDraw && now - this.lastDraw < 32)) return this.loop();
      this.lastDraw = now;
      this.look.x += (this.look.tx - this.look.x) * 0.05;
      this.look.y += (this.look.ty - this.look.y) * 0.05;
      this.draw((now - this.start) / 1000);
      this.loop();
    });
  };

  private draw(time: number): void {
    const gl = this.gl;
    if (!gl) return;
    const { width: w, height: h } = gl.canvas as HTMLCanvasElement;
    gl.uniform2f(this.u['uRes'], w, h);
    gl.uniform1f(this.u['uTime'], time);
    gl.uniform2f(this.u['uLook'], this.look.x, this.look.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

/** Chỉ phần trời của shader hố đen: sao lấp lánh + 2 lớp tinh vân tím; trời trôi rất chậm + nghiêng nhẹ theo chuột. */
const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uLook;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

vec3 sky(vec3 d) {
  vec2 sp = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * 70.0;
  vec2 cell = floor(sp);
  float h = hash(cell);
  float star = step(0.986, h) * smoothstep(0.14, 0.0, length(fract(sp) - 0.5)) * (0.55 + 0.45 * sin(uTime * 1.7 + h * 50.0));
  float neb = fbm(d.xy * 2.2 + d.z * 1.4 + vec2(0.0, uTime * 0.008));
  float neb2 = fbm(d.zy * 3.1 + 7.0);
  return vec3(0.26, 0.09, 0.58) * pow(neb, 3.2) * 1.1 + vec3(0.1, 0.07, 0.36) * pow(neb2, 4.0) + vec3(0.88, 0.84, 1.0) * star;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 d = normalize(vec3(uv, 1.05));
  d.yz = rot(0.18 + uLook.y * 0.03) * d.yz;
  d.xz = rot(0.6 + uTime * 0.004 + uLook.x * 0.04) * d.xz;
  gl_FragColor = vec4(sky(d), 1.0);
}
`;

function buildProgram(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram | null {
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const v = compile(gl.VERTEX_SHADER, vs);
  const f = compile(gl.FRAGMENT_SHADER, fs);
  if (!v || !f) return null;
  const p = gl.createProgram();
  if (!p) return null;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}
