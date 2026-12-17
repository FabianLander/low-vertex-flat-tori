/**
 * stage — the gallery studio for this repo: site-paper background with no visible floor, soft
 * studio light (a broad warm key that casts soft shadows, a cool fill, a faint rim, a room
 * environment), a soft contact shadow on an invisible table, ACES tone mapping, and an orbit
 * camera that drifts slowly until the viewer grabs it.
 *
 * Stands in for the pilot's studio module (elliptic-curve-viz `@/studio`), which this repo
 * does not have. Y is up.
 */
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

import type { Look } from './house'

export interface View { radius: number; elevation: number; target: THREE.Vector3; fill?: number }

export interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  key: THREE.DirectionalLight
  /** True once the viewer has grabbed the camera. */
  readonly grabbed: boolean
  /** Place the camera at (azimuth, elevation) around the origin so a ball of `radius` fills `fill` of the short side. */
  frame(radius: number, opts?: { azimuth?: number; elevation?: number; fill?: number; target?: THREE.Vector3 }): void
  /** Drive the camera (keeping the current azimuth) — ignored once the viewer has grabbed it. */
  drive(view: View): void
  /** The invisible table: its height, and the half-width of the contact shadow. */
  setGround(y: number, extent: number): void
  /** Screen-space shift of the framed object, in pixels (to clear an overlay). */
  setShift(x: number, y: number): void
  /** Called every frame before rendering. */
  onFrame(fn: (dt: number) => void): void
  start(): void
}

