import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Free CC0 Poly Haven PBR Textures + Photoscanned GLTF 3D Models + PMREM Dawn Environment

const PBR_SPECS = {
  mud: { path: './assets/textures/mud', repeat: [14, 14] },
  sandbag: { path: './assets/textures/sandbag', repeat: [1, 1] },
  planks: { path: './assets/textures/planks', repeat: [2, 2] },
  iron: { path: './assets/textures/iron', repeat: [3, 1] },
  stone: { path: './assets/textures/stone', repeat: [2.5, 1.5] },
  concrete: { path: './assets/textures/concrete', repeat: [2, 1.5] },
};

const MODEL_SPECS = {
  pocketWatch: './assets/models/vintage_pocket_watch/model.gltf',
  oilLamp: './assets/models/vintage_oil_lamp/model.gltf',
  ammoBox: './assets/models/ammo_box/model.gltf',
  militaryCrate: './assets/models/wooden_military_crate/model.gltf',
  deadTree: './assets/models/dead_tree_trunk/model.gltf',
  woodenTable: './assets/models/wooden_table/model.gltf',
  cigaretteCase: './assets/models/cigarette_case/model.gltf',
  barrelStove: './assets/models/barrel_stove/model.gltf',
  woodenLadder: './assets/models/wooden_ladder/model.gltf',
  binoculars: './assets/models/vintage_binocular/model.gltf',
  treeStump: './assets/models/tree_stump/model.gltf',
  boulder: './assets/models/boulder/model.gltf',
};

const SKY_SPECS = {
  combat: './assets/textures/sky_combat.jpg',
  campaign: './assets/textures/sky_campaign.jpg',
};

export function createDawnEnvironment(renderer, skyTexture) {
  if (!renderer || !skyTexture) return null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envSky = skyTexture.clone();
    envSky.mapping = THREE.EquirectangularReflectionMapping;
    envSky.colorSpace = THREE.SRGBColorSpace;
    envSky.needsUpdate = true;
    const rt = pmrem.fromEquirectangular(envSky);
    pmrem.dispose();
    return rt.texture;
  } catch {
    return null;
  }
}

export class AssetLibrary {
  constructor(renderer) {
    this.renderer = renderer;
    this.texLoader = new THREE.TextureLoader();
    this.gltfLoader = new GLTFLoader();
    this.maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

    this.pbrSets = {};
    this.models = {};
    this.modelBounds = {};
    this.skies = {};
    this.envMaps = {};
    this._pbrBindings = [];
    this._modelCallbacks = [];
    this._skyCallbacks = [];
    this.modelsReady = false;
    this.skiesReady = false;
  }

  onSkiesReady(cb) {
    if (this.skiesReady) {
      cb(this);
    } else {
      this._skyCallbacks.push(cb);
    }
  }

  // Register a MeshStandardMaterial to automatically upgrade with real Poly Haven PBR maps once loaded
  bindPBRMaterial(material, setKey, opts = {}) {
    const binding = {
      material,
      setKey,
      repeatX: opts.repeatX ?? null,
      repeatY: opts.repeatY ?? null,
      normalScale: opts.normalScale ?? 1.0,
      roughness: opts.roughness ?? 1.0,
      tint: opts.tint ?? null,
    };
    this._pbrBindings.push(binding);
    if (this.pbrSets[setKey]) {
      this._applyBinding(binding, this.pbrSets[setKey]);
    }
  }

  onModelsReady(cb) {
    if (this.modelsReady) {
      cb(this);
    } else {
      this._modelCallbacks.push(cb);
    }
  }

