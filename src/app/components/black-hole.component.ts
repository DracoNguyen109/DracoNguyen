import { AfterViewInit, Component, ElementRef, OnDestroy, inject, viewChild } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

/**
 * Hố đen 3D — NỀN CỐ ĐỊNH CHUNG của mọi trang khách (gắn 1 lần trong site-layout), WebGL thuần, KHÔNG dùng thư viện: dò tia sáng theo phương trình quỹ đạo photon quanh hố đen
 * Schwarzschild → ánh sáng bị bẻ cong (thấy cả mặt sau của vành vật chất vòng lên trên/dưới), vòng photon phát sáng,
 * vành vật chất tím xoay (trong nhanh, ngoài chậm), phía lao về người xem sáng hơn (Doppler), nền sao + tinh vân tím.
 *
 * Hiệu năng (giữ LCP / INP):
 *  - Chỉ khởi động khi trình duyệt rảnh, sau khi trang đã hiện; canvas hiện dần lên trên lớp nền CSS dự phòng.
 *  - Vẽ ở độ phân giải thấp hơn màn hình (quầng sáng vốn mờ), tự hạ độ phân giải nếu máy chạy chậm.
 *  - Dừng vẽ khi cuộn khỏi tầm nhìn hoặc chuyển tab. "Giảm chuyển động": chỉ vẽ 1 khung hình đứng yên.
 *  - Không có WebGL → giữ nguyên lớp nền CSS dự phòng.
 */
