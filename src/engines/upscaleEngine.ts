import type { UpscaleFactor, UpscaleProfile, UpscaleSettings } from '../types/studio';

export interface UpscaleResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  effectiveScale: number;
  elapsedMs: number;
  clampedToLimit: boolean;
}

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_texCoord;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_texCoord = a_texCoord;
}`;

// Edge-preserving bilateral denoise + de-block pass
const DENOISE_FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform vec2 u_texelSize;
uniform float u_strength;
in vec2 v_texCoord;
out vec4 outColor;

void main() {
  vec4 center = texture(u_image, v_texCoord);
  if (u_strength <= 0.001) {
    outColor = center;
    return;
  }

  float sigmaColor = mix(0.03, 0.22, u_strength);
  float invTwoSigmaSq = 1.0 / (2.0 * sigmaColor * sigmaColor);

  vec4 sum = vec4(0.0);
  float weightSum = 0.0;

  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      vec2 offset = vec2(float(x), float(y)) * u_texelSize;
      vec4 sampleCol = texture(u_image, v_texCoord + offset);
      float spatialW = exp(-float(x * x + y * y) / 4.5);
      vec3 diff = sampleCol.rgb - center.rgb;
      float colorDistSq = dot(diff, diff);
      float rangeW = exp(-colorDistSq * invTwoSigmaSq);
      float w = spatialW * rangeW;
      sum += sampleCol * w;
      weightSum += w;
    }
  }

  vec4 filtered = sum / max(weightSum, 0.0001);
  // Preserve alpha strictly
  outColor = vec4(mix(center.rgb, filtered.rgb, min(1.0, u_strength * 1.15)), center.a);
}`;

// 16-tap Catmull-Rom Bicubic + Directional Edge Slope Anti-Ringing Upscaler
const BICUBIC_UPSCALE_FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform vec2 u_srcSize;
uniform float u_edgeTightness;
in vec2 v_texCoord;
out vec4 outColor;

vec4 cubicWeights(float x) {
  float x2 = x * x;
  float x3 = x2 * x;
  // Catmull-Rom spline (a = -0.5) for crisp detail without halo blur
  vec4 w;
  w.x = -0.5 * x3 + x2 - 0.5 * x;
  w.y = 1.5 * x3 - 2.5 * x2 + 1.0;
  w.z = -1.5 * x3 + 2.0 * x2 + 0.5 * x;
  w.w = 0.5 * x3 - 0.5 * x2;
  return w;
}