  _configureTex(tex, isColor, repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.maxAniso;
    if (repeat) tex.repeat.set(repeat[0], repeat[1]);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  _applyBinding(b, set) {
    const mat = b.material;
    if (!mat) return;

    const cloneWithRepeat = (baseTex) => {
      if (!baseTex) return null;
      if (b.repeatX === null && b.repeatY === null) return baseTex;
      const t = baseTex.clone();
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(b.repeatX ?? baseTex.repeat.x, b.repeatY ?? baseTex.repeat.y);
      t.anisotropy = this.maxAniso;
      t.needsUpdate = true;
      return t;
    };

    if (set.map) mat.map = cloneWithRepeat(set.map);
    if (set.normalMap) {
      mat.normalMap = cloneWithRepeat(set.normalMap);
      mat.normalScale = new THREE.Vector2(b.normalScale, b.normalScale);
    }
    if (set.roughnessMap) {
      mat.roughnessMap = cloneWithRepeat(set.roughnessMap);
      mat.roughness = b.roughness;
    }
    if (b.tint !== null) {
      mat.color.setHex(b.tint);
    }
    mat.needsUpdate = true;
  }

  async loadAll() {
    const pbrPromises = Object.entries(PBR_SPECS).map(async ([key, spec]) => {
      try {
        const [map, normalMap, roughnessMap] = await Promise.all([
          this._loadTex(`${spec.path}/diff.jpg`, true, spec.repeat),
          this._loadTex(`${spec.path}/nor.jpg`, false, spec.repeat),
          this._loadTex(`${spec.path}/rough.jpg`, false, spec.repeat),
        ]);
        const set = { map, normalMap, roughnessMap };
        this.pbrSets[key] = set;
        for (const b of this._pbrBindings) {
          if (b.setKey === key) this._applyBinding(b, set);
        }
      } catch {
        // Keep clean procedural fallback textures silently if unavailable
      }
    });

    const modelPromises = Object.entries(MODEL_SPECS).map(async ([key, url]) => {
      try {
        const gltf = await this._loadGLTF(url);
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        root.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            if (obj.material && obj.material.isMeshStandardMaterial) {
              obj.material.envMapIntensity = 1.15;
            }
          }
        });

        this.models[key] = root;
        this.modelBounds[key] = { size, center, minY: box.min.y };
      } catch {
        // Keep procedural geometry cleanly if a GLTF fails to load
      }
    });

    const skyPromises = Object.entries(SKY_SPECS).map(async ([key, url]) => {
      try {
        const tex = await new Promise((resolve, reject) => {
          this.texLoader.load(url, resolve, undefined, reject);
        });
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        this.skies[key] = tex;
        this.envMaps[key] = createDawnEnvironment(this.renderer, tex);
      } catch {
        // Keep procedural sky fallback if unavailable
      }
    });

    await Promise.all(skyPromises);
    this.skiesReady = true;
    for (const cb of this._skyCallbacks) {
      try {
        cb(this);
      } catch {}
    }
    this._skyCallbacks = [];

    await Promise.all([...pbrPromises, ...modelPromises]);
    this.modelsReady = true;
    for (const cb of this._modelCallbacks) {
      try {
        cb(this);
      } catch {
        // ignore callback errors
      }
    }
    this._modelCallbacks = [];
  }

  _loadTex(url, isColor, repeat) {
    return new Promise((resolve, reject) => {
      this.texLoader.load(
        url,
        (tex) => resolve(this._configureTex(tex, isColor, repeat)),
        undefined,
        reject
      );
    });
  }

  _loadGLTF(url) {
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(url, resolve, undefined, reject);
    });
  }

  // Clone a loaded CC0 GLTF model normalized cleanly so its base sits at y = 0 and height = targetHeight
  cloneModel(key, targetHeight = 1.0) {
    const src = this.models[key];
    const bounds = this.modelBounds[key];
    if (!src || !bounds || bounds.size.y <= 0.0001) return null;

    const wrapper = new THREE.Group();
    const clone = src.clone(true);
    const scale = targetHeight / bounds.size.y;
    clone.scale.setScalar(scale);
    clone.position.set(
      -bounds.center.x * scale,
      -bounds.minY * scale,
      -bounds.center.z * scale
    );
    wrapper.add(clone);
    return wrapper;
  }

  // Clone a loaded GLTF model scaled by its LARGEST dimension (ideal for fallen logs, flat watches, crates!)
  cloneModelByMaxDim(key, targetMaxDim = 1.0) {
    const src = this.models[key];
    const bounds = this.modelBounds[key];
    if (!src || !bounds) return null;
    const maxDim = Math.max(bounds.size.x, bounds.size.y, bounds.size.z);
    if (maxDim <= 0.0001) return null;

    const wrapper = new THREE.Group();
    const clone = src.clone(true);
    const scale = targetMaxDim / maxDim;
    clone.scale.setScalar(scale);
    clone.position.set(
      -bounds.center.x * scale,
      -bounds.minY * scale,
      -bounds.center.z * scale
    );
    wrapper.add(clone);
    return wrapper;
  }
}