export function makeStage(look: Look, mount: HTMLElement = document.body): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.domElement.style.cssText = 'display:block;touch-action:none'
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = look === 'dark' ? 0.95 : 1.0
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  mount.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const bg = look === 'dark' ? 0x1e1d1b : 0xf7f5f0
  scene.background = new THREE.Color(bg)
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = look === 'dark' ? 0.2 : 0.24

  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.01, 200)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.enablePan = false
  controls.autoRotate = true
  controls.autoRotateSpeed = 0.4
  controls.maxPolarAngle = Math.PI * 0.49
  let grabbed = false
  controls.addEventListener('start', () => { controls.autoRotate = false; grabbed = true })

  // Lights. A broad warm key from above-front-left with soft shadows (self-shadowing is what
  // makes a folded sheet read as paper); a cool fill low on the other side so the faces
  // turned from the key still separate; a faint rim from behind to catch the creases.
  const key = new THREE.DirectionalLight(0xfff1e0, look === 'dark' ? 2.6 : 2.9)
  key.position.set(-3.4, 3.8, 2.4)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.radius = 5
  key.shadow.blurSamples = 16
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.022
  const s = key.shadow.camera as THREE.OrthographicCamera
  s.left = s.bottom = -2.6; s.right = s.top = 2.6; s.near = 0.5; s.far = 14
  scene.add(key)
  const fill = new THREE.DirectionalLight(0xdce6ff, 0.55)
  fill.position.set(3.2, 1.0, 1.6)
  scene.add(fill)
  const rim = new THREE.DirectionalLight(0xffffff, 0.45)
  rim.position.set(0.5, 2.0, -4)
  scene.add(rim)
  scene.add(new THREE.HemisphereLight(0xffffff, look === 'dark' ? 0x2a2826 : 0xe6e0d4, 0.12))

  // ── contact shadow: render depth from beneath the table, blur, lay it on the table ──
  const RES = 512
  const rt = new THREE.WebGLRenderTarget(RES, RES)
  const rtBlur = new THREE.WebGLRenderTarget(RES, RES)
  rt.texture.generateMipmaps = rtBlur.texture.generateMipmaps = false
  const shadowGroup = new THREE.Group()
  scene.add(shadowGroup)
  const planeGeo = new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2)
  const shadowMat = new THREE.MeshBasicMaterial({ map: rt.texture, transparent: true, opacity: look === 'dark' ? 0.55 : 0.36, depthWrite: false, toneMapped: false })
  const shadowPlane = new THREE.Mesh(planeGeo, shadowMat)
  shadowPlane.renderOrder = -1
  shadowPlane.scale.y = -1
  shadowGroup.add(shadowPlane)
  const blurPlane = new THREE.Mesh(planeGeo)
  blurPlane.visible = false
  shadowGroup.add(blurPlane)
  const shadowCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  shadowCam.rotation.x = Math.PI / 2
  shadowGroup.add(shadowCam)
  const depthMat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
  depthMat.onBeforeCompile = (sh) => {
    sh.uniforms.darkness = { value: 1.0 }
    sh.fragmentShader = 'uniform float darkness;\n' + sh.fragmentShader.replace(
      'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'gl_FragColor = vec4( vec3( 0.0 ), pow( 1.0 - fragCoordZ, 4.0 ) * darkness );',
    )
  }
  depthMat.depthTest = depthMat.depthWrite = false
  const blurMat = (horizontal: boolean) => new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, h: { value: 1 / RES } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float h; varying vec2 vUv;
      void main(){ vec4 s = vec4(0.0); vec2 d = ${horizontal ? 'vec2(h, 0.0)' : 'vec2(0.0, h)'};
        s += texture2D(tDiffuse, vUv - 4.0*d)*0.051; s += texture2D(tDiffuse, vUv - 3.0*d)*0.0918;
        s += texture2D(tDiffuse, vUv - 2.0*d)*0.12245; s += texture2D(tDiffuse, vUv - d)*0.1531;
        s += texture2D(tDiffuse, vUv)*0.1633; s += texture2D(tDiffuse, vUv + d)*0.1531;
        s += texture2D(tDiffuse, vUv + 2.0*d)*0.12245; s += texture2D(tDiffuse, vUv + 3.0*d)*0.0918;
        s += texture2D(tDiffuse, vUv + 4.0*d)*0.051; gl_FragColor = s; }`,
    depthTest: false,
  })
  const hBlur = blurMat(true), vBlur = blurMat(false)
  let groundSet = false
  let shadowHeight = 1.2
  function setGround(y: number, extent: number): void {
    groundSet = true
    shadowGroup.position.y = y - 0.012
    shadowPlane.scale.set(2 * extent, -1, 2 * extent)
    blurPlane.scale.set(2 * extent, 1, 2 * extent)
    shadowCam.left = shadowCam.bottom = -extent
    shadowCam.right = shadowCam.top = extent
    shadowHeight = extent * 0.9
    shadowCam.far = shadowHeight
    shadowCam.updateProjectionMatrix()
  }
  function blur(amount: number): void {
    blurPlane.visible = true
    blurPlane.material = hBlur
    hBlur.uniforms.tDiffuse.value = rt.texture
    hBlur.uniforms.h.value = amount / RES
    renderer.setRenderTarget(rtBlur)
    renderer.render(blurPlane, shadowCam)
    blurPlane.material = vBlur
    vBlur.uniforms.tDiffuse.value = rtBlur.texture
    vBlur.uniforms.h.value = amount / RES
    renderer.setRenderTarget(rt)
    renderer.render(blurPlane, shadowCam)
    blurPlane.visible = false
  }
  function renderContactShadow(): void {
    if (!groundSet) { shadowPlane.visible = false; return }
    const bgWas = scene.background
    scene.background = null
    shadowPlane.visible = false
    scene.overrideMaterial = depthMat
    const cc = renderer.getClearAlpha()
    renderer.setClearAlpha(0)
    renderer.setRenderTarget(rt)
    renderer.clear()
    renderer.render(scene, shadowCam)
    scene.overrideMaterial = null
    blur(2.2)
    blur(0.9)
    renderer.setRenderTarget(null)
    renderer.setClearAlpha(cc)
    scene.background = bgWas
    shadowPlane.visible = true
  }

  // ── camera ──
  let frameRadius = 1
  let frameFill = 0.7
  let shiftX = 0, shiftY = 0
  function distanceFor(radius = frameRadius, fill = frameFill): number {
    const vfov = (camera.fov * Math.PI) / 180
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect)
    const half = Math.min(vfov, hfov) / 2
    return radius / Math.sin(half) / fill
  }
  function applyShift(): void {
    const w = window.innerWidth, h = window.innerHeight
    if (shiftX || shiftY) camera.setViewOffset(w, h, -shiftX, -shiftY, w, h)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
  }
  function frame(radius: number, opts: { azimuth?: number; elevation?: number; fill?: number; target?: THREE.Vector3 } = {}): void {
    frameRadius = radius
    frameFill = opts.fill ?? 0.7
    const az = opts.azimuth ?? 0.6, el = opts.elevation ?? 0.55
    const d = distanceFor()
    const t = opts.target ?? new THREE.Vector3()
    controls.target.copy(t)
    camera.position.set(t.x + d * Math.cos(el) * Math.sin(az), t.y + d * Math.sin(el), t.z + d * Math.cos(el) * Math.cos(az))
    camera.near = d / 50
    camera.far = d * 20
    camera.updateProjectionMatrix()
    controls.update()
  }
  function drive(view: View): void {
    if (grabbed) return
    const az = controls.getAzimuthalAngle()
    const d = distanceFor(view.radius, view.fill ?? frameFill)
    const el = view.elevation
    const t = view.target
    controls.target.copy(t)
    camera.position.set(t.x + d * Math.cos(el) * Math.sin(az), t.y + d * Math.sin(el), t.z + d * Math.cos(el) * Math.cos(az))
    camera.near = d / 50
    camera.far = d * 20
    camera.updateProjectionMatrix()
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    renderer.setSize(window.innerWidth, window.innerHeight)
    applyShift()
  })
  camera.aspect = window.innerWidth / window.innerHeight

  const hooks: ((dt: number) => void)[] = []
  let last = performance.now()
  function tick(now: number): void {
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    for (const h of hooks) h(dt)
    controls.update()
    // a tight depth range: the layers of a flat-folded sheet are a hair apart
    const dist = camera.position.distanceTo(controls.target)
    camera.near = dist * 0.25
    camera.far = dist * 4
    camera.updateProjectionMatrix()
    renderContactShadow()
    renderer.render(scene, camera)
  }

  return {
    renderer, scene, camera, controls, key, frame, drive, setGround,
    get grabbed() { return grabbed },
    setShift: (x, y) => { shiftX = x; shiftY = y; applyShift() },
    onFrame: (fn) => { hooks.push(fn) },
    start: () => renderer.setAnimationLoop(tick),
  }
}