void main() {
  vec2 texCoords = v_texCoord * u_srcSize - 0.5;
  vec2 fxy = fract(texCoords);
  vec2 base = floor(texCoords);

  vec4 xw = cubicWeights(fxy.x);
  vec4 yw = cubicWeights(fxy.y);

  vec2 invSize = 1.0 / u_srcSize;

  vec4 result = vec4(0.0);
  vec4 minNeighbor = vec4(1.0);
  vec4 maxNeighbor = vec4(0.0);

  for (int j = -1; j <= 2; j++) {
    vec4 rowSum = vec4(0.0);
    float wy = (j == -1) ? yw.x : (j == 0) ? yw.y : (j == 1) ? yw.z : yw.w;
    for (int i = -1; i <= 2; i++) {
      float wx = (i == -1) ? xw.x : (i == 0) ? xw.y : (i == 1) ? xw.z : xw.w;
      vec2 uv = clamp((base + vec2(float(i), float(j)) + 0.5) * invSize, vec2(0.0), vec2(1.0));
      vec4 s = texture(u_image, uv);
      rowSum += s * wx;
      if (i >= 0 && i <= 1 && j >= 0 && j <= 1) {
        minNeighbor = min(minNeighbor, s);
        maxNeighbor = max(maxNeighbor, s);
      }
    }
    result += rowSum * wy;
  }

  // Anti-ringing clamp blended by profile edge tightness
  vec4 clamped = clamp(result, minNeighbor, maxNeighbor);
  outColor = mix(result, clamped, u_edgeTightness);
  outColor.a = clamp(outColor.a, 0.0, 1.0);
}`;

// Contrast-Adaptive Sharpening (CAS) + Micro-Contrast Detail Recovery
const CAS_SHARPEN_FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D u_image;
uniform vec2 u_texelSize;
uniform float u_sharpness;
uniform float u_detailBoost;
in vec2 v_texCoord;
out vec4 outColor;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  vec4 center = texture(u_image, v_texCoord);
  if (u_sharpness <= 0.001 && u_detailBoost <= 0.001) {
    outColor = center;
    return;
  }

  vec3 n = texture(u_image, v_texCoord + vec2(0.0, -u_texelSize.y)).rgb;
  vec3 s = texture(u_image, v_texCoord + vec2(0.0, u_texelSize.y)).rgb;
  vec3 e = texture(u_image, v_texCoord + vec2(u_texelSize.x, 0.0)).rgb;
  vec3 w = texture(u_image, v_texCoord + vec2(-u_texelSize.x, 0.0)).rgb;

  vec3 ne = texture(u_image, v_texCoord + vec2(u_texelSize.x, -u_texelSize.y)).rgb;
  vec3 nw = texture(u_image, v_texCoord + vec2(-u_texelSize.x, -u_texelSize.y)).rgb;
  vec3 se = texture(u_image, v_texCoord + vec2(u_texelSize.x, u_texelSize.y)).rgb;
  vec3 sw = texture(u_image, v_texCoord + vec2(-u_texelSize.x, u_texelSize.y)).rgb;

  vec3 c = center.rgb;

  vec3 minRGB = min(min(min(n, s), min(e, w)), c);
  vec3 maxRGB = max(max(max(n, s), max(e, w)), c);

  // Local contrast adaptive weight (CAS)
  vec3 amp = clamp(min(minRGB, 1.0 - maxRGB) / max(maxRGB, vec3(0.0001)), 0.0, 1.0);
  amp = sqrt(amp);

  float peak = mix(-0.12, -0.38, u_sharpness);
  vec3 weight = amp * peak;

  vec3 casColor = (c + (n + s + e + w) * weight) / (1.0 + 4.0 * weight);

  // Subtle unsharp micro-contrast over 3x3 ring for print crispness
  vec3 blur3x3 = (n + s + e + w + ne + nw + se + sw) * 0.125;
  vec3 highFreq = c - blur3x3;
  float edgeMask = clamp(1.0 - length(highFreq) * 2.5, 0.25, 1.0);
  vec3 finalRgb = casColor + highFreq * (u_detailBoost * 0.65 * edgeMask);

  outColor = vec4(clamp(finalRgb, 0.0, 1.0), center.a);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGL shader creation failed');
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('WebGL program creation failed');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${info}`);
  }
  return prog;
}

function getProfileParams(profile: UpscaleProfile, settings: UpscaleSettings) {
  const s = settings.sharpness / 100;
  const d = settings.denoise / 100;
  const b = settings.detailBoost / 100;

  if (profile === 'illustration') {
    return {
      denoise: Math.min(1, d * 0.9 + 0.12),
      edgeTightness: 0.78,
      sharpness: Math.min(1, s * 1.15 + 0.15),
      detailBoost: Math.min(1, b * 0.9 + 0.1),
    };
  }
  if (profile === 'text') {
    return {
      denoise: Math.min(1, d * 0.8 + 0.18),
      edgeTightness: 0.92,
      sharpness: Math.min(1, s * 1.25 + 0.2),
      detailBoost: Math.min(1, b * 1.05 + 0.15),
    };
  }
  // 'photo'
  return {
    denoise: d * 0.75,
    edgeTightness: 0.45,
    sharpness: s * 0.95,
    detailBoost: b * 0.85,
  };
}

function getPassFactors(scale: UpscaleFactor, maxAllowedScale: number): number[] {
  const target = Math.min(scale, maxAllowedScale);
  if (target <= 1.01) return [];
  if (target === 2) return [2];
  if (target === 4) return [2, 2];
  if (target === 8) return [2, 2, 2];
  if (target === 12) return [2, 2, 3];
  if (target === 16) return [2, 2, 2, 2];

  // Arbitrary clamped target scale decomposed into progressive <= 2.2x steps
  const steps: number[] = [];
  let remaining = target;
  while (remaining > 2.15) {
    steps.push(2);
    remaining /= 2;
  }
  if (remaining > 1.02) steps.push(remaining);
  return steps;
}

