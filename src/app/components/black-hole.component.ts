import { AfterViewInit, Component, ElementRef, OnDestroy, inject, viewChild } from '@angular/core';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { holeCovered, holeForm, holeZoom, markHoleReady, tickHoleCam } from '../shared/hole-camera';

/**
 * Hố đen 3D — NỀN CỐ ĐỊNH CHUNG của mọi trang khách (gắn 1 lần trong site-layout), WebGL thuần, KHÔNG dùng thư viện: dò tia sáng theo phương trình quỹ đạo photon quanh hố đen
 * Schwarzschild → ánh sáng bị bẻ cong (thấy cả mặt sau của vành vật chất vòng lên trên/dưới), vòng photon phát sáng,
 * vành vật chất tím xoay (trong nhanh, ngoài chậm), phía lao về người xem sáng hơn (Doppler), nền sao + tinh vân tím.
 *
 * Hiệu năng (giữ LCP / INP):
 *  - Chỉ khởi động khi trình duyệt rảnh, sau khi trang đã hiện; canvas hiện dần lên trên lớp nền CSS dự phòng.
 *  - Vẽ ở độ phân giải thấp hơn màn hình (quầng sáng vốn mờ), tự hạ độ phân giải nếu máy chạy chậm.
 *  - Dừng vẽ khi cuộn khỏi tầm nhìn hoặc chuyển tab. "Giảm chuyển động": chỉ vẽ 1 khung hình đứng yên.
 *  - Không có WebGL → chỉ còn nền tối (không có vòng sáng dự phòng).
 *  - uForm (hole-camera: holeForm) = hố đen đang hình thành: vật chất xoáy từ ngoài vào tạo thành vành sáng (intro trang Home).
 */
