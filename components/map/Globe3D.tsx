'use client';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Line } from '@react-three/drei';
import * as THREE from 'three';
import type { IndexEntry, Locale, Species } from '@/lib/data/schema';
import { IUCN_PIN } from '@/lib/data/labels';
import { birdNameText } from '@/lib/i18n/birdName';
import { messagesFor } from '@/lib/i18n/messages';
import { cellCenter, cellToBoundaryLatLng, monthlyCells } from '@/lib/data/geo';
import { styledRoutes } from '@/lib/data/routes';
import { useMapStore } from '@/stores/mapStore';

interface Globe3DProps {
  species: IndexEntry[];
  detail: Species | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  locale: Locale;
}

const TEX_W = 2048;
const TEX_H = 1024;

/** 经纬度转球面坐标，与 three 的球体贴图 UV 对齐 */
function toVec(lat: number, lng: number, r: number): [number, number, number] {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lng + 180) * Math.PI) / 180;
  return [-(r * Math.sin(phi) * Math.cos(theta)), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)];
}

/** 地表覆盖贴图：森林、草原、沙漠、冰雪，海洋为深蓝 */
function useLandTexture() {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let alive = true;
    const loader = new THREE.TextureLoader();
    loader.load('/maps/globe-landcover.webp', (t) => {
      if (!alive) return t.dispose();
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      setTex(t);
    });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => () => tex?.dispose(), [tex]);
  return tex;
}

