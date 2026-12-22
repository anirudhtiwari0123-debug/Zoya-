import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EMOTION_META } from "../services/emotionEngine";
import type { AvatarEmotion, AvatarGesture, VoiceAssistantState } from "../types/zoya";

/** Background-removed 3x3 transparent-alpha WebP atlas extracted from the uploaded character GIF */
export const ZOYA_ATLAS_URL = "/assets/aistudio/zoya_sprites/zoya_atlas.webp";
/** Background-removed single Namaste resting PNG for zero-black-screen fallback */
export const ZOYA_FALLBACK_URL = "/assets/aistudio/zoya_sprites/sprite_00.png";

/*
 * Sprite Atlas Grid (3 cols x 3 rows, cell size 439 x 388, aspect = 1.1314):
 *   0 = Namaste / Greeting / Listening (eyes straight ahead, closed smile)
 *   1 = Wave / Bye / Hi (right hand waving, open speaking smile)
 *   2 = Heart Hands / Happy Laugh (joyful closed smiling eyes)
 *   3 = Thinking / Curious (finger on chin, head tilted slightly)
 *   4 = Explaining / Answering (pointing warmly, open speaking smile)
 *   5 = Open Welcoming Arms / Speaking (both arms open, wide speaking smile)
 *   6 = Real Closed Eyes Blink / Gratitude / Thanks (hands over heart)
 *   7 = Excitement / Cheering (both fists raised)
 *   8 = Cute Wink + Floating Red Heart
 */
const SPRITE_CLOSED_BLINK_INDEX = 6;

export interface ZoyaLiveAvatar3DProps {
  state: VoiceAssistantState;
  emotion: AvatarEmotion;
  gesture?: AvatarGesture;
  isLaughing?: boolean;
  animationEnabled?: boolean;
  /** Normalized face direction from active camera tracking (-1..1). null when camera is off. */
  userGaze?: { x: number; y: number } | null;
  getAudioLevels?: () => { inLevel: number; outLevel: number; bins: number[] };
  size?: "stage" | "showcase";
  onClick?: () => void;
}

const _colorA = new THREE.Color();
const _colorB = new THREE.Color();

function createSparkleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(255, 245, 250, 1)");
    grad.addColorStop(0.28, "rgba(253, 210, 235, 0.72)");
    grad.addColorStop(0.6, "rgba(251, 191, 36, 0.2)");
    grad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement("canvas");
    const gl = probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function pickTargetSpriteIndex(params: {
  state: VoiceAssistantState;
  emotion: AvatarEmotion;
  gesture: AvatarGesture;
  isLaughing: boolean;
  elapsed: number;
}): number {
  const { state, emotion, gesture, isLaughing, elapsed } = params;

  // 1. Explicit gesture commands (Namaste, Thanks, Bye, Heart, Cheer, Wink, Thinking)
  if (gesture === "bye" || gesture === "wave") return 1;
  if (gesture === "thanks") return 6;
  if (gesture === "heart") return 2;
  if (gesture === "cheer") return 7;
  if (gesture === "wink") return 8;
  if (gesture === "thinking") return 3;

  // 2. Live conversational states
  if (state === "THINKING" || state === "CONNECTING") return 3;
  if (state === "ERROR") return 6;
  if (state === "SPEAKING") {
    if (isLaughing) return 2;
    if (emotion === "excitement") return 7;
    if (emotion === "confusion") return 3;
    // Natural, calm conversational hand gesture cycling every ~4.5s while talking
    const cycle = Math.floor(elapsed / 4.5) % 3;
    return cycle === 0 ? 5 : cycle === 1 ? 4 : 0;
  }

  // 3. Listening / Idle (always attentive, looking straight ahead at the user!)
  if (gesture === "namaste") return 0;
  if (isLaughing) return 2;
  if (emotion === "excitement") return 7;
  if (emotion === "confusion") return 3;
  return 0; // Namaste / sweet closed smile looking forward
}