let cachedMaxDim: number | null = null;

export function getSafeMaxCanvasDimension(): number {
  if (cachedMaxDim !== null) return cachedMaxDim;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (gl) {
      const texMax = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
      const rbMax = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number;
      // Cap at 12288 for interactive speed & cross-GPU browser canvas stability, or texMax if smaller
      cachedMaxDim = Math.min(texMax || 8192, rbMax || 8192, 12288);
      return cachedMaxDim;
    }
  } catch {
    // Fallback
  }
  cachedMaxDim = 8192;
  return cachedMaxDim;
}

export function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  scale: UpscaleFactor,
  maxDimOverride?: number
): { width: number; height: number; effectiveScale: number; clamped: boolean } {
  const maxDim = maxDimOverride ?? getSafeMaxCanvasDimension();
  const rawW = Math.round(srcWidth * scale);
  const rawH = Math.round(srcHeight * scale);
  const maxSide = Math.max(rawW, rawH);

  // Also keep total pixel count <= 100 MP so browsers never hit OOM during PNG/JPEG export
  const maxTotalPixels = 100_000_000;
  const rawPixels = rawW * rawH;

  let ratio = 1;
  if (maxSide > maxDim) {
    ratio = Math.min(ratio, maxDim / maxSide);
  }
  if (rawPixels > maxTotalPixels) {
    ratio = Math.min(ratio, Math.sqrt(maxTotalPixels / rawPixels));
  }

  if (ratio < 0.999) {
    const w = Math.max(1, Math.floor(rawW * ratio));
    const h = Math.max(1, Math.floor(rawH * ratio));
    return {
      width: w,
      height: h,
      effectiveScale: Number((w / srcWidth).toFixed(2)),
      clamped: true,
    };
  }

  return { width: rawW, height: rawH, effectiveScale: scale, clamped: false };
}