@Component({
  selector: 'app-black-hole',
  template: `
    <div class="fallback" aria-hidden="true"><span class="ring"></span></div>
    <canvas #canvas aria-hidden="true"></canvas>
    <div class="dim" aria-hidden="true"></div>
  `,
  styles: `
    /* Nền cố định phía sau toàn bộ trang khách (Home, Bảng giá, Ảnh của bạn) */
    :host { position: fixed; inset: 0; z-index: -1; display: block; overflow: hidden; pointer-events: none; background: var(--hero-bg); }
    canvas { position: absolute; inset: 0; display: block; width: 100%; height: 100%; opacity: 0; }
    /* Dự phòng (hiện ngay, và khi không có WebGL): vòng sáng tím CSS */
    .fallback { position: absolute; inset: 0; }
    .ring {
      position: absolute;
      left: 50%;
      top: 62%;
      width: max(140vw, 1100px);
      aspect-ratio: 1;
      translate: -50% -50%;
      border-radius: 50%;
      background: radial-gradient(circle, transparent 38%, var(--ring-hot) 39.5%, var(--ring-core) 43%, var(--ring-bloom) 50%, transparent 62%);
      filter: blur(22px);
      opacity: 0.55;
    }
    /* Lớp làm tối: tăng dần khi cuộn qua phần mở đầu để chữ các mục bên dưới dễ đọc */
    .dim { position: absolute; inset: 0; background: var(--bg); opacity: var(--dim, 0); }
    @media (max-width: 767px) {
      .ring { top: 55%; width: max(190vw, 680px); }
    }
  `,
})
export class BlackHoleComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  private page = 0;
  private lastDraw = 0;
  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly motion = useMotion();

  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private visible = true;
  private destroyed = false;
  private scale = 1;
  private readonly reduced = prefersReducedMotion();
  private readonly mobile = matchMedia('(max-width: 767px), (pointer: coarse)').matches;
  private look = { x: 0, y: 0, tx: 0, ty: 0 };
  private scroll = 0;
  private start = performance.now();
  private slowFrames = 0;
  private last = 0;
  private cleanups: (() => void)[] = [];

  ngAfterViewInit(): void {
    const begin = () => !this.destroyed && this.init();
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const later = () => (idle ? idle(begin, { timeout: 1500 }) : setTimeout(begin, 300));
    if (document.readyState === 'complete') later();
    else window.addEventListener('load', later, { once: true });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.cleanups.forEach((f) => f());
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private init(): void {
    const canvas = this.canvasRef().nativeElement;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) return;
    const program = buildProgram(gl, VERT, frag(this.mobile ? 90 : 140));
    if (!program) return;
    this.gl = gl;
    this.program = program;
    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const name of ['uRes', 'uTime', 'uLook', 'uScroll', 'uPage', 'uZoom', 'uCenter']) this.u[name] = gl.getUniformLocation(program, name);

    this.scale = Math.min(window.devicePixelRatio || 1, 1.5);
    const host = this.host.nativeElement;
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(host);
    const io = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      if (this.visible) this.loop();
    });
    io.observe(host);
    const onScroll = () => {
      const vh = innerHeight || 1;
      const y = window.scrollY;
      // màn hình đầu: máy quay tiến lại gần; cả trang: xoay chậm quanh hố đen
      this.scroll = Math.min(1, Math.max(0, y / vh));
      this.page = Math.min(1, Math.max(0, y / Math.max(1, document.documentElement.scrollHeight - vh)));
      const home = this.router.url.split(/[?#]/)[0] === '/';
      const dim = home ? Math.min(0.6, (y / vh) * 0.6) : 0.46;
      host.style.setProperty('--dim', dim.toFixed(3));
      if (this.reduced) this.draw(20);
    };
    const onPointer = (e: PointerEvent) => {
      this.look.tx = (e.clientX / innerWidth) * 2 - 1;
      this.look.ty = (e.clientY / innerHeight) * 2 - 1;
    };
    const onVis = () => !document.hidden && this.loop();
    const nav = this.router.events.subscribe((e) => e instanceof NavigationEnd && requestAnimationFrame(onScroll));
    this.cleanups.push(() => nav.unsubscribe());
    window.addEventListener('scroll', onScroll, { passive: true });
    if (!this.mobile && !this.reduced) window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    this.cleanups.push(
      () => ro.disconnect(),
      () => io.disconnect(),
      () => window.removeEventListener('scroll', onScroll),
      () => window.removeEventListener('pointermove', onPointer),
      () => document.removeEventListener('visibilitychange', onVis),
    );
    onScroll();
    this.resize();

    if (this.reduced) {
      this.draw(20);
      canvas.style.opacity = '1';
      return;
    }
    this.loop();
    loadGsap().then(({ gsap }) => {
      if (!this.destroyed) this.motion.add(gsap.to(canvas, { opacity: 1, duration: 1.8, ease: 'power2.out' }));
    });
  }

  private resize(): void {
    const canvas = this.canvasRef().nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    // Giới hạn số điểm ảnh phải tính (quầng sáng mờ nên vẽ thấp rồi phóng lên vẫn đẹp).
    const budget = this.mobile ? 200_000 : 650_000;
    const s = Math.min(this.scale, Math.sqrt(budget / (w * h)));
    canvas.width = Math.max(1, Math.round(w * s));
    canvas.height = Math.max(1, Math.round(h * s));
    this.gl?.viewport(0, 0, canvas.width, canvas.height);
    if (this.reduced) this.draw(20);
  }

  private loop = (): void => {
    if (this.reduced || this.destroyed || !this.visible || document.hidden) return;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((now) => {
      // Máy chậm (khung hình > 28ms nhiều lần liên tiếp) → hạ độ phân giải.
      if (this.last && now - this.last > 28) {
        if (++this.slowFrames > 40 && this.scale > 0.4) {
          this.scale *= 0.8;
          this.slowFrames = 0;
          this.resize();
        }
      } else this.slowFrames = Math.max(0, this.slowFrames - 1);
      this.last = now;
      // điện thoại: tối đa ~30 khung hình/giây cho đỡ nóng máy
      if (this.mobile && now - this.lastDraw < 31) return this.loop();
      this.lastDraw = now;
      this.look.x += (this.look.tx - this.look.x) * 0.04;
      this.look.y += (this.look.ty - this.look.y) * 0.04;
      this.draw((now - this.start) / 1000);
      this.loop();
    });
  };

  private draw(time: number): void {
    const gl = this.gl;
    if (!gl || !this.program) return;
    const { width: w, height: h } = gl.canvas as HTMLCanvasElement;
    const aspect = w / h;
    gl.uniform2f(this.u['uRes'], w, h);
    gl.uniform1f(this.u['uTime'], time);
    gl.uniform2f(this.u['uLook'], this.look.x, this.look.y);
    gl.uniform1f(this.u['uScroll'], this.scroll);
    gl.uniform1f(this.u['uPage'], this.page);
    // Màn hình dọc (điện thoại): lùi xa để vành vật chất vừa bề ngang.
    gl.uniform1f(this.u['uZoom'], aspect < 1.25 ? Math.sqrt(1.25 / aspect) : 1);
    gl.uniform2f(this.u['uCenter'], 0, aspect < 1 ? -0.16 : -0.13);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

/** Shader dò tia: STEPS bước tích phân quỹ đạo photon (điện thoại ít bước hơn). */
function frag(steps: number): string {
  return `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uLook;
uniform float uScroll;
uniform float uPage;
uniform float uZoom;
uniform vec2 uCenter;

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

/* Nền: sao lấp lánh + tinh vân tím (lấy theo hướng tia SAU khi bị bẻ cong → nền cũng bị méo quanh hố đen) */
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
  uv = uv * uZoom - uCenter;

  /* Máy quay: hơi cao hơn mặt phẳng vành vật chất; cuộn trang thì tiến lại gần + nghiêng lên; rê chuột thì xoay nhẹ */
  float dist = mix(15.0, 13.0, uScroll);
  float tilt = 0.12 + uLook.y * 0.035 + uScroll * 0.14 + uPage * 0.22;
  float yaw = uLook.x * 0.1 + uPage * 0.9; /* cuộn hết trang: máy quay vòng dần quanh hố đen */
  vec3 ro = dist * vec3(sin(yaw) * cos(tilt), sin(tilt), -cos(yaw) * cos(tilt));
  vec3 ww = normalize(-ro);
  vec3 uu = normalize(cross(vec3(0.0, 1.0, 0.0), ww));
  vec3 vv = cross(ww, uu);
  vec3 dir = normalize(uv.x * uu + uv.y * vv + 1.05 * ww);
  vec3 pos = ro;

  vec3 col = vec3(0.0);
  float a = 0.0;
  float minR = 100.0;
  for (int i = 0; i < ${steps}; i++) {
    float r = length(pos);
    minR = min(minR, r);
    if (r < 1.0) { a = 1.0; break; } /* rơi vào chân trời sự kiện */
    float h = clamp(0.07 * r, 0.04, 1.1);
    /* gia tốc bẻ cong ánh sáng (quỹ đạo photon Schwarzschild, bán kính chân trời = 1) */
    vec3 c3 = cross(pos, dir);
    float h2 = dot(c3, c3);
    vec3 prev = pos;
    dir += -1.5 * h2 * pos / pow(r, 5.0) * h;
    pos += dir * h;

    /* tia cắt mặt phẳng vành vật chất */
    if (prev.y * pos.y < 0.0) {
      vec3 hit = mix(prev, pos, prev.y / (prev.y - pos.y));
      float hr = length(hit.xz);
      if (hr > 2.4 && hr < 10.0) {
        vec2 q = rot(uTime * 1.5 / pow(hr, 1.5)) * hit.xz; /* trong nhanh, ngoài chậm */
        float n = fbm(q * 1.1 + vec2(0.0, uTime * 0.05));
        float n2 = fbm(q * 3.2 - 4.0);
        float bands = mix(1.0, 0.5 + 0.5 * sin(hr * 5.0 + n * 6.0), 0.35); /* vân xoáy nhẹ, không sọc đều */
        float dens = smoothstep(2.4, 3.1, hr) * smoothstep(10.0, 4.0, hr) * (0.2 + 1.15 * n * bands * (0.6 + 0.6 * n2));
        vec3 vel = normalize(vec3(-hit.z, 0.0, hit.x));
        float dop = clamp(1.0 + 0.6 * dot(vel, -normalize(dir)), 0.35, 1.9);
        float heat = clamp(1.25 - (hr - 2.4) / 5.5, 0.0, 1.0);
        vec3 c = mix(vec3(0.3, 0.08, 0.9), vec3(0.62, 0.34, 1.0), heat);
        c = mix(c, vec3(0.97, 0.88, 1.0), pow(heat, 3.5) * 0.7);
        c *= dens * dop * dop * 1.7;
        col += (1.0 - a) * c;
        a += (1.0 - a) * clamp(dens * 0.95, 0.0, 1.0);
        if (a > 0.97) break;
      }
    }
    if (r > 32.0 && dot(pos, dir) > 0.0) break; /* đã bay xa khỏi hố đen */
  }
  if (a < 1.0) {
    col += (1.0 - a) * sky(normalize(dir));
    /* vòng photon: tia lướt sát bán kính 1.5 sáng rực */
    col += (1.0 - a) * vec3(0.62, 0.44, 1.0) * 0.6 * exp(-max(minR - 1.5, 0.0) * 5.0);
    /* quầng tím loang rộng quanh hố đen */
    col += (1.0 - a) * vec3(0.42, 0.16, 0.95) * 0.22 * exp(-max(minR - 2.6, 0.0) * 0.32);
  }
  col = 1.0 - exp(-col * 1.35);
  vec2 v = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - dot(v, v) * 0.85;
  gl_FragColor = vec4(col, 1.0);
}`;
}

function buildProgram(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram | null {
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('[black-hole]', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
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
