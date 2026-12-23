/**
 * The ring of project cards that turns around the hero portrait, drawn in plain
 * WebGL2: each card is bent along a cylinder, which CSS transforms cannot do, and
 * a 3D library would cost more to download than everything else in the hero.
 *
 * The portrait stands inside the ring. That is why there are two layers, one
 * canvas behind the portrait with the far half and one in front with the near
 * half, both drawing the same ring from the same `RingView`.
 */

export type RingView = {
  /** Centre of the ring and size of the canvas, in CSS pixels. */
  cx: number;
  cy: number;
  width: number;
  height: number;
  radius: number;
  /** Angle one card covers, and its height in pixels. */
  arc: number;
  cardHeight: number;
  /** Tilt toward the viewer, then sideways, in radians. */
  pitch: number;
  roll: number;
  opacity: number;
};

export type RingCard = { theta: number; scale: number; opacity: number };

/** How far the eye is from the ring, in radii. Closer exaggerates the depth. */
const EYE = 4.2;
const SEGMENTS = 24;

const VERTEX = `#version 300 es
in vec2 aUv;
uniform vec2 uHalf, uCentre;
uniform vec4 uTilt;
uniform float uRadius, uArc, uHeight, uTheta, uEye;
out vec2 vUv;
out float vDepth, vFacing;
void main() {
  float theta = uTheta + (aUv.x - 0.5) * uArc;
  vec3 p = vec3(sin(theta) * uRadius, (aUv.y - 0.5) * uHeight, cos(theta) * uRadius);
  p.yz = vec2(p.y * uTilt.x - p.z * uTilt.y, p.y * uTilt.y + p.z * uTilt.x);
  p.xy = vec2(p.x * uTilt.z - p.y * uTilt.w, p.x * uTilt.w + p.y * uTilt.z);
  float w = 1.0 - p.z / uEye;
  vUv = aUv;
  vDepth = p.z;
  vFacing = cos(theta);
  gl_Position = vec4(uCentre * w + p.xy / uHalf, -p.z / (2.0 * uRadius) * w, w);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform vec2 uCover;
uniform float uSide, uOpacity;
in vec2 vUv;
in float vDepth, vFacing;
out vec4 colour;
void main() {
  // Each layer keeps its own half, with a pixel of overlap to hide the join.
  if (vDepth * uSide < -1.0) discard;
  vec2 uv = vUv;
  // The far cards are seen from the inside, which would mirror their text.
  if (!gl_FrontFacing) uv.x = 1.0 - uv.x;
  vec3 image = texture(uImage, vec2(0.5) + (uv - 0.5) * uCover).rgb;
  // Light falls off toward the back, into the maroon of the background.
  float light = smoothstep(-0.75, 0.6, vFacing);
  vec3 dim = vec3(dot(image, vec3(0.3, 0.59, 0.11))) * vec3(0.42, 0.2, 0.16);
  vec3 lit = mix(dim, image, light);
  vec2 edge = min(vUv, 1.0 - vUv) / max(fwidth(vUv), vec2(1e-5));
  float a = clamp(min(edge.x, edge.y), 0.0, 1.0) * uOpacity * mix(0.72, 1.0, light);
  colour = vec4(lit * a, a);
}`;

/** Where a point on the ring lands on the canvas. Mirrors the vertex shader. */
function project(view: RingView, theta: number, height: number) {
  const x = Math.sin(theta) * view.radius;
  const z = Math.cos(theta) * view.radius;
  const y = height * Math.cos(view.pitch) - z * Math.sin(view.pitch);
  const depth = height * Math.sin(view.pitch) + z * Math.cos(view.pitch);
  const w = 1 - depth / (view.radius * EYE);
  return {
    x: view.cx + (x * Math.cos(view.roll) - y * Math.sin(view.roll)) / w,
    y: view.cy - (x * Math.sin(view.roll) + y * Math.cos(view.roll)) / w,
  };
}