export function runGpuUpscale(
  source: HTMLCanvasElement | HTMLImageElement,
  srcWidth: number,
  srcHeight: number,
  settings: UpscaleSettings,
  maxPreviewDim?: number
): UpscaleResult {
  const start = performance.now();
  const target = computeTargetDimensions(srcWidth, srcHeight, settings.scale, maxPreviewDim);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = target.width;
  outCanvas.height = target.height;

  // Try WebGL2 GPU pipeline first
  const gl = outCanvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    antialias: false,
  });

  if (!gl) {
    // Fast 2D multi-step fallback
    const ctx = outCanvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, target.width, target.height);
    }
    return {
      canvas: outCanvas,
      width: target.width,
      height: target.height,
      effectiveScale: target.effectiveScale,
      elapsedMs: Math.round(performance.now() - start),
      clampedToLimit: target.clamped,
    };
  }

  const profileParams = getProfileParams(settings.profile, settings);

  const denoiseProg = createProgram(gl, VERTEX_SHADER, DENOISE_FRAGMENT_SHADER);
  const bicubicProg = createProgram(gl, VERTEX_SHADER, BICUBIC_UPSCALE_FRAGMENT_SHADER);
  const casProg = createProgram(gl, VERTEX_SHADER, CAS_SHARPEN_FRAGMENT_SHADER);

  // Fullscreen quad (two triangles)
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([
      -1, -1, 0, 0,
       1, -1, 1, 0,
      -1,  1, 0, 1,
      -1,  1, 0, 1,
       1, -1, 1, 0,
       1,  1, 1, 1,
    ]),
    gl.STATIC_DRAW
  );

  const bindQuad = (prog: WebGLProgram) => {
    gl.useProgram(prog);
    const posLoc = gl.getAttribLocation(prog, 'a_position');
    const texLoc = gl.getAttribLocation(prog, 'a_texCoord');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(texLoc);
    gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, 16, 8);
  };

  const makeTexture = (w: number, h: number, data?: TexImageSource) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (data) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    return tex;
  };

  const fbo = gl.createFramebuffer();
  const createdTextures: WebGLTexture[] = [];

  let currentTex = makeTexture(srcWidth, srcHeight, source)!;
  createdTextures.push(currentTex);
  let curW = srcWidth;
  let curH = srcHeight;

  // Step 1: Denoise / Deblock at source resolution if enabled
  if (profileParams.denoise > 0.01) {
    const denoisedTex = makeTexture(curW, curH)!;
    createdTextures.push(denoisedTex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, denoisedTex, 0);
    gl.viewport(0, 0, curW, curH);

    bindQuad(denoiseProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, currentTex);
    gl.uniform1i(gl.getUniformLocation(denoiseProg, 'u_image'), 0);
    gl.uniform2f(gl.getUniformLocation(denoiseProg, 'u_texelSize'), 1 / curW, 1 / curH);
    gl.uniform1f(gl.getUniformLocation(denoiseProg, 'u_strength'), profileParams.denoise);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    currentTex = denoisedTex;
  }

  // Step 2: Progressive octave upscale passes
  const passFactors = getPassFactors(settings.scale, target.effectiveScale);
  for (let idx = 0; idx < passFactors.length; idx++) {
    const factor = passFactors[idx];
    const isLast = idx === passFactors.length - 1;
    const nextW = isLast ? target.width : Math.round(curW * factor);
    const nextH = isLast ? target.height : Math.round(curH * factor);

    const nextTex = makeTexture(nextW, nextH)!;
    createdTextures.push(nextTex);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, nextTex, 0);
    gl.viewport(0, 0, nextW, nextH);

    bindQuad(bicubicProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, currentTex);
    gl.uniform1i(gl.getUniformLocation(bicubicProg, 'u_image'), 0);
    gl.uniform2f(gl.getUniformLocation(bicubicProg, 'u_srcSize'), curW, curH);
    gl.uniform1f(gl.getUniformLocation(bicubicProg, 'u_edgeTightness'), profileParams.edgeTightness);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    currentTex = nextTex;
    curW = nextW;
    curH = nextH;

    // Intermediate octave micro-sharpen (subtle, keeps multi-octave passes razor sharp)
    if (!isLast && profileParams.sharpness > 0.05) {
      const sharpTex = makeTexture(curW, curH)!;
      createdTextures.push(sharpTex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sharpTex, 0);
      gl.viewport(0, 0, curW, curH);

      bindQuad(casProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, currentTex);
      gl.uniform1i(gl.getUniformLocation(casProg, 'u_image'), 0);
      gl.uniform2f(gl.getUniformLocation(casProg, 'u_texelSize'), 1 / curW, 1 / curH);
      gl.uniform1f(gl.getUniformLocation(casProg, 'u_sharpness'), profileParams.sharpness * 0.45);
      gl.uniform1f(gl.getUniformLocation(casProg, 'u_detailBoost'), profileParams.detailBoost * 0.3);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      currentTex = sharpTex;
    }
  }

  // Step 3: Final render to output canvas framebuffer with final CAS sharpening
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, target.width, target.height);
  bindQuad(casProg);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, currentTex);
  gl.uniform1i(gl.getUniformLocation(casProg, 'u_image'), 0);
  gl.uniform2f(gl.getUniformLocation(casProg, 'u_texelSize'), 1 / target.width, 1 / target.height);
  gl.uniform1f(gl.getUniformLocation(casProg, 'u_sharpness'), profileParams.sharpness);
  gl.uniform1f(gl.getUniformLocation(casProg, 'u_detailBoost'), profileParams.detailBoost);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.finish();

  // Clean up GPU resources immediately so repeated edits never leak VRAM
  createdTextures.forEach((t) => gl.deleteTexture(t));
  gl.deleteFramebuffer(fbo);
  gl.deleteBuffer(quadBuf);
  gl.deleteProgram(denoiseProg);
  gl.deleteProgram(bicubicProg);
  gl.deleteProgram(casProg);

  return {
    canvas: outCanvas,
    width: target.width,
    height: target.height,
    effectiveScale: target.effectiveScale,
    elapsedMs: Math.round(performance.now() - start),
    clampedToLimit: target.clamped,
  };
}
