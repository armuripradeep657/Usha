import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildPrecastModel,
  CONCRETE_FINISHES,
  createShowroomMaterials,
  disposeModelGroup,
  SHOWROOM_MODELS,
  type ConcreteFinishId,
  type ShowroomMaterialLibrary,
  type ShowroomModelId,
  type ShowroomModelMeta,
} from './precastModels';
import {
  createProceduralTextureSet,
  type ProceduralTextureSet,
} from './proceduralTextures';

export type LightingMoodId = 'morning' | 'studio' | 'sunset';
export type CameraPresetId = 'hero' | 'front' | 'top' | 'detail';

interface LightingPresetConfig {
  bgHex: number;
  fogDensity: number;
  exposure: number;
  keyColor: number;
  keyIntensity: number;
  keyPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  rimPos: [number, number, number];
  floorTint: number;
}

const LIGHTING_PRESETS: Record<LightingMoodId, LightingPresetConfig> = {
  morning: {
    bgHex: 0xdce5ef,
    fogDensity: 0.036,
    exposure: 1.06,
    keyColor: 0xfff1dc,
    keyIntensity: 2.85,
    keyPos: [5.2, 7.6, 4.8],
    hemiSky: 0xc5daf2,
    hemiGround: 0x877b6c,
    hemiIntensity: 0.92,
    rimColor: 0x9fc4f0,
    rimIntensity: 0.9,
    rimPos: [-5.5, 4.2, -4.8],
    floorTint: 0xd9d4cb,
  },
  studio: {
    bgHex: 0x1e2530,
    fogDensity: 0.044,
    exposure: 1.12,
    keyColor: 0xfff4e6,
    keyIntensity: 3.1,
    keyPos: [4.6, 6.8, 5.2],
    hemiSky: 0x9bb2cc,
    hemiGround: 0x3b3835,
    hemiIntensity: 0.72,
    rimColor: 0x79b8ff,
    rimIntensity: 1.35,
    rimPos: [-5.2, 4.0, -5.0],
    floorTint: 0x747b84,
  },
  sunset: {
    bgHex: 0x2c2427,
    fogDensity: 0.042,
    exposure: 1.1,
    keyColor: 0xffb677,
    keyIntensity: 3.3,
    keyPos: [6.4, 3.8, 4.0],
    hemiSky: 0xe6a682,
    hemiGround: 0x3e3539,
    hemiIntensity: 0.75,
    rimColor: 0x7096d4,
    rimIntensity: 1.25,
    rimPos: [-5.4, 4.4, -4.6],
    floorTint: 0x9c8b7f,
  },
};

// Module-scope scratch math objects (zero allocations inside animation / render loop)
const _scratchVec = new THREE.Vector3();
const _scratchNdc = new THREE.Vector2();
const _scratchRaycaster = new THREE.Raycaster();
const _desiredCamPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl =
      (probe.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (probe.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoft = /SwiftShader|llvmpipe|Software|Mesa/i.test(rendererStr);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSoft;
  } catch {
    return false;
  }
}

export interface ShowroomEngineCallbacks {
  onHoverPart?: (label: string | null) => void;
}

export class ShowroomEngine {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private textures: ProceduralTextureSet;
  private materials: ShowroomMaterialLibrary;
  private envRenderTarget: THREE.WebGLRenderTarget;

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  private floorMat: THREE.MeshStandardMaterial;
  private plinthMat: THREE.MeshStandardMaterial;
  private plinthRimMat: THREE.MeshStandardMaterial;
  private contactShadowMesh: THREE.Mesh;
  private stageGeometries: THREE.BufferGeometry[] = [];
  private stageMaterials: THREE.Material[] = [];

  private modelWrapper: THREE.Group;
  private activeModel: THREE.Group | null = null;
  private activeMeta: ShowroomModelMeta = SHOWROOM_MODELS[0];

  private explodeTarget = 0;
  private explodeCurrent = 0;
  private autoRotate = false;
  private cameraAnimating = false;
  private cameraGoalPos = new THREE.Vector3();
  private cameraGoalTarget = new THREE.Vector3();

  private rafId: number | null = null;
  private softTimerId: number | null = null;
  private fenceRafId: number | null = null;
  private renderQueued = false;
  private disposed = false;
  private lastFrameTime = performance.now();
  private lastHoverAt = 0;
  private lastHoveredLabel: string | null = null;

  private resizeObserver: ResizeObserver;
  private callbacks: ShowroomEngineCallbacks;

  constructor(
    container: HTMLElement,
    initialModel: ShowroomModelId = 'tulasikota',
    callbacks: ShowroomEngineCallbacks = {},
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // 2. Scene + Procedural Environment (always enabled, zero external HDR)
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // 3. Camera
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);