@Component({
  selector: 'app-black-hole',
  template: `
    <canvas #canvas aria-hidden="true"></canvas>
    <div class="dim" aria-hidden="true"></div>
  `,
  styles: `
    /* Nền cố định phía sau toàn bộ trang khách (Home, Bảng giá, Ảnh của bạn) */
    :host { position: fixed; inset: 0; z-index: -1; display: block; overflow: hidden; pointer-events: none; background: var(--hero-bg); }
    canvas { position: absolute; inset: 0; display: block; width: 100%; height: 100%; opacity: 0; }
    /* Lớp làm tối: tăng dần khi cuộn qua phần mở đầu để chữ các mục bên dưới dễ đọc */
    .dim { position: absolute; inset: 0; background: var(--bg); opacity: var(--dim, 0); }
  `,
})
export class BlackHoleComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private lastDraw = 0;
  private lastDim = -1;
  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly motion = useMotion();

  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private visible = true;
  private destroyed = false;
  private scale = 1;
  /** Tỉ lệ đang vẽ thật (sau giới hạn số điểm ảnh). */
  private drawScale = 1;
  private readonly reduced = prefersReducedMotion();
  private readonly mobile = matchMedia('(max-width: 767px), (pointer: coarse)').matches;
  private look = { x: 0, y: 0, tx: 0, ty: 0 };
  private start = performance.now();
  /** Thời gian trung bình giữa 2 khung đã vẽ (ms, trung bình trượt) + số khung đã đo từ lần hạ chất lượng trước. */
  private avg = 0;
  private measured = 0;
  /** Máy yếu (ít nhân CPU / ít RAM): bắt đầu ở mức nhẹ hơn. */
  private readonly weak = (navigator.hardwareConcurrency || 8) <= 4 || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
  private cleanups: (() => void)[] = [];

  ngAfterViewInit(): void {
    // Lớp tối theo góc máy chạy ngay cả khi chưa có WebGL.
    this.applyDim(tickHoleCam(performance.now(), true).dim);
    const begin = () => !this.destroyed && this.init();
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    // KHÔNG chờ sự kiện load (ảnh / font tải lâu thì intro + menu bị trễ hoặc hiện trước khi hố đen hình thành):
    // chỉ chờ trình duyệt rảnh (tối đa 800ms) để không tranh việc với lúc vẽ trang đầu
    if (idle) idle(begin, { timeout: 800 });
    else setTimeout(begin, 200);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.cleanups.forEach((f) => f());
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private applyDim(dim: number): void {
    if (Math.abs(dim - this.lastDim) < 0.004) return;
    this.lastDim = dim;
    this.host.nativeElement.style.setProperty('--dim', dim.toFixed(3));
  }

  private init(): void {
    const canvas = this.canvasRef().nativeElement;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) return this.fallbackLoop();
    const program = buildProgram(gl, VERT, frag(this.mobile ? 90 : 140));
    if (!program) return this.fallbackLoop();
    // vẽ khung đầu ngay (đã qua lúc rảnh) rồi mới báo "sẵn sàng" để intro bắt đầu đúng lúc canvas hiện
    this.gl = gl;
    this.program = program;
    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const name of ['uRes', 'uTime', 'uLook', 'uDist', 'uTilt', 'uYaw', 'uZoom', 'uCenter', 'uForm']) this.u[name] = gl.getUniformLocation(program, name);

    this.scale = Math.min(window.devicePixelRatio || 1, 2);
    const host = this.host.nativeElement;
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(host);
    const onPointer = (e: PointerEvent) => {
      this.look.tx = (e.clientX / innerWidth) * 2 - 1;
      this.look.ty = (e.clientY / innerHeight) * 2 - 1;
    };
    // Giảm chuyển động: không chạy liên tục, chỉ vẽ lại 1 khung khi cuộn (góc máy nhảy thẳng tới chỗ mới).
    const onScroll = () => this.draw(20, true);
    const onVis = () => {
      this.lastDraw = 0; // không tính khoảng thời gian tab bị ẩn vào độ mượt
      if (!document.hidden) this.loop();
    };
    if (this.reduced) window.addEventListener('scroll', onScroll, { passive: true });
    if (!this.mobile && !this.reduced) window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    this.cleanups.push(
      () => ro.disconnect(),
      () => window.removeEventListener('scroll', onScroll),
      () => window.removeEventListener('pointermove', onPointer),
      () => document.removeEventListener('visibilitychange', onVis),
    );
    this.resize();

    if (this.reduced) {
      this.draw(20, true);
      canvas.style.opacity = '1';
      markHoleReady();
      return;
    }
    this.draw((performance.now() - this.start) / 1000);
    this.loop();
    loadGsap().then(({ gsap }) => {
      if (this.destroyed) return;
      this.motion.add(gsap.to(canvas, { opacity: 1, duration: 0.6, ease: 'power2.out' }));
      markHoleReady();
    });
  }

  /** Không có WebGL: vẫn cập nhật lớp tối theo góc máy. */
  private fallbackLoop(): void {
    markHoleReady();
    const tick = () => {
      if (this.destroyed) return;
      this.applyDim(tickHoleCam(performance.now(), this.reduced).dim);
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  private resize(): void {
    const canvas = this.canvasRef().nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    // Giới hạn số điểm ảnh phải tính (quầng sáng mờ nên vẽ thấp rồi phóng lên vẫn đẹp).
    // máy chậm tự hạ tiếp (loop); quầng sáng mờ nên vẽ thấp rồi phóng lên gần như không khác
    const budget = (this.mobile ? 420_000 : 1_250_000) * (this.weak ? 0.6 : 1);
    const s = Math.min(this.scale, Math.sqrt(budget / (w * h)));
    this.drawScale = s;
    canvas.width = Math.max(1, Math.round(w * s));
    canvas.height = Math.max(1, Math.round(h * s));
    this.gl?.viewport(0, 0, canvas.width, canvas.height);
    if (this.reduced) this.draw(20, true);
  }

  private loop = (): void => {
    if (this.reduced || this.destroyed || !this.visible || document.hidden) return;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((now) => {
      // lớp phủ kín màn hình đang mở (album, ảnh phóng to): không vẽ, không đo
      if (holeCovered()) {
        this.lastDraw = 0;
        return this.loop();
      }
      // tối đa ~60 khung hình/giây trên máy tính (màn 120–144Hz không phải vẽ gấp đôi), ~30 trên điện thoại
      const gap = this.mobile ? 31 : 15.5;
      if (this.lastDraw && now - this.lastDraw < gap) return this.loop();
      if (this.lastDraw) this.measure(now - this.lastDraw);
      this.lastDraw = now;
      this.look.x += (this.look.tx - this.look.x) * 0.04;
      this.look.y += (this.look.ty - this.look.y) * 0.04;
      this.draw((now - this.start) / 1000);
      this.loop();
    });
  };

  /**
   * Đo độ mượt: trung bình khung chậm hơn mục tiêu (máy tính < ~45 khung/giây, điện thoại < ~24) trong ~1 giây →
   * hạ độ phân giải 20% (tối thiểu 0.3); đã hạ nhiều mà vẫn chậm → bật chế độ nhẹ cho cả trang (html.perf-lite:
   * bỏ kính mờ backdrop-filter, xem styles.css). Khung quá dài (tab vừa quay lại, đang tải) thì bỏ qua.
   */
  private measure(dt: number): void {
    if (dt > 1500) return; // tab vừa quay lại / máy vừa ngủ
    dt = Math.min(dt, 250);
    this.avg = this.avg ? this.avg * 0.9 + dt * 0.1 : dt;
    this.measured += dt;
    if (this.measured < 1000) return; // đo đủ ~1 giây rồi mới quyết
    const limit = this.mobile ? 42 : 22;
    this.measured = 0;
    if (this.avg <= limit) return;
    this.avg = 0;
    if (this.scale > 0.3) {
      this.scale = Math.max(0.3, Math.min(this.scale, this.drawScale) * 0.8); // hạ từ đúng mức đang vẽ
      this.resize();
    }
    if (this.drawScale < 0.62) document.documentElement.classList.add('perf-lite');
  }

  private draw(time: number, instant = false): void {
    const cam = tickHoleCam(performance.now(), instant);
    this.applyDim(cam.dim);
    const gl = this.gl;
    if (!gl || !this.program) return;
    const { width: w, height: h } = gl.canvas as HTMLCanvasElement;
    const zoom = holeZoom(w, h);
    gl.uniform2f(this.u['uRes'], w, h);
    gl.uniform1f(this.u['uTime'], time);
    gl.uniform2f(this.u['uLook'], this.look.x, this.look.y);
    gl.uniform1f(this.u['uDist'], cam.dist);
    gl.uniform1f(this.u['uTilt'], cam.tilt);
    gl.uniform1f(this.u['uYaw'], cam.yaw);
    gl.uniform1f(this.u['uZoom'], zoom);
    gl.uniform1f(this.u['uForm'], holeForm());
    // tâm hố đen đặt đúng chỗ hx, hy trên màn hình (các thẻ HTML dùng cùng công thức trong holeScreen)
    gl.uniform2f(this.u['uCenter'], ((cam.hx - 0.5) * w * zoom) / h, (0.5 - cam.hy) * zoom);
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
uniform float uDist;
uniform float uTilt;
uniform float uYaw;
uniform float uZoom;
uniform vec2 uCenter;
uniform float uForm;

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

const float WIND = 10.0;
void main() {
  /* 2 lớp vân của vành (xem chỗ tia cắt vành): thời gian xoắn của mỗi lớp + mẫu vân mới mỗi chu kỳ */
  float pa = mod(uTime, WIND);
  float pb = mod(uTime + WIND * 0.5, WIND);
  vec2 oa = vec2(13.1, 7.7) * mod(floor(uTime / WIND), 64.0);
  vec2 ob = vec2(5.3, 11.9) * mod(floor(uTime / WIND + 0.5), 64.0);
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  uv = uv * uZoom - uCenter;

  /* Máy quay: góc lấy từ hole-camera (trang Home đổi góc theo vị trí cuộn); rê chuột thì xoay nhẹ */
  float dist = uDist;
  float tilt = uTilt + uLook.y * 0.035;
  float yaw = uYaw + uLook.x * 0.1;
  vec3 ro = dist * vec3(sin(yaw) * cos(tilt), sin(tilt), -cos(yaw) * cos(tilt));
  vec3 ww = normalize(-ro);
  vec3 uu = normalize(cross(vec3(0.0, 1.0, 0.0), ww));
  vec3 vv = cross(ww, uu);
  vec3 dir = normalize(uv.x * uu + uv.y * vv + 1.05 * ww);
  vec3 pos = ro;

  vec3 col = vec3(0.0);
  float a = 0.0;
  float minR = 100.0;
  /* Hố đen hình thành (intro): các LUỒNG ÁNH SÁNG đi vào từ ngoài mép TRÁI màn hình (ngược hướng uu của máy quay
     trên mặt phẳng vành = góc uYaw + π; phía trước vành quay từ trái sang phải), xoắn ốc dần vào trong; đầu luồng sáng rực tiến vào tới tâm, vật chất dồn lại
     thành vành sáng (vành hiện dần từ ngoài vào), cuối cùng các luồng tắt đi, vòng photon bừng lên. */
  const float R0 = 34.0;
  float intro = 1.0 - step(0.999, uForm);
  float head = mix(R0, 2.3, smoothstep(0.0, 0.6, uForm));          /* đầu các luồng (đã vào tới bán kính này) */
  float streamAmp = 1.0 - smoothstep(0.72, 1.0, uForm);              /* luồng tắt dần khi vành đã đầy */
  float fill = smoothstep(0.3, 0.92, uForm);                          /* vành vật chất được bồi đầy */
  float front = mix(11.0, 1.6, smoothstep(0.28, 0.92, uForm));        /* vành hiện từ ngoài vào */
  float outerLim = mix(10.0, R0 + 2.0, intro * (1.0 - smoothstep(0.75, 1.0, uForm)));
  float farR = mix(32.0, 42.0, intro);
  for (int i = 0; i < ${steps}; i++) {
    float r = length(pos);
    minR = min(minR, r);
    if (r < 1.0) { a = 1.0; break; } /* rơi vào chân trời sự kiện */
    float h = clamp(0.07 * r, 0.04, r > 16.0 ? 2.2 : 1.1);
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
      if (hr > 2.4 && hr < outerLim) {
        /* Quay trong nhanh, ngoài chậm. Nếu xoay theo thời gian liên tục, vân bị xoắn chặt mãi thành các vòng cung mảnh
           (sau vài chục giây mất vẻ mượt) → 2 lớp vân đan xen: mỗi lớp chỉ xoắn trong WIND giây rồi mờ đi, lớp kia
           (lệch nửa chu kỳ, mẫu vân mới) thay vào → độ xoắn luôn nhỏ, mượt như lúc đầu. */
        float wa = 1.0 - abs(2.0 * pa / WIND - 1.0);
        float wb = 1.0 - wa;
        float spin = 1.5 / pow(hr, 1.5);
        vec2 qa = rot(pa * spin) * hit.xz + oa;
        vec2 qb = rot(pb * spin) * hit.xz + ob;
        vec2 drift = vec2(0.0, uTime * 0.05);
        float kn = inversesqrt(wa * wa + wb * wb); /* giữ độ tương phản khi trộn 2 lớp */
        float n = 0.5 + (wa * (fbm(qa * 1.1 + drift) - 0.5) + wb * (fbm(qb * 1.1 + drift) - 0.5)) * kn;
        float n2 = 0.5 + (wa * (fbm(qa * 3.2 - 4.0) - 0.5) + wb * (fbm(qb * 3.2 - 4.0) - 0.5)) * kn;
        float bands = mix(1.0, 0.5 + 0.5 * sin(hr * 5.0 + n * 6.0), 0.35); /* vân xoáy nhẹ, không sọc đều */
        float dens = smoothstep(2.4, 3.1, hr) * smoothstep(10.0, 4.0, hr) * (0.2 + 1.15 * n * bands * (0.6 + 0.6 * n2));
        float streams = 0.0;
        if (intro > 0.5) {
          /* vành thật: bồi dần, hiện từ ngoài vào */
          dens *= fill * mix(smoothstep(front - 0.4, front + 1.4, hr), 1.0, smoothstep(0.96, 1.0, uForm));
          /* 3 luồng xoắn ốc logarit bắt nguồn ở bên TRÁI (góc uYaw + π), cuộn vào theo chiều quay của vành */
          float lr = log(R0 / hr);
          float ang = atan(hit.z, hit.x);
          for (int j = 0; j < 3; j++) {
            float fj = float(j);
            float d = ang - (uYaw + 3.14159 + (fj - 1.0) * 0.16) - (1.5 + 0.3 * fj) * lr;
            d = mod(d + 3.14159, 6.28318) - 3.14159;
            float w = (0.4 + 0.25 * fj) / hr + 0.02;                    /* bề rộng luồng ~ không đổi theo khoảng cách */
            float pulse = 0.55 + 0.45 * sin(lr * 16.0 - uTime * 7.0 + fj * 2.1); /* nhịp sáng chạy dọc luồng vào trong */
            streams += (exp(-d * d / (w * w)) + 0.22 * exp(-d * d / (9.0 * w * w))) * pulse * (0.75 - 0.15 * fj); /* lõi + quầng mờ */
          }
          float alive = smoothstep(head - 0.3, head + 1.8, hr);         /* chỉ có phía sau đầu luồng */
          float tip = exp(-abs(hr - head) * 1.1);                         /* đầu luồng sáng rực */
          streams *= alive * (1.0 + 2.5 * tip) * streamAmp * (0.55 + 0.6 * n);
        }
        vec3 vel = normalize(vec3(-hit.z, 0.0, hit.x));
        float dop = clamp(1.0 + 0.6 * dot(vel, -normalize(dir)), 0.35, 1.9);
        float heat = clamp(1.25 - (hr - 2.4) / 5.5, 0.0, 1.0);
        vec3 c = mix(vec3(0.3, 0.08, 0.9), vec3(0.62, 0.34, 1.0), heat);
        c = mix(c, vec3(0.97, 0.88, 1.0), pow(heat, 3.5) * 0.7);
        c *= dens * dop * dop * 1.7;
        c += vec3(0.82, 0.66, 1.0) * streams * dop * 2.1;
        col += (1.0 - a) * c;
        a += (1.0 - a) * clamp(dens * 0.95 + streams * 0.5, 0.0, 1.0);
        if (a > 0.97) break;
      }
    }
    if (r > max(farR, dist + 2.0) && dot(pos, dir) > 0.0) break; /* đã bay xa khỏi hố đen */
  }
  if (a < 1.0) {
    col += (1.0 - a) * sky(normalize(dir));
    /* vòng photon: tia lướt sát bán kính 1.5 sáng rực */
    float ringOn = smoothstep(0.55, 1.0, uForm);
    col += (1.0 - a) * vec3(0.62, 0.44, 1.0) * 0.6 * ringOn * exp(-max(minR - 1.5, 0.0) * 5.0);
    /* quầng tím loang rộng quanh hố đen */
    col += (1.0 - a) * vec3(0.42, 0.16, 0.95) * 0.22 * (0.25 + 0.75 * ringOn) * exp(-max(minR - 2.6, 0.0) * 0.32);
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