function cellOffset(index: number): [number, number] {
  const col = index % 3;
  const row = Math.floor(index / 3); // 0=top row, 2=bottom row
  return [col / 3, (2 - row) / 3];
}

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBreath;
  uniform float uHeadYaw;
  uniform float uHeadPitch;
  uniform float uHeadRoll;
  uniform float uBodySway;
  uniform float uBounce;
  uniform float uWaveMotion;
  uniform float uNamasteBow;

  varying vec2 vCellUv;
  varying float vHeadMask;

  float ellipseWeight(vec2 p, vec2 center, vec2 rad) {
    vec2 d = (p - center) / rad;
    return clamp(1.0 - dot(d, d), 0.0, 1.0);
  }

  void main() {
    vCellUv = uv;
    vec3 pos = position;

    // 2.5D anatomical depth relief matching uploaded 439x388 portrait
    float headDome = ellipseWeight(uv, vec2(0.50, 0.65), vec2(0.28, 0.30));
    float faceDome = ellipseWeight(uv, vec2(0.50, 0.57), vec2(0.20, 0.21));
    float noseTip  = ellipseWeight(uv, vec2(0.50, 0.50), vec2(0.06, 0.05));
    float torso    = ellipseWeight(uv, vec2(0.50, 0.24), vec2(0.32, 0.26));
    float depth = headDome * 0.22 + faceDome * 0.14 + noseTip * 0.045 + torso * 0.12;

    // Smooth head pivot region (keeps shoulders stable during subtle head movement)
    float headMask = smoothstep(0.04, 0.85, ellipseWeight(uv, vec2(0.50, 0.66), vec2(0.36, 0.32)));
    headMask *= smoothstep(0.29, 0.42, uv.y);

    // Gentle living breathing
    float chestMask = smoothstep(0.0, 1.0, ellipseWeight(uv, vec2(0.50, 0.27), vec2(0.34, 0.24)));
    pos.y += uBreath * 0.017 * (chestMask + 0.35 * headMask);
    pos.z += uBreath * 0.022 * chestMask;
    pos.x *= 1.0 + uBreath * 0.008 * chestMask;

    // Smooth 3D head turn / tilt / nod / Namaste bow
    vec3 headPivot = vec3(0.0, -0.05, 0.06);
    vec3 rel = pos - headPivot;
    float pitch = uHeadPitch - uNamasteBow * 0.085;
    float cy = cos(uHeadYaw * headMask);
    float sy = sin(uHeadYaw * headMask);
    float cp = cos(pitch * headMask);
    float sp = sin(pitch * headMask);
    float cr = cos(uHeadRoll * headMask);
    float sr = sin(uHeadRoll * headMask);

    vec3 r1 = vec3(rel.x * cy + (rel.z + depth) * sy, rel.y, -rel.x * sy + (rel.z + depth) * cy);
    vec3 r2 = vec3(r1.x, r1.y * cp - r1.z * sp, r1.y * sp + r1.z * cp);
    vec3 r3 = vec3(r2.x * cr - r2.y * sr, r2.x * sr + r2.y * cr, r2.z);
    pos = mix(vec3(pos.x, pos.y, pos.z + depth), headPivot + r3, headMask);

    // Subtle waving motion on raised left/right hand zones when Bye/Wave pose is active
    float leftHandZone = (1.0 - smoothstep(0.26, 0.42, uv.x)) * smoothstep(0.24, 0.56, uv.y) * (1.0 - smoothstep(0.60, 0.72, uv.y));
    pos.x += sin(uTime * 6.8) * 0.032 * uWaveMotion * leftHandZone;
    pos.y += cos(uTime * 6.8) * 0.014 * uWaveMotion * leftHandZone;

    // Gentle living body sway & joyful laugh bounce
    float upperFade = smoothstep(0.02, 0.55, uv.y);
    pos.x += uBodySway * 0.022 * upperFade;
    pos.y += uBounce * 0.024 * (headMask + 0.45 * chestMask);

    // Subtle breeze on dupatta outer edges
    float dupMask = (smoothstep(0.18, 0.02, uv.x) + smoothstep(0.82, 0.98, uv.x)) * (1.0 - smoothstep(0.55, 0.80, uv.y));
    pos.x += sin(uTime * 1.4 + uv.y * 5.0) * 0.010 * dupMask;

    vHeadMask = headMask;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec2 uOffsetA;
  uniform vec2 uOffsetB;
  uniform float uBlend;
  uniform vec2 uBlinkOffset;
  uniform float uBlink;
  uniform float uAllowOverlayBlink;
  uniform vec2 uEyeOffset;
  uniform float uMouthOpen;
  uniform float uMouthWide;
  uniform float uMouthSmile;
  uniform float uBlush;
  uniform float uSpeakEnergy;
  uniform float uIsClosedPose; // 1.0 when pose already has closed eyes (2, 6, 8)
  uniform float uIsOpenMouthPose; // 1.0 when pose already has open smiling mouth (1, 2, 4, 5, 7)
  uniform vec3 uAuraColor;
  uniform vec3 uSecondaryColor;
  uniform float uTime;

  varying vec2 vCellUv;
  varying float vHeadMask;

  float softEllipse(vec2 p, vec2 c, vec2 r, float edgeSoft) {
    float nd = length((p - c) / r);
    return 1.0 - smoothstep(1.0 - edgeSoft, 1.0, nd);
  }

  vec2 toAtlas(vec2 cellUv, vec2 off) {
    // Clamp slightly inside cell edges so adjacent sprites never bleed!
    vec2 safe = clamp(cellUv, vec2(0.004), vec2(0.996));
    return off + safe * vec2(0.333333, 0.333333);
  }

  void main() {
    vec2 uv = vCellUv;

    // 1. Subtle natural iris eye-gaze shift (looking straight ahead by default; tracks camera face when ON)
    vec2 lEyeC = vec2(0.376, 0.592);
    vec2 rEyeC = vec2(0.622, 0.606);
    float lIris = softEllipse(uv, lEyeC, vec2(0.068, 0.055), 0.42) * (1.0 - uIsClosedPose);
    float rIris = softEllipse(uv, rEyeC, vec2(0.066, 0.055), 0.42) * (1.0 - uIsClosedPose);
    uv -= uEyeOffset * vec2(0.011, 0.007) * (lIris + rIris);

    // 2. Subtle smiling mouth corner curve lift
    vec2 mouthC = vec2(0.498, 0.433);
    float smileZone = softEllipse(uv, mouthC, vec2(0.075, 0.036), 0.55);
    float corner = pow(clamp(abs(uv.x - mouthC.x) / 0.055, 0.0, 1.0), 1.5);
    uv.y -= uMouthSmile * 0.006 * smileZone * corner;

    // 3. Real-time audio-driven lip-sync viseme warp (stretches mouth smoothly open/wide per syllable!)
    vec2 mLocal = uv - mouthC;
    if (uMouthOpen > 0.02 || abs(uMouthWide) > 0.02) {
      float lipZone = softEllipse(vCellUv, mouthC, vec2(0.072, 0.048), 0.55);
      // Scale vertical mouth cavity based on live audio energy (A/O vs closed M)
      float openFactor = mix(1.0, 1.0 + uMouthOpen * 0.72, uIsOpenMouthPose);
      uv.y = mix(uv.y, mouthC.y + mLocal.y / max(openFactor, 0.65), lipZone * uIsOpenMouthPose);
      // Slight horizontal stretch for E/I/smile visemes
      uv.x = mix(uv.x, mouthC.x + mLocal.x / (1.0 + uMouthWide * 0.22), lipZone);
    }

    // 4. Dual-pose smooth cross-fade sampling (zero flicker / zero hard popping!)
    vec4 texA = texture2D(uAtlas, toAtlas(uv, uOffsetA));
    vec4 texB = texture2D(uAtlas, toAtlas(uv, uOffsetB));
    vec4 sampleCol = mix(texA, texB, uBlend);

    // 5. REAL ILLUSTRATED BLINK: blend ONLY the closed-eyelid region from sprite_06!
    if (uBlink > 0.02 && uAllowOverlayBlink > 0.5) {
      float lBlinkMask = softEllipse(vCellUv, vec2(0.378, 0.592), vec2(0.098, 0.072), 0.35);
      float rBlinkMask = softEllipse(vCellUv, vec2(0.620, 0.606), vec2(0.098, 0.072), 0.35);
      float eyeMask = clamp(lBlinkMask + rBlinkMask, 0.0, 1.0);
      vec4 blinkTex = texture2D(uAtlas, toAtlas(vCellUv, uBlinkOffset));
      float blinkAlpha = uBlink * eyeMask * blinkTex.a;
      sampleCol.rgb = mix(sampleCol.rgb, blinkTex.rgb, blinkAlpha);
    }

    vec3 col = sampleCol.rgb;
    float alpha = sampleCol.a;

    // 6. Dynamic inner-mouth viseme shaping on closed-mouth poses (e.g. Namaste sprite_00 while starting to speak)
    if (uMouthOpen > 0.035 && uIsOpenMouthPose < 0.5) {
      float halfW = mix(0.032, 0.044 + uMouthWide * 0.012, uMouthOpen);
      float halfH = mix(0.002, 0.024, uMouthOpen);
      vec2 d = vec2((vCellUv.x - mouthC.x) / halfW, (vCellUv.y - (mouthC.y - 0.004)) / halfH);
      d.y -= (d.x * d.x) * 0.22;
      float inside = 1.0 - smoothstep(0.65, 1.02, length(d));
      vec3 cavity = vec3(0.28, 0.036, 0.072);
      float tongue = smoothstep(0.18, -0.82, d.y) * (1.0 - smoothstep(0.0, 0.85, abs(d.x)));
      cavity = mix(cavity, vec3(0.64, 0.16, 0.22), tongue * 0.72 * smoothstep(0.22, 0.75, uMouthOpen));
      float teeth = smoothstep(0.32, 0.68, d.y) * (1.0 - smoothstep(0.35, 0.8, abs(d.x)));
      cavity = mix(cavity, vec3(0.92, 0.86, 0.84), teeth * 0.52 * smoothstep(0.28, 0.65, uMouthOpen));
      col = mix(col, cavity, inside * smoothstep(0.03, 0.22, uMouthOpen) * 0.94);
    }

    // 7. Gentle closing dip on already-open-mouth poses during silent pauses between spoken syllables
    if (uIsOpenMouthPose > 0.5 && uMouthOpen < 0.20) {
      float closeFactor = (0.20 - uMouthOpen) / 0.20;
      float mMask = softEllipse(vCellUv, mouthC, vec2(0.056, 0.024), 0.45);
      vec3 lipClosed = vec3(0.76, 0.22, 0.30);
      col = mix(col, lipClosed, mMask * closeFactor * 0.55);
    }

    // 8. Soft rosy cheek glow on happiness / excitement / laughter
    float lCheek = softEllipse(vCellUv, vec2(0.34, 0.46), vec2(0.078, 0.052), 0.8);
    float rCheek = softEllipse(vCellUv, vec2(0.66, 0.47), vec2(0.078, 0.052), 0.8);
    col += vec3(0.11, 0.018, 0.045) * (lCheek + rCheek) * uBlush;

    // 9. Very soft devotional rim luminescence reacting to speaking energy
    float rimLight = smoothstep(0.35, 0.95, length((vCellUv - vec2(0.5, 0.55)) * 1.9)) * vHeadMask;
    vec3 glowCol = mix(uAuraColor, uSecondaryColor, 0.5 + 0.5 * sin(uTime * 0.9));
    col += glowCol * rimLight * (0.04 + uSpeakEnergy * 0.09) * alpha;

    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

export function ZoyaLiveAvatar3D({
  state,
  emotion,
  gesture = "none",
  isLaughing = false,
  animationEnabled = true,
  userGaze = null,
  getAudioLevels,
  size = "stage",
  onClick,
}: ZoyaLiveAvatar3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fallbackMode, setFallbackMode] = useState(false);

  const propsRef = useRef({
    state,
    emotion,
    gesture,
    isLaughing,
    animationEnabled,
    userGaze,
    getAudioLevels,
  });
  propsRef.current = {
    state,
    emotion,
    gesture,
    isLaughing,
    animationEnabled,
    userGaze,
    getAudioLevels,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let atlasTex: THREE.Texture | null = null;
    let sparkleTex: THREE.CanvasTexture | null = null;

    const isSoftwareGl = detectSoftwareGl();

    try {
      const scene = new THREE.Scene();
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);

      const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 20);
      camera.position.set(0, 0.0, 3.35);

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";
      container.innerHTML = "";
      container.appendChild(renderer.domElement);

      const onContextLost = (e: Event) => {
        e.preventDefault();
        if (!disposed) setFallbackMode(true);
      };
      const onContextRestored = () => {
        if (!disposed) setFallbackMode(false);
      };
      renderer.domElement.addEventListener("webglcontextlost", onContextLost);
      renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

      // Soft ambient devotional aura halo behind the transparent character
      const haloGeo = new THREE.PlaneGeometry(2.55, 2.55, 1, 1);
      const haloMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColorA: { value: new THREE.Color(EMOTION_META[propsRef.current.emotion].auraHex) },
          uColorB: { value: new THREE.Color(EMOTION_META[propsRef.current.emotion].secondaryHex) },
          uIntensity: { value: 0.34 },
          uTime: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform float uIntensity;
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float d = length(vUv - 0.5) * 2.0;
            float core = exp(-d * d * 2.3);
            float ring = exp(-pow((d - 0.72) / 0.16, 2.0)) * 0.45;
            vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(uTime * 0.7 + vUv.x * 3.0));
            float a = (core * 0.44 + ring) * uIntensity * (1.0 - smoothstep(0.86, 1.0, d));
            gl_FragColor = vec4(col, a);
          }
        `,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.position.set(0, 0.02, -0.35);
      scene.add(haloMesh);

      // Delicate floating sparkle particles
      const sparkleCount = 24;
      const spPos = new Float32Array(sparkleCount * 3);
      for (let i = 0; i < sparkleCount; i++) {
        const angle = (i / sparkleCount) * Math.PI * 2 + (i % 3) * 0.25;
        const radius = 0.88 + (i % 5) * 0.09;
        spPos[i * 3] = Math.cos(angle) * radius;
        spPos[i * 3 + 1] = Math.sin(angle) * radius * 0.88;
        spPos[i * 3 + 2] = -0.18 + (i % 4) * 0.08;
      }
      const sparkleGeo = new THREE.BufferGeometry();
      sparkleGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
      sparkleTex = createSparkleTexture();
      const sparkleMat = new THREE.PointsMaterial({
        map: sparkleTex,
        color: new THREE.Color("#fde68a"),
        size: 0.09,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sparkles = new THREE.Points(sparkleGeo, sparkleMat);
      sparkles.frustumCulled = false;
      scene.add(sparkles);

      // Portrait geometry matching exact 439 x 388 cell aspect ratio (1.1314)
      const cellAspect = 439 / 388;
      const portraitH = 1.98;
      const portraitGeo = new THREE.PlaneGeometry(portraitH * cellAspect, portraitH, 56, 56);
      const maxAniso = renderer.capabilities.getMaxAnisotropy();

      const [blinkOx, blinkOy] = cellOffset(SPRITE_CLOSED_BLINK_INDEX);
      const [initOx, initOy] = cellOffset(0);

      const portraitMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uAtlas: { value: null },
          uOffsetA: { value: new THREE.Vector2(initOx, initOy) },
          uOffsetB: { value: new THREE.Vector2(initOx, initOy) },
          uBlend: { value: 0 },
          uBlinkOffset: { value: new THREE.Vector2(blinkOx, blinkOy) },
          uBlink: { value: 0 },
          uAllowOverlayBlink: { value: 1 },
          uEyeOffset: { value: new THREE.Vector2(0, 0) },
          uMouthOpen: { value: 0 },
          uMouthWide: { value: 0 },
          uMouthSmile: { value: 0.2 },
          uBlush: { value: 0.1 },
          uSpeakEnergy: { value: 0 },
          uIsClosedPose: { value: 0 },
          uIsOpenMouthPose: { value: 0 },
          uAuraColor: { value: new THREE.Color(EMOTION_META[propsRef.current.emotion].auraHex) },
          uSecondaryColor: { value: new THREE.Color(EMOTION_META[propsRef.current.emotion].secondaryHex) },
          uTime: { value: 0 },
          uBreath: { value: 0 },
          uHeadYaw: { value: 0 },
          uHeadPitch: { value: 0 },
          uHeadRoll: { value: 0 },
          uBodySway: { value: 0 },
          uBounce: { value: 0 },
          uWaveMotion: { value: 0 },
          uNamasteBow: { value: 0 },
        },
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
      });

      const portraitMesh = new THREE.Mesh(portraitGeo, portraitMat);
      portraitMesh.visible = false;
      scene.add(portraitMesh);

      const loader = new THREE.TextureLoader();
      loader.load(
        ZOYA_ATLAS_URL,
        (tex) => {
          if (disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.generateMipmaps = false; // Zero atlas bleeding across sprite tiles!
          tex.anisotropy = maxAniso;
          tex.needsUpdate = true;
          atlasTex = tex;
          portraitMat.uniforms.uAtlas.value = tex;
          portraitMesh.visible = true;
          if (!isSoftwareGl && renderer) {
            renderer.compile(scene, camera);
          }
        },
        undefined,
        () => {
          if (!disposed) setFallbackMode(true);
        },
      );

      const resizeObserver = new ResizeObserver(() => {
        if (disposed || !renderer || !container) return;
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      });
      resizeObserver.observe(container);

      // Smooth damped animation state (zero GC allocations inside render loop)
      let prevTime = performance.now();
      let elapsed = 0;
      let nextBlinkWall = Date.now() + 2600;
      let blinkStartWall = 0;
      let doubleBlinkQueued = false;
      let blinkDuration = 165;

      let poseA = 0;
      let poseB = 0;
      let poseBlend = 0;

      let yaw = 0;
      let pitch = 0;
      let roll = 0;
      let eyeX = 0;
      let eyeY = 0;
      let mouthOpen = 0;
      let mouthWide = 0;
      let mouthSmile = 0.2;
      let blush = 0.1;
      let speakEnergy = 0;
      let bodySway = 0;
      let bounce = 0;
      let waveMotion = 0;
      let namasteBow = 0;
      let auraIntensity = 0.34;

      const afterDraw = (cb: () => void) => {
        if (!renderer || disposed) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync !== "function") {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const tick = () => {
        if (disposed || !renderer) return;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
        prevTime = now;

        const {
          state: activeState,
          emotion: activeEmotion,
          gesture: activeGesture,
          isLaughing: laughing,
          animationEnabled: enabled,
          userGaze: gaze,
          getAudioLevels: audioFn,
        } = propsRef.current;

        if (enabled) elapsed += dt;

        const wall = Date.now();
        const speaking = activeState === "SPEAKING";
        const listening = activeState === "LISTENING";
        const thinking = activeState === "THINKING" || activeState === "CONNECTING";
        const levels = audioFn?.() || { inLevel: 0, outLevel: 0, bins: [] };

        // 1. Choose target sprite pose and cross-fade smoothly
        const targetPose = enabled
          ? pickTargetSpriteIndex({
              state: activeState,
              emotion: activeEmotion,
              gesture: activeGesture,
              isLaughing: laughing,
              elapsed,
            })
          : 0;

        if (targetPose !== poseB) {
          if (poseBlend >= 0.85) {
            poseA = poseB;
            poseBlend = 0;
          } else if (poseBlend < 0.15) {
            poseBlend = 0;
          }
          poseB = targetPose;
        }
        poseBlend = Math.min(1, poseBlend + dt * 3.8);
        if (poseBlend >= 1) {
          poseA = poseB;
        }

        const activeDominant = poseBlend >= 0.5 ? poseB : poseA;
        const isClosedPose = activeDominant === 2 || activeDominant === 6 || activeDominant === 8 ? 1 : 0;
        const isOpenMouthPose =
          activeDominant === 1 || activeDominant === 2 || activeDominant === 4 || activeDominant === 5 || activeDominant === 7
            ? 1
            : 0;

        // 2. Real illustrated blink (overlays ONLY sprite_06's closed eyes onto open-eyed poses!)
        let blinkVal = 0;
        if (enabled && isClosedPose < 0.5) {
          if (wall >= nextBlinkWall && blinkStartWall === 0) {
            blinkStartWall = wall;
            blinkDuration = 145 + Math.random() * 55;
            doubleBlinkQueued = Math.random() < 0.22;
          }
          if (blinkStartWall > 0) {
            const p = (wall - blinkStartWall) / blinkDuration;
            if (p >= 1) {
              blinkStartWall = 0;
              if (doubleBlinkQueued) {
                doubleBlinkQueued = false;
                nextBlinkWall = wall + 125;
              } else {
                nextBlinkWall = wall + 3000 + Math.random() * 2600;
              }
            } else {
              blinkVal = Math.sin(Math.pow(p, 0.78) * Math.PI);
            }
          }
        }

        // 3. Real-time Audio-Driven Viseme Lip Sync (zero delay, returns to closed rest when silent!)
        let targetMouth = 0;
        let targetWide = 0;
        let targetEnergy = 0;
        if (enabled && speaking) {
          const outLv = levels.outLevel || 0;
          let lowBand = 0;
          let midBand = 0;
          if (levels.bins && levels.bins.length >= 10) {
            for (let b = 1; b < 5; b++) lowBand += levels.bins[b];
            lowBand /= 4;
            for (let b = 5; b < 10; b++) midBand += levels.bins[b];
            midBand /= 5;
          }
          const rhythmic =
            0.22 + 0.34 * Math.abs(Math.sin(elapsed * 9.2)) * (0.55 + 0.45 * Math.sin(elapsed * 3.1));
          const hasAudio = outLv > 0.012 || lowBand > 0.02 || midBand > 0.02;
          targetMouth = hasAudio
            ? THREE.MathUtils.clamp(Math.max(outLv * 4.2, lowBand * 1.65), 0.05, 1.0)
            : rhythmic;
          // Formant spread: higher mid-band energy -> wider smiling E/I shape; strong low-band -> taller rounded A/O!
          targetWide = hasAudio ? THREE.MathUtils.clamp((midBand - lowBand * 0.65) * 1.8, -0.45, 0.65) : Math.sin(elapsed * 5.2) * 0.25;
          targetEnergy = Math.min(1, Math.max(outLv * 2.8, 0.38));
        } else if (enabled && listening) {
          targetEnergy = Math.min(0.65, (levels.inLevel || 0) * 2.2);
          targetMouth = 0;
          targetWide = 0;
        }

        // 4. Natural forward-facing eye contact, head tilt, nodding, wave, and Namaste bow
        let targetYaw = 0;
        let targetPitch = 0;
        let targetRoll = 0;
        let targetEyeX = 0;
        let targetEyeY = 0;
        let targetSmile = 0.22;
        let targetBlush = 0.1;
        let targetBody = 0;
        let targetBounce = 0;
        let targetWave = 0;
        let targetBow = 0;

        if (enabled) {
          if (gaze) {
            targetEyeX = THREE.MathUtils.clamp(gaze.x * 1.05, -1, 1);
            targetEyeY = THREE.MathUtils.clamp(gaze.y * 0.9, -1, 1);
            targetYaw = THREE.MathUtils.clamp(gaze.x * 0.18, -0.18, 0.18);
            targetPitch = THREE.MathUtils.clamp(-gaze.y * 0.11, -0.11, 0.11);
          } else if (thinking) {
            targetEyeX = 0.38;
            targetEyeY = 0.24;
            targetYaw = 0.05;
            targetRoll = 0.06;
          } else {
            // Keep eyes looking warmly straight toward the user with very tiny natural micro-motion
            targetEyeX = Math.sin(elapsed * 0.55) * 0.14;
            targetEyeY = Math.sin(elapsed * 0.38) * 0.08;
            targetYaw = Math.sin(elapsed * 0.48) * (speaking ? 0.09 : 0.04);
          }

          if (activeGesture === "namaste" || activeGesture === "thanks") {
            targetBow = 0.55 + Math.sin(elapsed * 1.8) * 0.18;
          }
          if (activeGesture === "bye" || activeGesture === "wave" || activeDominant === 1) {
            targetWave = 1.0;
          }

          if (activeEmotion === "happiness" || laughing) {
            targetSmile = 0.72;
            targetBlush = laughing ? 0.62 : 0.38;
            targetBounce = laughing ? Math.sin(elapsed * 10.5) * 0.55 : 0;
          } else if (activeEmotion === "excitement") {
            targetSmile = 0.8;
            targetBlush = 0.5;
            targetBounce = Math.sin(elapsed * 7.2) * 0.38;
          } else if (activeEmotion === "sadness") {
            targetSmile = -0.25;
            targetBlush = 0.02;
          }

          if (speaking) {
            targetPitch += Math.sin(elapsed * 3.2) * 0.035 + targetMouth * 0.022;
            targetRoll += Math.sin(elapsed * 1.75) * 0.04;
            targetBody = Math.sin(elapsed * 1.35) * 0.52;
          } else if (listening) {
            targetRoll += -0.032 + Math.sin(elapsed * 0.9) * 0.02;
            targetPitch += Math.sin(elapsed * 1.6) * 0.026 + 0.015;
            targetBody = Math.sin(elapsed * 0.8) * 0.28;
          } else {
            targetRoll += Math.sin(elapsed * 0.68) * 0.025;
            targetBody = Math.sin(elapsed * 0.52) * 0.16;
          }
        }

        yaw = THREE.MathUtils.damp(yaw, targetYaw, 5.2, dt);
        pitch = THREE.MathUtils.damp(pitch, targetPitch, 5.8, dt);
        roll = THREE.MathUtils.damp(roll, targetRoll, 4.5, dt);
        eyeX = THREE.MathUtils.damp(eyeX, targetEyeX, 8.5, dt);
        eyeY = THREE.MathUtils.damp(eyeY, targetEyeY, 8.5, dt);
        mouthOpen = THREE.MathUtils.damp(mouthOpen, targetMouth, speaking ? 20 : 14, dt);
        mouthWide = THREE.MathUtils.damp(mouthWide, targetWide, 15, dt);
        mouthSmile = THREE.MathUtils.damp(mouthSmile, targetSmile, 5.0, dt);
        blush = THREE.MathUtils.damp(blush, targetBlush, 4.5, dt);
        speakEnergy = THREE.MathUtils.damp(speakEnergy, targetEnergy, 8.0, dt);
        bodySway = THREE.MathUtils.damp(bodySway, targetBody, 3.2, dt);
        bounce = THREE.MathUtils.damp(bounce, targetBounce, 10.0, dt);
        waveMotion = THREE.MathUtils.damp(waveMotion, targetWave, 6.0, dt);
        namasteBow = THREE.MathUtils.damp(namasteBow, targetBow, 4.0, dt);
        auraIntensity = THREE.MathUtils.damp(
          auraIntensity,
          speaking ? 0.56 + speakEnergy * 0.26 : listening ? 0.42 + speakEnergy * 0.16 : 0.32,
          4.0,
          dt,
        );

        const [ax, ay] = cellOffset(poseA);
        const [bx, by] = cellOffset(poseB);

        portraitMat.uniforms.uOffsetA.value.set(ax, ay);
        portraitMat.uniforms.uOffsetB.value.set(bx, by);
        portraitMat.uniforms.uBlend.value = poseBlend;
        portraitMat.uniforms.uBlink.value = blinkVal;
        portraitMat.uniforms.uAllowOverlayBlink.value = activeDominant === 0 || activeDominant === 1 || activeDominant === 4 || activeDominant === 5 || activeDominant === 7 ? 1 : 0;
        portraitMat.uniforms.uEyeOffset.value.set(eyeX, eyeY);
        portraitMat.uniforms.uMouthOpen.value = mouthOpen;
        portraitMat.uniforms.uMouthWide.value = mouthWide;
        portraitMat.uniforms.uMouthSmile.value = mouthSmile;
        portraitMat.uniforms.uBlush.value = blush;
        portraitMat.uniforms.uSpeakEnergy.value = speakEnergy;
        portraitMat.uniforms.uIsClosedPose.value = isClosedPose;
        portraitMat.uniforms.uIsOpenMouthPose.value = isOpenMouthPose;

        portraitMat.uniforms.uTime.value = elapsed;
        portraitMat.uniforms.uBreath.value = enabled ? Math.sin(elapsed * 1.65) : 0;
        portraitMat.uniforms.uHeadYaw.value = yaw;
        portraitMat.uniforms.uHeadPitch.value = pitch;
        portraitMat.uniforms.uHeadRoll.value = roll;
        portraitMat.uniforms.uBodySway.value = bodySway;
        portraitMat.uniforms.uBounce.value = bounce;
        portraitMat.uniforms.uWaveMotion.value = waveMotion;
        portraitMat.uniforms.uNamasteBow.value = namasteBow;

        const meta = EMOTION_META[activeEmotion];
        _colorA.set(meta.auraHex);
        _colorB.set(meta.secondaryHex);
        portraitMat.uniforms.uAuraColor.value.lerp(_colorA, 1 - Math.exp(-3.5 * dt));
        portraitMat.uniforms.uSecondaryColor.value.lerp(_colorB, 1 - Math.exp(-3.5 * dt));

        haloMat.uniforms.uTime.value = elapsed;
        haloMat.uniforms.uIntensity.value = auraIntensity;
        haloMat.uniforms.uColorA.value.lerp(_colorA, 1 - Math.exp(-3.5 * dt));
        haloMat.uniforms.uColorB.value.lerp(_colorB, 1 - Math.exp(-3.5 * dt));

        sparkles.rotation.z = elapsed * 0.05;
        sparkleMat.opacity = 0.42 + auraIntensity * 0.34;
        sparkleMat.color.lerp(_colorB, 1 - Math.exp(-2.0 * dt));

        renderer.render(scene, camera);

        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
      };

      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        renderer?.domElement.removeEventListener("webglcontextlost", onContextLost);
        renderer?.domElement.removeEventListener("webglcontextrestored", onContextRestored);
        portraitGeo.dispose();
        portraitMat.dispose();
        haloGeo.dispose();
        haloMat.dispose();
        sparkleGeo.dispose();
        sparkleMat.dispose();
        atlasTex?.dispose();
        sparkleTex?.dispose();
        renderer?.dispose();
      };
    } catch {
      setFallbackMode(true);
      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        atlasTex?.dispose();
        sparkleTex?.dispose();
        renderer?.dispose();
      };
    }
  }, []);

  const dim =
    size === "showcase"
      ? "w-[min(264px,calc(100vw-3rem))] h-[min(238px,36dvh)] sm:w-[350px] sm:h-[315px]"
      : "w-[min(244px,calc(100vw-2rem))] h-[min(220px,33dvh)] sm:w-[320px] sm:h-[288px] lg:w-[350px] lg:h-[315px]";

  const meta = EMOTION_META[emotion];

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`ZOYA AI Live Interactive Character (${meta.labelEn})`}
      className={`relative ${dim} flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 cursor-pointer select-none overflow-visible`}
    >
      {/* Subtle aura halo behind transparent character — NO backdrop-blur over WebGL */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 bottom-2 top-4 rounded-full transition-opacity duration-500"
        style={{
          background: `radial-gradient(circle at 50% 52%, ${meta.auraHex}28 0%, ${meta.secondaryHex}10 46%, transparent 72%)`,
        }}
      />

      {!fallbackMode ? (
        <div ref={mountRef} className="w-full h-full relative z-10 pointer-events-none" />
      ) : (
        <img
          src={ZOYA_FALLBACK_URL}
          alt="ZOYA AI Character"
          className="relative z-10 h-full w-auto object-contain drop-shadow-[0_14px_26px_rgba(244,114,182,0.3)]"
        />
      )}
    </button>
  );
}