    // 4. OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.55;
    this.controls.maxDistance = 11.5;
    this.controls.maxPolarAngle = Math.PI * 0.482;
    this.controls.minPolarAngle = 0.12;
    this.controls.addEventListener('start', this.handleControlsStart);
    this.controls.addEventListener('change', this.handleControlsChange);

    // 5. Procedural Textures & Materials
    const maxAniso = this.isSoftwareGl
      ? 1
      : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createProceduralTextureSet(maxAniso);
    this.materials = createShowroomMaterials(this.textures);

    // 6. 3-Point Architectural Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0xc5daf2, 0x877b6c, 0.9);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.85);
    this.keyLight.position.set(5.2, 7.6, 4.8);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.camera.near = 0.8;
      this.keyLight.shadow.camera.far = 22;
      this.keyLight.shadow.camera.left = -5.2;
      this.keyLight.shadow.camera.right = 5.2;
      this.keyLight.shadow.camera.top = 5.2;
      this.keyLight.shadow.camera.bottom = -5.2;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x9fc4f0, 0.95);
    this.rimLight.position.set(-5.5, 4.2, -4.8);
    this.scene.add(this.rimLight);

    // 7. Architectural Showroom Stage (Courtyard Floor + Circular Turntable Plinth + Contact Shadow)
    this.floorMat = new THREE.MeshStandardMaterial({
      color: 0xd9d4cb,
      map: this.textures.plinthFloorMap,
      bumpMap: this.textures.plinthFloorBump,
      bumpScale: 0.016,
      roughness: 0.88,
      metalness: 0.02,
    });
    this.plinthMat = new THREE.MeshStandardMaterial({
      color: 0xb6b9be,
      map: this.textures.concreteAlbedo,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.015,
      roughness: 0.78,
      metalness: 0.04,
    });
    this.plinthRimMat = new THREE.MeshStandardMaterial({
      color: 0xc99c42,
      roughness: 0.3,
      metalness: 0.88,
    });
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.stageMaterials.push(
      this.floorMat,
      this.plinthMat,
      this.plinthRimMat,
      contactShadowMat,
    );

    const floorGeo = new THREE.CircleGeometry(36, 48);
    floorGeo.rotateX(-Math.PI / 2);
    this.stageGeometries.push(floorGeo);
    const floorMesh = new THREE.Mesh(floorGeo, this.floorMat);
    floorMesh.position.y = -0.105;
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);

    // Low circular showroom concrete plinth (top surface sits cleanly at y = 0!)
    const plinthGeo = new THREE.CylinderGeometry(2.65, 2.78, 0.105, 64);
    this.stageGeometries.push(plinthGeo);
    const plinthMesh = new THREE.Mesh(plinthGeo, this.plinthMat);
    plinthMesh.position.y = -0.0525;
    plinthMesh.receiveShadow = true;
    this.scene.add(plinthMesh);

    // Recessed architectural brass inlay ring around the plinth edge
    const brassRingGeo = new THREE.TorusGeometry(2.61, 0.014, 10, 64);
    brassRingGeo.rotateX(Math.PI / 2);
    this.stageGeometries.push(brassRingGeo);
    const brassRing = new THREE.Mesh(brassRingGeo, this.plinthRimMat);
    brassRing.position.y = -0.004;
    this.scene.add(brassRing);

    // Subtle distant yard boundary curb blocks so horizon feels architectural and grounded
    const curbGeo = new THREE.BoxGeometry(1.1, 0.28, 0.24);
    this.stageGeometries.push(curbGeo);
    const curbCount = 14;
    const curbInst = new THREE.InstancedMesh(curbGeo, this.plinthMat, curbCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < curbCount; i++) {
      const angle = (i / curbCount) * Math.PI * 2;
      const dist = 10.8;
      dummy.position.set(Math.cos(angle) * dist, 0.035, Math.sin(angle) * dist);
      dummy.rotation.y = -angle + Math.PI / 2;
      dummy.updateMatrix();
      curbInst.setMatrixAt(i, dummy.matrix);
    }
    curbInst.instanceMatrix.needsUpdate = true;
    curbInst.computeBoundingSphere();
    curbInst.receiveShadow = true;
    this.scene.add(curbInst);

    // Soft radial contact shadow directly beneath the active precast model
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.stageGeometries.push(shadowGeo);
    this.contactShadowMesh = new THREE.Mesh(shadowGeo, contactShadowMat);
    this.contactShadowMesh.position.y = 0.005;
    this.scene.add(this.contactShadowMesh);

    // 8. Model Wrapper
    this.modelWrapper = new THREE.Group();
    this.scene.add(this.modelWrapper);

    // 9. Apply initial lighting + model
    this.setLightingMood('studio');
    this.setModel(initialModel, true);

    // 10. Pointer & Resize Listeners
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);

    this.requestRender();
  }

  private handleControlsStart = () => {
    this.cameraAnimating = false;
  };

  private handleControlsChange = () => {
    this.requestRender();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.requestRender();
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.disposed || !this.activeModel) return;
    const now = performance.now();
    if (now - this.lastHoverAt < 65) return;
    this.lastHoverAt = now;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    _scratchNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _scratchNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _scratchRaycaster.setFromCamera(_scratchNdc, this.camera);

    const hits = _scratchRaycaster.intersectObject(this.activeModel, true);
    const label =
      hits.length > 0 && typeof hits[0].object.userData?.partLabel === 'string'
        ? (hits[0].object.userData.partLabel as string)
        : null;

    if (label !== this.lastHoveredLabel) {
      this.lastHoveredLabel = label;
      this.callbacks.onHoverPart?.(label);
    }
  };

  private handlePointerLeave = () => {
    if (this.lastHoveredLabel !== null) {
      this.lastHoveredLabel = null;
      this.callbacks.onHoverPart?.(null);
    }
  };

  public setModel(id: ShowroomModelId, immediateCamera = false) {
    if (this.disposed) return;
    const meta = SHOWROOM_MODELS.find((m) => m.id === id) || SHOWROOM_MODELS[0];
    this.activeMeta = meta;

    if (this.activeModel) {
      this.modelWrapper.remove(this.activeModel);
      disposeModelGroup(this.activeModel);
      this.activeModel = null;
    }

    const built = buildPrecastModel(meta.id, this.materials);
    this.activeModel = built;
    this.modelWrapper.rotation.y = 0;
    this.modelWrapper.add(built);

    // Resize contact shadow to model footprint
    const s = meta.shadowRadius * 2;
    this.contactShadowMesh.scale.set(s, 1, s);

    // Apply current explode factor cleanly
    this.applyExplodeToModel(this.explodeCurrent);
    this.lastHoveredLabel = null;
    this.callbacks.onHoverPart?.(null);

    if (immediateCamera) {
      this.camera.position.set(...meta.heroCamera);
      this.controls.target.set(...meta.heroTarget);
      this.controls.update();
      this.cameraAnimating = false;
    } else {
      this.setCameraPreset('hero');
    }

    this.requestRender();
  }

  public setFinish(id: ConcreteFinishId) {
    if (this.disposed) return;
    const preset = CONCRETE_FINISHES.find((f) => f.id === id) || CONCRETE_FINISHES[0];
    this.materials.applyFinish(preset);
    this.requestRender();
  }

  public setLightingMood(mood: LightingMoodId) {
    if (this.disposed) return;
    const cfg = LIGHTING_PRESETS[mood];
    this.scene.background = new THREE.Color(cfg.bgHex);
    this.scene.fog = new THREE.FogExp2(cfg.bgHex, cfg.fogDensity);
    this.renderer.toneMappingExposure = cfg.exposure;

    this.keyLight.color.setHex(cfg.keyColor);
    this.keyLight.intensity = cfg.keyIntensity;
    this.keyLight.position.set(...cfg.keyPos);

    this.hemiLight.color.setHex(cfg.hemiSky);
    this.hemiLight.groundColor.setHex(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity;

    this.rimLight.color.setHex(cfg.rimColor);
    this.rimLight.intensity = cfg.rimIntensity;
    this.rimLight.position.set(...cfg.rimPos);

    this.floorMat.color.setHex(cfg.floorTint);
    this.requestRender();
  }

  public setExplode(value: number) {
    if (this.disposed) return;
    this.explodeTarget = THREE.MathUtils.clamp(value, 0, 1);
    this.requestRender();
  }

  public setAutoRotate(enabled: boolean) {
    if (this.disposed) return;
    this.autoRotate = enabled;
    this.requestRender();
  }

  public setCameraPreset(preset: CameraPresetId) {
    if (this.disposed) return;
    const m = this.activeMeta;
    switch (preset) {
      case 'hero':
        _desiredCamPos.set(...m.heroCamera);
        _desiredTarget.set(...m.heroTarget);
        break;
      case 'front':
        _desiredCamPos.set(...m.frontCamera);
        _desiredTarget.set(...m.heroTarget);
        break;
      case 'top':
        _desiredCamPos.set(...m.topCamera);
        _desiredTarget.set(...m.heroTarget);
        break;
      case 'detail':
        _desiredCamPos.set(...m.detailCamera);
        _desiredTarget.set(...m.detailTarget);
        break;
    }
    this.cameraGoalPos.copy(_desiredCamPos);
    this.cameraGoalTarget.copy(_desiredTarget);
    this.cameraAnimating = true;
    this.requestRender();
  }

  private applyExplodeToModel(factor: number) {
    if (!this.activeModel) return;
    for (const child of this.activeModel.children) {
      const basePos = child.userData.basePos as THREE.Vector3 | undefined;
      const offset = child.userData.explodeOffset as THREE.Vector3 | undefined;
      if (basePos && offset) {
        _scratchVec.copy(basePos).addScaledVector(offset, factor);
        child.position.copy(_scratchVec);
      }
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext();
    if (!this.isSoftwareGl || !(gl instanceof WebGL2RenderingContext)) {
      cb();
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      cb();
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) {
        this.fenceRafId = window.requestAnimationFrame(poll);
        return;
      }
      gl.deleteSync(sync);
      this.fenceRafId = null;
      this.softTimerId = window.setTimeout(() => {
        this.softTimerId = null;
        if (!this.disposed) cb();
      }, 80);
    };
    this.fenceRafId = window.requestAnimationFrame(poll);
  }

  public requestRender() {
    if (this.disposed || this.renderQueued || this.fenceRafId !== null || this.softTimerId !== null) {
      return;
    }
    this.renderQueued = true;
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.renderQueued = false;
    this.rafId = null;
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;

    let keepGoing = false;

    // 1. Smooth exploded-view interpolation
    if (Math.abs(this.explodeCurrent - this.explodeTarget) > 0.001) {
      this.explodeCurrent = THREE.MathUtils.damp(
        this.explodeCurrent,
        this.explodeTarget,
        8,
        dt,
      );
      if (Math.abs(this.explodeCurrent - this.explodeTarget) <= 0.001) {
        this.explodeCurrent = this.explodeTarget;
      } else {
        keepGoing = true;
      }
      this.applyExplodeToModel(this.explodeCurrent);
    }

    // 2. Smooth camera preset transitions
    if (this.cameraAnimating) {
      const k = 7.5;
      this.camera.position.x = THREE.MathUtils.damp(
        this.camera.position.x,
        this.cameraGoalPos.x,
        k,
        dt,
      );
      this.camera.position.y = THREE.MathUtils.damp(
        this.camera.position.y,
        this.cameraGoalPos.y,
        k,
        dt,
      );
      this.camera.position.z = THREE.MathUtils.damp(
        this.camera.position.z,
        this.cameraGoalPos.z,
        k,
        dt,
      );

      this.controls.target.x = THREE.MathUtils.damp(
        this.controls.target.x,
        this.cameraGoalTarget.x,
        k,
        dt,
      );
      this.controls.target.y = THREE.MathUtils.damp(
        this.controls.target.y,
        this.cameraGoalTarget.y,
        k,
        dt,
      );
      this.controls.target.z = THREE.MathUtils.damp(
        this.controls.target.z,
        this.cameraGoalTarget.z,
        k,
        dt,
      );

      if (
        this.camera.position.distanceTo(this.cameraGoalPos) < 0.012 &&
        this.controls.target.distanceTo(this.cameraGoalTarget) < 0.012
      ) {
        this.camera.position.copy(this.cameraGoalPos);
        this.controls.target.copy(this.cameraGoalTarget);
        this.cameraAnimating = false;
      } else {
        keepGoing = true;
      }
    }

    // 3. Optional gentle turntable spin
    if (this.autoRotate) {
      this.modelWrapper.rotation.y += dt * 0.34;
      keepGoing = true;
    }

    // 4. OrbitControls damping update
    if (this.controls.update()) {
      keepGoing = true;
    }

    this.renderer.render(this.scene, this.camera);

    if (keepGoing) {
      this.afterDraw(() => {
        if (!this.disposed) this.requestRender();
      });
    }
  };

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    if (this.fenceRafId !== null) window.cancelAnimationFrame(this.fenceRafId);
    if (this.softTimerId !== null) window.clearTimeout(this.softTimerId);

    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.removeEventListener('change', this.handleControlsChange);
    this.controls.dispose();

    if (this.activeModel) {
      this.modelWrapper.remove(this.activeModel);
      disposeModelGroup(this.activeModel);
      this.activeModel = null;
    }

    for (const geo of this.stageGeometries) geo.dispose();
    for (const mat of this.stageMaterials) mat.dispose();
    this.materials.dispose();
    this.textures.dispose();
    this.envRenderTarget.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
