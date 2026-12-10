// Runtime .slang -> WebGL2 GLSL ES 3.00 loader & compiler for Engine/Shaders/ParticleSpace/ScreensaverParticleRasterization.slang.
// Fetches the exact C++ Vulkan .slang shader source over HTTP and translates its functions & 7 entry points directly.

export const SLANG_CANDIDATE_URLS = [
  '../../../../Engine/Shaders/ParticleSpace/ScreensaverParticleRasterization.slang',
  '/Engine/Shaders/ParticleSpace/ScreensaverParticleRasterization.slang',
];

function findMatchingBrace(text, openBraceIdx) {
  let depth = 0;
  for (let i = openBraceIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error('Unmatched brace in .slang source');
}

function findMatchingParen(text, openParenIdx) {
  let depth = 0;
  for (let i = openParenIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error('Unmatched parenthesis in .slang source');
}

function replaceMulCalls(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const idx = src.indexOf('mul(', i);
    if (idx === -1) { out += src.slice(i); break; }
    if (idx > 0 && /[A-Za-z0-9_]/.test(src[idx - 1])) {
      out += src.slice(i, idx + 4);
      i = idx + 4;
      continue;
    }
    out += src.slice(i, idx);
    const open = idx + 3;
    const close = findMatchingParen(src, open);
    const inner = src.slice(open + 1, close);
    let depth = 0;
    let comma = -1;
    for (let k = 0; k < inner.length; k++) {
      const ch = inner[k];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === ',' && depth === 0) { comma = k; break; }
    }
    if (comma === -1) throw new Error('Malformed mul(...) in .slang source');
    const a = inner.slice(0, comma).trim();
    const b = inner.slice(comma + 1).trim();
    out += `(${a} * ${b})`;
    i = close + 1;
  }
  return out;
}