/** 由格子 id 得到 0-1 的稳定随机数，用于让斑块大小略有起伏 */
function seeded(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

type Rgb = [number, number, number];

/** 地图钉贴图：上浅下深的渐变水滴、白色圆心和一圈柔和投影，按颜色缓存 */
const PIN_W = 128;
const PIN_H = 160;
const PIN_TIP = 142;
const pinCache = new Map<string, THREE.Texture>();
function pinTexture(color: string) {
  const hit = pinCache.get(color);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = PIN_W;
  cv.height = PIN_H;
  const ctx = cv.getContext('2d')!;
  const cx = 64;
  const cy = 54;
  const r = 40;
  const d = PIN_TIP - 8 - cy;
  const shadow = ctx.createRadialGradient(cx, PIN_TIP, 0, cx, PIN_TIP, 30);
  shadow.addColorStop(0, 'rgba(20,32,44,0.38)');
  shadow.addColorStop(1, 'rgba(20,32,44,0)');
  ctx.save();
  ctx.translate(cx, PIN_TIP);
  ctx.scale(1, 0.32);
  ctx.translate(-cx, -PIN_TIP);
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(cx, PIN_TIP, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const base = new THREE.Color(color);
  const light = base.clone().lerp(new THREE.Color('#ffffff'), 0.38);
  const dark = base.clone().multiplyScalar(0.82);
  const grad = ctx.createLinearGradient(0, cy - r, 0, PIN_TIP);
  grad.addColorStop(0, '#' + light.getHexString());
  grad.addColorStop(0.55, '#' + base.getHexString());
  grad.addColorStop(1, '#' + dark.getHexString());
  const a = Math.acos(r / d);
  ctx.beginPath();
  ctx.moveTo(cx, PIN_TIP - 8);
  ctx.arc(cx, cy, r, Math.PI / 2 - a, Math.PI / 2 + a, true);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.stroke();
  ctx.fillStyle = 'rgba(251,248,241,0.96)';
  ctx.beginPath();
  ctx.arc(cx, cy, 15, 0, Math.PI * 2);
  ctx.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  pinCache.set(color, t);
  return t;
}
const PIN_CENTER: [number, number] = [0.5, (PIN_H - PIN_TIP) / PIN_H];
const PIN_SIZE = 0.042;


/** 把格子画成一片片边缘柔和的渐变斑块，重叠处自然加深 */
function paintCells(ctx: CanvasRenderingContext2D, cells: [string, number][], rgb: Rgb, strength: number) {
  const [r, g, b] = rgb;
  for (const [cell, v] of cells) {
    const [lat, lng] = cellCenter(cell);
    let deg = 0;
    for (const [vl, vg] of cellToBoundaryLatLng(cell)) {
      let dl = vg - lng;
      if (dl > 180) dl -= 360;
      if (dl < -180) dl += 360;
      deg = Math.max(deg, Math.hypot(vl - lat, dl * Math.cos((lat * Math.PI) / 180)));
    }
    const jit = 0.8 + seeded(cell) * 0.45;
    const ry = (deg * (TEX_H / 180)) * (1.25 + v * 0.9) * jit;
    const rx = ry / Math.max(0.18, Math.cos((lat * Math.PI) / 180));
    const x = ((lng + 180) / 360) * TEX_W;
    const y = ((90 - lat) / 180) * TEX_H;
    const a = strength * (0.18 + Math.pow(v, 0.8) * 0.72);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',' + a.toFixed(3) + ')');
    grad.addColorStop(0.5, 'rgba(' + r + ',' + g + ',' + b + ',' + (a * 0.45).toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    for (const dx of [0, -TEX_W, TEX_W]) {
      const cx = x + dx;
      if (cx + rx < 0 || cx - rx > TEX_W) continue;
      ctx.save();
      ctx.translate(cx, y);
      ctx.scale(rx, ry);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

/** 已选物种的分布密度贴图：全年为青色薄雾，当月为浅绿热区 */
function useDensityTexture(detail: Species | null, month: number) {
  const tex = useMemo(() => {
    if (!detail || typeof document === 'undefined') return null;
    const raw = document.createElement('canvas');
    raw.width = TEX_W;
    raw.height = TEX_H;
    const ctx = raw.getContext('2d');
    if (!ctx) return null;
    const monthly = monthlyCells(detail, month);
    paintCells(ctx, detail.distribution, [120, 226, 208], monthly ? 0.55 : 1);
    if (monthly) paintCells(ctx, monthly, [150, 232, 168], 1);
    // 再整体轻微模糊一次，抹平斑块之间的接缝
    const out = document.createElement('canvas');
    out.width = TEX_W;
    out.height = TEX_H;
    const o = out.getContext('2d');
    if (!o) return null;
    o.filter = 'blur(3px)';
    o.drawImage(raw, 0, 0);
    const t = new THREE.CanvasTexture(out);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [detail, month]);
  useEffect(() => () => tex?.dispose(), [tex]);
  return tex;
}

/** 深色地球上航线需要更亮：把纸面配色与白色混合 */
function brighten(hex: string) {
  // 在浅色地表上提高饱和度和亮度，路线才看得清
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s + 0.4), 0.6);
  return '#' + c.getHexString();
}

/** 沿大圆插值并略微抬高，得到一条贴着球面的弧线 */
function arcPoints(pts: { lat: number; lng: number }[]) {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = new THREE.Vector3(...toVec(pts[i].lat, pts[i].lng, 1));
    const b = new THREE.Vector3(...toVec(pts[i + 1].lat, pts[i + 1].lng, 1));
    for (let j = 0; j <= 16; j++) {
      if (i > 0 && j === 0) continue;
      const v = a.clone().lerp(b, j / 16).normalize();
      v.multiplyScalar(1.01 + Math.sin((Math.PI * j) / 16) * 0.03);
      out.push(v);
    }
  }
  return out;
}

const ATMO_VERT = `varying vec3 vN; varying vec3 vP;
void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vP = mv.xyz; gl_Position = projectionMatrix * mv; }`;
const ATMO_FRAG = `varying vec3 vN; varying vec3 vP;
void main(){ float f = 1.0 - abs(dot(normalize(-vP), vN)); float a = pow(f, 2.6) * 0.85; gl_FragColor = vec4(0.55, 0.78, 0.95, a); }`;

/** 地球外的淡蓝色大气光晕 */
function Atmosphere() {
  return (
    <mesh scale={1.07} raycast={() => null}>
      <sphereGeometry args={[1, 64, 64]} />
      <shaderMaterial vertexShader={ATMO_VERT} fragmentShader={ATMO_FRAG} transparent depthWrite={false} side={THREE.BackSide} />
    </mesh>
  );
}

function Earth({ species, detail, selectedId, onSelect, locale, paused, labelRef }: Globe3DProps & { paused: boolean; labelRef: RefObject<HTMLDivElement | null> }) {
  const group = useRef<THREE.Group>(null);
  const texture = useLandTexture();
  const [hover, setHover] = useState<string | null>(null);

  const activeDetail = detail && detail.id === selectedId ? detail : null;
  const controls = useThree((s) => s.controls) as unknown as (THREE.EventDispatcher<{ start: object }> & { update: () => void }) | null;
  // 选中后把镜头转向该点；用户自己拖动地球时立刻让出控制
  const aiming = useRef(false);
  useEffect(() => {
    aiming.current = Boolean(selectedId);
  }, [selectedId]);
  useEffect(() => {
    if (!controls) return;
    const stop = () => {
      aiming.current = false;
    };
    controls.addEventListener('start', stop);
    return () => controls.removeEventListener('start', stop);
  }, [controls]);

  const markers = useMemo(
    () =>
      species.map((s) => {
        const [lat, lng] = s.centroid;
        return { id: s.id, pos: toVec(lat, lng, 1.012), color: IUCN_PIN[s.iucn] ?? '#8c8475', entry: s };
      }),
    [species],
  );

  const selectedEntry = markers.find((m) => m.id === selectedId) ?? null;
  const hoverEntry = markers.find((m) => m.id === hover) ?? null;

  const labelPos = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }, dt) => {
    const g = group.current;
    if (!g) return;
    const k = Math.min(1, dt * 3);
    if (!selectedId && !paused && !hover) g.rotation.y += dt * 0.05;
    if (aiming.current && selectedEntry) {
      // 镜头沿球面滑到选中点正上方，让它落在画面正中
      const want = new THREE.Vector3(...selectedEntry.pos).applyMatrix4(g.matrixWorld).normalize();
      const len = camera.position.length();
      const cur = camera.position.clone().normalize();
      if (cur.angleTo(want) < 0.002) aiming.current = false;
      cur.lerp(want, k).normalize();
      camera.position.copy(cur.multiplyScalar(len));
      camera.lookAt(0, 0, 0);
      controls?.update();
    }
    // 名称标签是普通网页元素，每帧按标记点的屏幕位置摆放
    const el = labelRef.current;
    if (!el) return;
    const m = hoverEntry ?? selectedEntry;
    if (!m) {
      el.style.opacity = '0';
      return;
    }
    labelPos.set(...m.pos).applyMatrix4(g.matrixWorld);
    const facing = labelPos.clone().normalize().dot(camera.position.clone().normalize()) > 0.15;
    // 标签放在地图钉顶端上方
    const pinH = (m.id === selectedId ? PIN_SIZE * 1.7 : PIN_SIZE) * (PIN_TIP / PIN_H);
    labelPos.add(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(pinH));
    labelPos.project(camera);
    const text = birdNameText(m.entry.names, locale);
    if (el.textContent !== text) el.textContent = text;
    el.style.opacity = facing ? '1' : '0';
    el.style.transform =
      'translate(' + ((labelPos.x + 1) / 2) * size.width + 'px,' + ((1 - labelPos.y) / 2) * size.height + 'px) translate(-50%, -125%)';
  });

  const month = useMapStore((st) => st.currentMonth);
  const density = useDensityTexture(activeDetail, month);

  const routes = useMemo(
    () =>
      styledRoutes(activeDetail, locale)
        .filter((r) => r.route.route.length > 1)
        .map((r) => {
          const now = r.primary ? r.route.route.find((w) => w.month === month) : undefined;
          return {
            id: r.route.id,
            primary: r.primary,
            color: brighten(r.color),
            points: arcPoints(r.route.route),
            now: now ? toVec(now.lat, now.lng, 1.014) : null,
          };
        }),
    [activeDetail, locale, month],
  );

  return (
    <group ref={group}>
      <mesh
        onClick={(e: ThreeEvent<MouseEvent>) => {
          // 拖动旋转后松手不算点击空白
          if (e.delta < 6 && selectedId) onSelect(null);
        }}
      >
        <sphereGeometry args={[1, 96, 96]} />
        {texture ? (
          <meshBasicMaterial key="tex" map={texture} toneMapped={false} />
        ) : (
          <meshBasicMaterial key="flat" color="#1a4a72" toneMapped={false} />
        )}
      </mesh>
      <Atmosphere />

      {density && (
        <mesh raycast={() => null}>
          <sphereGeometry args={[1.004, 96, 96]} />
          <meshBasicMaterial map={density} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}

      {[...routes].reverse().map((r) => (
        <group key={r.id}>
          {/* 深色描边衬底，让路线从地表纹理上浮出来 */}
          <Line
            points={r.points}
            color="#0b1a2c"
            lineWidth={r.primary ? 5.4 : 3.6}
            dashed={!r.primary}
            dashScale={1}
            dashSize={0.02}
            gapSize={0.014}
            transparent
            opacity={0.45}
            depthWrite={false}
            renderOrder={1}
          />
          <Line
            points={r.points}
            color={r.color}
            lineWidth={r.primary ? 3 : 2}
            depthWrite={false}
            renderOrder={2}
            dashed={!r.primary}
            dashScale={1}
            dashSize={0.02}
            gapSize={0.014}
            transparent
            opacity={1}
          />
          {r.now && (
            <mesh position={r.now} raycast={() => null}>
              <sphereGeometry args={[0.014, 16, 16]} />
              <meshBasicMaterial color="#ff7a52" toneMapped={false} />
            </mesh>
          )}
        </group>
      ))}

      {markers.map((m) => {
        const active = m.id === selectedId;
        // 与平面地图一致：选中一种后其他标记暂时隐藏
        if (selectedId && !active) return null;
        const h = active ? PIN_SIZE * 1.7 : PIN_SIZE;
        return (
          <sprite
            key={m.id}
            position={m.pos}
            center={PIN_CENTER}
            scale={[h * (PIN_W / PIN_H), h, 1]}
            renderOrder={3}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (e.delta < 6) onSelect(active ? null : m.id);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHover(m.id);
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              setHover(null);
              document.body.style.cursor = '';
            }}
          >
            <spriteMaterial map={pinTexture(m.color)} transparent depthWrite={false} toneMapped={false} />
          </sprite>
        );
      })}


    </group>
  );
}

