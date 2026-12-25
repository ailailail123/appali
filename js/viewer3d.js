/**
 * عارض Three.js تفاعلي متوافق مع الأجهزة اللمسية واستيراد/تصدير GLB.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { executeSculptOperations, clearGroup, updateSceneShading } from './sculptTools.js';

export class SculptViewer3D {
  constructor(canvas, container) {
    this.canvas = canvas;
    this.container = container;
    this.shadingMode = 'anime';
    this.showOutlines = true;
    this.autoRotate = false;
    this.rafId = null;
    this.resizeObserver = null;
    this.disposed = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f1420');
    const width = Math.max(container.clientWidth || 320, 1);
    const height = Math.max(container.clientHeight || 320, 1);
    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 100);
    this.camera.position.set(2.8, 2.2, 4.4);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 1.15, 0);
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 24;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.update();
    this._setupLights();
    this._setupGround();
    this.modelRoot = new THREE.Group();
    this.modelRoot.name = 'SculptModelRoot';
    this.scene.add(this.modelRoot);
    this.importedRoot = new THREE.Group();
    this.importedRoot.name = 'ImportedGLBRoot';
    this.scene.add(this.importedRoot);
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      console.warn('تم فقدان سياق WebGL مؤقتاً.');
    });
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this._boundResize = () => this.handleResize();
    window.addEventListener('resize', this._boundResize);
    this._animate();
  }

  _setupLights() {
    this.scene.add(new THREE.HemisphereLight('#f8fafc', '#334155', 1.15));
    const key = new THREE.DirectionalLight('#fff7ed', 2);
    key.position.set(4.5, 7.5, 5.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 25;
    key.shadow.camera.left = -5;
    key.shadow.camera.right = 5;
    key.shadow.camera.top = 5;
    key.shadow.camera.bottom = -5;
    key.shadow.bias = -0.0005;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#60a5fa', 0.9);
    rim.position.set(-4.5, 3.8, -5);
    this.scene.add(rim);
    const fill = new THREE.DirectionalLight('#fbcfe8', 0.45);
    fill.position.set(-3.5, 2, 3.5);
    this.scene.add(fill);
  }

  _setupGround() {
    this.grid = new THREE.GridHelper(12, 24, '#334155', '#1e293b');
    this.grid.position.y = 0.001;
    this.scene.add(this.grid);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48), new THREE.ShadowMaterial({ opacity: 0.34 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.shadowFloor = floor;
    this.scene.add(floor);
  }

  handleResize() {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth || 320, 1);
    const height = Math.max(this.container.clientHeight || 320, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  _animate() {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(() => this._animate());
    this.controls.autoRotate = this.autoRotate;
    this.controls.autoRotateSpeed = 1.6;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  applyOperations(operations) {
    return executeSculptOperations(this.modelRoot, operations, {
      shadingMode: this.shadingMode,
      showOutlines: this.showOutlines
    });
  }

  clearProcedural() { clearGroup(this.modelRoot); }
  clearImported() { clearGroup(this.importedRoot); }

  setShading(mode, showOutlines) {
    this.shadingMode = mode === 'standard' ? 'standard' : 'anime';
    this.showOutlines = Boolean(showOutlines);
    updateSceneShading(this.modelRoot, this.shadingMode, this.showOutlines);
    updateSceneShading(this.importedRoot, this.shadingMode, false);
  }

  setWireframe(enabled) {
    const on = Boolean(enabled);
    [this.modelRoot, this.importedRoot].forEach((group) => {
      group.traverse((obj) => {
        if (obj.isMesh && !obj.userData?.isOutline && obj.material) {
          const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const material of materials) material.wireframe = on;
        }
      });
    });
  }

  toggleGrid(visible) { this.grid.visible = Boolean(visible); }
  toggleAutoRotate(enabled) { this.autoRotate = Boolean(enabled); }

  getActiveBounds() {
    const box = new THREE.Box3();
    if (this.modelRoot.children.length) box.expandByObject(this.modelRoot);
    if (this.importedRoot.children.length) box.expandByObject(this.importedRoot);
    return box;
  }

  getAuditRoot() {
    if (!this.importedRoot.children.length) return this.modelRoot;
    if (!this.modelRoot.children.length) return this.importedRoot;
    return {
      children: [...this.modelRoot.children, ...this.importedRoot.children],
      updateMatrixWorld: () => {
        this.modelRoot.updateMatrixWorld(true);
        this.importedRoot.updateMatrixWorld(true);
      }
    };
  }

  frameModel() {
    const box = this.getActiveBounds();
    if (box.isEmpty()) {
      this.camera.position.set(2.8, 2.2, 4.4);
      this.controls.target.set(0, 1, 0);
      this.controls.update();
      return;
    }
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.8);
    const fov = this.camera.fov * Math.PI / 180;
    const distance = (maxDim / (2 * Math.tan(fov / 2))) * 1.65;
    this.controls.target.copy(center);
    this.camera.position.set(center.x + distance * 0.45, center.y + distance * 0.25, center.z + distance);
    this.controls.update();
  }

  captureMultiAngles(size = 512) {
    const box = this.getActiveBounds();
    const center = new THREE.Vector3(0, 1, 0);
    const dimensions = new THREE.Vector3(2, 2, 2);
    if (!box.isEmpty()) {
      box.getCenter(center);
      box.getSize(dimensions);
    }
    const maxDim = Math.max(dimensions.x, dimensions.y, dimensions.z, 1);
    const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
    const distance = (maxDim / (2 * Math.tan(36 * Math.PI / 360))) * 1.55;
    const views = [
      { id: 'front', label: 'أمام', offset: [0, 0.06, 1] },
      { id: 'three_quarter', label: '3/4', offset: [0.72, 0.28, 0.72] },
      { id: 'side', label: 'جانب', offset: [1, 0.06, 0] },
      { id: 'back', label: 'خلف', offset: [0, 0.08, -1] }
    ];
    const target = new THREE.WebGLRenderTarget(size, size, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType
    });
    const previous = {
      background: this.scene.background,
      grid: this.grid.visible,
      renderTarget: this.renderer.getRenderTarget(),
      toneMapping: this.renderer.toneMapping
    };
    this.scene.background = new THREE.Color('#dfe6f0');
    this.grid.visible = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    const pixels = new Uint8Array(size * size * 4);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(size, size);
    const lut = Uint8Array.from({ length: 256 }, (_, i) => {
      const linear = i / 255;
      const srgb = linear <= 0.0031308 ? linear * 12.92 : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055;
      return Math.max(0, Math.min(255, Math.round(srgb * 255)));
    });
    const captures = [];
    try {
      for (const view of views) {
        const direction = new THREE.Vector3(...view.offset).normalize();
        camera.position.copy(center).addScaledVector(direction, distance);
        camera.lookAt(center);
        camera.updateMatrixWorld(true);
        this.renderer.setRenderTarget(target);
        this.renderer.clear();
        this.renderer.render(this.scene, camera);
        this.renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
        for (let y = 0; y < size; y++) {
          const srcRow = (size - 1 - y) * size * 4;
          const dstRow = y * size * 4;
          for (let x = 0; x < size * 4; x += 4) {
            image.data[dstRow + x] = lut[pixels[srcRow + x]];
            image.data[dstRow + x + 1] = lut[pixels[srcRow + x + 1]];
            image.data[dstRow + x + 2] = lut[pixels[srcRow + x + 2]];
            image.data[dstRow + x + 3] = 255;
          }
        }
        ctx.putImageData(image, 0, 0);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(10, 10, 110, 30);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(view.id.toUpperCase(), 20, 31);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        captures.push({ id: view.id, label: view.label, dataUrl, base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' });
      }
    } finally {
      this.renderer.setRenderTarget(previous.renderTarget);
      this.scene.background = previous.background;
      this.grid.visible = previous.grid;
      this.renderer.toneMapping = previous.toneMapping;
      target.dispose();
    }
    return captures;
  }

  async loadGLBFromFile(file) {
    return this.loadGLBFromArrayBuffer(await file.arrayBuffer(), file.name);
  }

  async loadGLBFromUrl(url, name = 'external.glb') {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`تعذر تحميل ملف GLB (HTTP ${res.status}). قد يكون هناك حظر CORS.`);
    return this.loadGLBFromArrayBuffer(await res.arrayBuffer(), name);
  }

  loadGLBFromArrayBuffer(buffer, name = 'model.glb') {
    return new Promise((resolve, reject) => {
      const loader = new GLTFLoader();
      loader.parse(buffer, '', (gltf) => {
        this.clearImported();
        const root = gltf.scene || gltf.scenes[0];
        root.name = name.replace(/\.[^.]+$/, '');
        const bounds = new THREE.Box3().setFromObject(root);
        if (!bounds.isEmpty()) {
          const size = new THREE.Vector3();
          bounds.getSize(size);
          const factor = 2.4 / Math.max(size.x, size.y, size.z, 0.001);
          root.scale.setScalar(factor);
          root.updateMatrixWorld(true);
          const normalized = new THREE.Box3().setFromObject(root);
          const center = new THREE.Vector3();
          normalized.getCenter(center);
          root.position.x -= center.x;
          root.position.z -= center.z;
          root.position.y -= normalized.min.y;
        }
        root.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        this.importedRoot.add(root);
        if (this.shadingMode === 'anime') updateSceneShading(this.importedRoot, 'anime', false);
        this.frameModel();
        resolve(root);
      }, (err) => reject(new Error(`ملف GLB غير صالح أو تالف: ${err?.message || err}`)));
    });
  }

  exportToGLB(filename = 'sculpt-model.glb', includeOutlines = false) {
    return new Promise((resolve, reject) => {
      if (!this.modelRoot.children.length && !this.importedRoot.children.length) {
        reject(new Error('المشهد فارغ ولا يوجد مجسم للتصدير.'));
        return;
      }
      const exportRoot = new THREE.Group();
      exportRoot.name = 'ExportedSculpt';
      const cloneClean = (source) => {
        const clone = source.clone(true);
        const remove = [];
        clone.traverse((obj) => {
          if (obj.userData?.isOutline && !includeOutlines) remove.push(obj);
        });
        for (const obj of remove) obj.parent?.remove(obj);
        return clone;
      };
      if (this.modelRoot.children.length) exportRoot.add(cloneClean(this.modelRoot));
      if (this.importedRoot.children.length) exportRoot.add(cloneClean(this.importedRoot));
      new GLTFExporter().parse(exportRoot, (result) => {
        if (!(result instanceof ArrayBuffer)) {
          reject(new Error('تعذر توليد ملف GLB الثنائي.'));
          return;
        }
        const blob = new Blob([result], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename.endsWith('.glb') ? filename : `${filename}.glb`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        resolve({ bytes: blob.size, filename: link.download });
      }, (err) => reject(new Error(`فشل تصدير GLB: ${err?.message || err}`)), { binary: true, onlyVisible: true });
    });
  }

  dispose() {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this._boundResize);
    this.clearProcedural();
    this.clearImported();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