function slangCommonToGlsl(src) {
  let s = src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  s = replaceMulCalls(s);
  s = s.replace(/\bpublic\s+/g, '');
  s = s.replace(/static\s+const\s+(float[234]?)\s+(\w+)\s*\[\s*(\d+)\s*\]\s*=\s*\{([^;]+)\}\s*;/g,
    (_, ty, name, len, elems) => `const ${ty} ${name}[${len}] = ${ty}[${len}](${elems.trim()});`);
  s = s.replace(/\bstatic\s+const\b/g, 'const');
  s = s.replace(/\bfloat4x4\b/g, 'mat4');
  s = s.replace(/\bfloat4\b/g, 'vec4');
  s = s.replace(/\bfloat3\b/g, 'vec3');
  s = s.replace(/\bfloat2\b/g, 'vec2');
  s = s.replace(/\blerp\(/g, 'mix(');
  s = s.replace(/\bfrac\(/g, 'fract(');
  s = s.replace(/\batan2\(/g, 'atan(');
  s = s.replace(/\buParams\.(\w+)/g, 'uParams_$1');
  s = s.replace(/\b(SourceHdrTexture|GlareHalfTexture|GlareQuarterTexture)\.Sample\(/g, 'texture($1, ');
  return s;
}

function extractFunctionBody(slangText, fnName) {
  const re = new RegExp(`(?:\\[shader\\("[^"]+"\\)\\]\\s*)?[A-Za-z0-9_]+\\s+${fnName}\\s*\\([^)]*\\)(?:\\s*:\\s*[A-Za-z0-9_]+)?\\s*\\{`);
  const m = re.exec(slangText);
  if (!m) throw new Error(`Entry point ${fnName} not found in .slang source`);
  const braceStart = slangText.indexOf('{', m.index);
  const braceEnd = findMatchingBrace(slangText, braceStart);
  return {
    start: m.index,
    end: braceEnd + 1,
    body: slangText.slice(braceStart + 1, braceEnd),
  };
}

const UNIFORM_DECLS = `
uniform mat4 uParams_ViewProjection;
uniform vec4 uParams_ResolutionTimeScale;
uniform vec4 uParams_CameraOriginFocus;
uniform vec4 uParams_OpticsParameters;
uniform vec4 uParams_CountsVectorA;
uniform vec4 uParams_CountsVectorB;
uniform vec4 uParams_SceneAnchorVector;
uniform vec4 uParams_CompositeParameters;
uniform vec4 uParams_BlurStepDirection;
uniform sampler2D SourceHdrTexture;
uniform sampler2D GlareHalfTexture;
uniform sampler2D GlareQuarterTexture;
`;

export function transpileScreensaverSlangToGlsl(slangSource) {
  const mathStart = slangSource.indexOf('static const float kPi');
  const entryBanner = slangSource.indexOf('struct ScreensaverCapsuleVertexOutput');
  if (mathStart === -1 || entryBanner === -1) {
    throw new Error('Unexpected structure in ScreensaverParticleRasterization.slang');
  }

  const trailIdx = slangSource.indexOf('struct ParticleTrailSample');
  if (trailIdx === -1) {
    throw new Error('ParticleTrailSample not found in ScreensaverParticleRasterization.slang');
  }
  const backdropMathGlsl = slangCommonToGlsl(slangSource.slice(mathStart, trailIdx));
  const sharedMathGlsl = slangCommonToGlsl(slangSource.slice(mathStart, entryBanner));
  const afterCapsuleBanner = slangSource.slice(entryBanner);

  // Capsule Vertex
  const capVsRaw = extractFunctionBody(afterCapsuleBanner, 'ScreensaverCapsuleVertexEntry');
  let capVsBody = slangCommonToGlsl(capVsRaw.body)
    .replace(/\bScreensaverCapsuleVertexOutput\s+outVert\s*;/g, '')
    .replace(/\boutVert\.ClipPosition\s*=/g, 'gl_Position =')
    .replace(/\boutVert\.(\w+)/g, 'v_$1')
    .replace(/\breturn\s+outVert\s*;/g, 'return;');

  const capsuleVs = `#version 300 es
precision highp float;
precision highp int;
${UNIFORM_DECLS}
out vec3 v_Colour;
out vec2 v_LocalCoords;
out float v_HalfLength;
out float v_RadiusPx;
${sharedMathGlsl}
void main() {
  uint vertexId = uint(gl_VertexID);
  uint instanceId = uint(gl_InstanceID);
${capVsBody}
}`;

  // Capsule Fragment
  const capFsRaw = extractFunctionBody(afterCapsuleBanner, 'ScreensaverCapsuleFragmentEntry');
  let capFsBody = slangCommonToGlsl(capFsRaw.body)
    .replace(/\binVert\.(\w+)/g, 'v_$1')
    .replace(/\breturn\s+([^;]+);/g, '{ oFragColor = $1; return; }');

  const capsuleFs = `#version 300 es
precision highp float;
in vec3 v_Colour;
in vec2 v_LocalCoords;
in float v_HalfLength;
in float v_RadiusPx;
out vec4 oFragColor;
void main() {
${capFsBody}
}`;

  // Fullscreen Vertex
  const fullVsRaw = extractFunctionBody(afterCapsuleBanner, 'ScreensaverFullscreenVertexEntry');
  let fullVsBody = slangCommonToGlsl(fullVsRaw.body)
    .replace(/\bScreensaverFullscreenVertexOutput\s+outVert\s*;/g, '')
    .replace(/\boutVert\.ClipPosition\s*=/g, 'gl_Position =')
    .replace(/\boutVert\.(\w+)/g, 'v_$1')
    .replace(/\breturn\s+outVert\s*;/g, 'return;');

  const fullscreenVs = `#version 300 es
precision highp float;
out vec2 v_Uv;
void main() {
  uint vertexId = uint(gl_VertexID);
${fullVsBody}
}`;

  // Tonemap helpers right before TonemapCompositeFragmentEntry
  const acesIdx = afterCapsuleBanner.indexOf('float3 EvaluateAcesFilmicCurve');
  const tonemapIdx = afterCapsuleBanner.indexOf('ScreensaverTonemapCompositeFragmentEntry');
  const tonemapFnIdx = afterCapsuleBanner.lastIndexOf('[shader("fragment")]', tonemapIdx);
  const tonemapHelpersGlsl = slangCommonToGlsl(afterCapsuleBanner.slice(acesIdx, tonemapFnIdx));

  const buildFullscreenFs = (fnName, extraHelpers = '') => {
    const raw = extractFunctionBody(afterCapsuleBanner, fnName);
    const body = slangCommonToGlsl(raw.body)
      .replace(/\binVert\.ClipPosition\.xy\b/g, 'gl_FragCoord.xy')
      .replace(/\binVert\.(\w+)/g, 'v_$1')
      .replace(/\breturn\s+([^;]+);/g, '{ oFragColor = $1; return; }');
    return `#version 300 es
precision highp float;
${UNIFORM_DECLS}
in vec2 v_Uv;
out vec4 oFragColor;
${extraHelpers}
void main() {
${body}
}`;
  };

  return {
    capsuleVs,
    capsuleFs,
    fullscreenVs,
    backdropFs: buildFullscreenFs('ScreensaverBackdropFragmentEntry', backdropMathGlsl),
    glareFs: buildFullscreenFs('ScreensaverGlareThresholdFragmentEntry'),
    blurFs: buildFullscreenFs('ScreensaverGaussianBlurFragmentEntry'),
    compositeFs: buildFullscreenFs('ScreensaverTonemapCompositeFragmentEntry', tonemapHelpersGlsl),
  };
}

export async function fetchAndCompileScreensaverSlang(gl) {
  let sourceText = null;
  let loadedUrl = null;
  const errors = [];

  for (const url of SLANG_CANDIDATE_URLS) {
    try {
      const resp = await fetch(url, { cache: 'no-store' });
      if (resp.ok) {
        sourceText = await resp.text();
        loadedUrl = url;
        break;
      }
      errors.push(`${url}: HTTP ${resp.status}`);
    } catch (e) {
      errors.push(`${url}: ${e.message}`);
    }
  }
  if (!sourceText) {
    throw new Error(`Failed to fetch shared C++ shader ScreensaverParticleRasterization.slang (${errors.join('; ')})`);
  }

  const glsl = transpileScreensaverSlangToGlsl(sourceText);

  const compileStage = (type, src, label) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      console.error(`[slangLoader] Compile failed (${label}):`, log, src);
      throw new Error(`Slang->WebGL2 compile error in ${label}: ${log}`);
    }
    return sh;
  };

  const linkProg = (vsSrc, fsSrc, label) => {
    const p = gl.createProgram();
    gl.attachShader(p, compileStage(gl.VERTEX_SHADER, vsSrc, `${label}:vs`));
    gl.attachShader(p, compileStage(gl.FRAGMENT_SHADER, fsSrc, `${label}:fs`));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`Slang->WebGL2 link error in ${label}: ${gl.getProgramInfoLog(p)}`);
    }
    const u = {};
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  };

  const programs = {
    capsule: linkProg(glsl.capsuleVs, glsl.capsuleFs, 'ScreensaverCapsule'),
    backdrop: linkProg(glsl.fullscreenVs, glsl.backdropFs, 'ScreensaverBackdrop'),
    glare: linkProg(glsl.fullscreenVs, glsl.glareFs, 'ScreensaverGlareThreshold'),
    blur: linkProg(glsl.fullscreenVs, glsl.blurFs, 'ScreensaverGaussianBlur'),
    composite: linkProg(glsl.fullscreenVs, glsl.compositeFs, 'ScreensaverTonemapComposite'),
  };

  return {
    loadedUrl,
    byteLength: sourceText.length,
    glsl,
    programs,
  };
}