export default function Globe3D(props: Globe3DProps) {
  const t = messagesFor(props.locale);
  const [paused, setPaused] = useState(false);
  const labelRef = useRef<HTMLDivElement>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const legend = props.detail && props.detail.id === props.selectedId ? styledRoutes(props.detail, props.locale) : [];
  return (
    <div className="earth-frame relative h-full w-full" style={{ background: 'radial-gradient(circle at 50% 45%, #1d3550 0%, #12243a 55%, #0a1626 100%)' }} aria-label={t.atlas.mapLabel} role="img">
      <Canvas camera={{ position: [0, 0.55, 3.35], fov: 42 }} dpr={[1, 2]}
        onPointerDown={(e) => {
          setPaused(true);
          down.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMissed={(e) => {
          // 点在地球外的空白处也能取消选中，拖动后松手除外
          const p = down.current;
          if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) return;
          if (props.selectedId) props.onSelect(null);
        }}
      >
        <ambientLight intensity={1.6} />
        <directionalLight position={[3, 2, 4]} intensity={1.1} />
        <Earth {...props} paused={paused || Boolean(props.selectedId)} labelRef={labelRef} />
        <OrbitControls makeDefault enablePan={false} minDistance={1.5} maxDistance={4.5} rotateSpeed={0.5} />
      </Canvas>
      <div
        ref={labelRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-md bg-paper-light/95 px-2 py-0.5 text-xs text-ink shadow border border-line transition-opacity"
        style={{ opacity: 0 }}
      />
      <p className="pointer-events-none absolute bottom-2 left-3 text-xs" style={{ color: 'rgba(226,236,245,0.62)' }}>{t.atlas.hint}</p>
      {legend.length > 0 && (
        <div className="pointer-events-none absolute right-3 top-3 max-w-[16rem] space-y-0.5 rounded-lg px-3 py-2 text-xs backdrop-blur-sm" style={{ color: 'rgba(232,240,248,0.9)', background: 'rgba(14,29,48,0.72)', border: '1px solid rgba(255,255,255,0.14)' }}>
          <div style={{ color: '#fff' }}>{legend.length > 1 ? t.atlas.routesN.replace('{n}', String(legend.length)) : t.atlas.route}</div>
          {legend.map((r) => (
            <div key={r.route.id} className="flex items-center gap-2">
              <svg aria-hidden="true" width="24" height="6" className="shrink-0">
                <line x1="1" y1="3" x2="23" y2="3" stroke={brighten(r.color)} strokeWidth={r.primary ? 2.6 : 1.8} strokeDasharray={r.route.inferred?'5 4':r.primary ? undefined : '4 3'} strokeLinecap="round" />
              </svg>
              <span>
                {r.label}
                {r.route.inferred && <span style={{ opacity: 0.55 }}> · {t.atlas.inferredRoute}</span>}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