/** Index of the near-side card under a point, or -1. */
export function cardAt(
  view: RingView,
  cards: RingCard[],
  px: number,
  py: number,
): number {
  let found = -1;
  let nearest = 0;
  cards.forEach((card, index) => {
    const facing = Math.cos(card.theta);
    if (facing <= nearest || card.opacity < 0.5) return;

    const outline = [];
    const half = (view.cardHeight * card.scale) / 2;
    const steps = [-0.5, -0.25, 0, 0.25, 0.5];
    for (const s of steps)
      outline.push(project(view, card.theta + s * view.arc * card.scale, half));
    for (const s of steps.reverse())
      outline.push(project(view, card.theta + s * view.arc * card.scale, -half));

    let inside = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const a = outline[i];
      const b = outline[j];
      if (
        a.y > py !== b.y > py &&
        px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x
      )
        inside = !inside;
    }
    if (inside) {
      found = index;
      nearest = facing;
    }
  });
  return found;
}

export type RingLayer = {
  setImage: (index: number, image: HTMLImageElement) => void;
  draw: (view: RingView, cards: RingCard[]) => void;
  destroy: () => void;
};

/** Returns null where WebGL2 is missing; the hero stands without the ring. */
export function createRingLayer(
  canvas: HTMLCanvasElement,
  side: "near" | "far",
): RingLayer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost())
      console.error("Hero ring shader:", gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);

  const strip: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++)
    strip.push(i / SEGMENTS, 1, i / SEGMENTS, 0);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(strip), gl.STATIC_DRAW);
  const aUv = gl.getAttribLocation(program, "aUv");
  gl.enableVertexAttribArray(aUv);
  gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

  const at = (name: string) => gl.getUniformLocation(program, name);
  const u = {
    half: at("uHalf"),
    centre: at("uCentre"),
    tilt: at("uTilt"),
    radius: at("uRadius"),
    arc: at("uArc"),
    height: at("uHeight"),
    theta: at("uTheta"),
    eye: at("uEye"),
    cover: at("uCover"),
    opacity: at("uOpacity"),
  };
  gl.uniform1f(at("uSide"), side === "near" ? 1 : -1);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

  const sharpen = gl.getExtension("EXT_texture_filter_anisotropic");
  const images = new Map<number, { texture: WebGLTexture; aspect: number }>();

  return {
    setImage(index, image) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        gl.LINEAR_MIPMAP_LINEAR,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (sharpen)
        gl.texParameterf(
          gl.TEXTURE_2D,
          sharpen.TEXTURE_MAX_ANISOTROPY_EXT,
          4,
        );
      images.set(index, {
        texture,
        aspect: image.naturalWidth / image.naturalHeight,
      });
    },

    draw(view, cards) {
      // Two pixels a point is past what moving cards can show on a big screen.
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        view.width > 900 ? 1.5 : 2,
      );
      const width = Math.round(view.width * ratio);
      const height = Math.round(view.height * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.uniform2f(u.half, view.width / 2, view.height / 2);
      gl.uniform2f(
        u.centre,
        (view.cx / view.width) * 2 - 1,
        1 - (view.cy / view.height) * 2,
      );
      gl.uniform4f(
        u.tilt,
        Math.cos(view.pitch),
        Math.sin(view.pitch),
        Math.cos(view.roll),
        Math.sin(view.roll),
      );
      gl.uniform1f(u.radius, view.radius);
      gl.uniform1f(u.eye, view.radius * EYE);

      const cardAspect = (view.radius * view.arc) / view.cardHeight;
      cards.forEach((card, index) => {
        const image = images.get(index);
        if (!image) return;
        gl.bindTexture(gl.TEXTURE_2D, image.texture);
        gl.uniform2f(
          u.cover,
          Math.min(1, cardAspect / image.aspect),
          Math.min(1, image.aspect / cardAspect),
        );
        gl.uniform1f(u.theta, card.theta);
        gl.uniform1f(u.arc, view.arc * card.scale);
        gl.uniform1f(u.height, view.cardHeight * card.scale);
        gl.uniform1f(u.opacity, card.opacity * view.opacity);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2);
      });
    },

    // The context itself is left alone: React may mount again on this canvas,
    // and a canvas never gets a second context.
    destroy() {
      images.forEach(({ texture }) => gl.deleteTexture(texture));
      images.clear();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}
