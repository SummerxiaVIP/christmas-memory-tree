/**
 * Three.js 场景搭建：渲染器、相机、灯光、环境贴图、Bloom 后期、鼠标轨道控制。
 *
 * 这里导出的 scene / camera / mainGroup 等是 ES Module 的 live binding，
 * 其他模块 import 后拿到的始终是 initScene() 赋值之后的实例。
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { CONFIG, STATE } from './config.js';

export let scene;
export let camera;
export let renderer;
export let composer;
export let controls;
/** 整棵树（装饰物 + 金尘 + 照片）都挂在这个 group 上，方便整体旋转。 */
export let mainGroup;

export const clock = new THREE.Clock();
let gradePass = null;
let bokehPass = null;
let bloomPassRef = null;

export function initScene() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.colors.bg);
    scene.fog = new THREE.FogExp2(CONFIG.colors.fog, 0.015);

    camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 2, CONFIG.camera.z);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.4;
    container.appendChild(renderer.domElement);

    mainGroup = new THREE.Group();
    scene.add(mainGroup);

    setupEnvironment();
    setupLights();
    setupControls();
    setupPostProcessing();

    window.addEventListener('resize', onResize);
}

function setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
}

function setupLights() {
    scene.add(new THREE.AmbientLight(0xffffff, 0.76));

    const innerLight = new THREE.PointLight(0xffaa00, 3.4, 22);
    innerLight.position.set(0, 5, 0);
    mainGroup.add(innerLight);

    const spotGold = new THREE.SpotLight(0xffcc66, 1200);
    spotGold.position.set(30, 40, 40);
    spotGold.angle = 0.5;
    spotGold.penumbra = 0.5;
    scene.add(spotGold);

    // 蓝色背光，营造月光感
    const spotBlue = new THREE.SpotLight(0x6688ff, 800);
    spotBlue.position.set(-30, 20, -30);
    scene.add(spotBlue);

    const fill = new THREE.DirectionalLight(0xffeebb, 0.8);
    fill.position.set(0, 0, 50);
    scene.add(fill);
}

/**
 * 鼠标 / 触摸控制。
 * 之前的版本 import 了 OrbitControls 却从未实例化，所以没有摄像头时整个项目是不能交互的。
 */
function setupControls() {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = CONFIG.camera.minDistance;
    controls.maxDistance = CONFIG.camera.maxDistance;
    controls.target.set(0, 2, 0);

    // 用户拖拽时暂停树的自转，松手后恢复，避免两种旋转叠加导致晕眩。
    controls.addEventListener('start', () => { STATE.userControllingCamera = true; });
    controls.addEventListener('end', () => { STATE.userControllingCamera = false; });

    controls.update();
}

function setupPostProcessing() {
    // Bloom 在所有档位都保留：这套「香槟金辉光」是项目的整个视觉基调，
    // 关掉之后画面会立刻发灰发平。它的开销主要跟分辨率走，
    // 所以低配档是靠降 pixelRatio 和粒子数来省，而不是砍掉辉光。
    const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.72, 0.46, 0.82
    );
    bloomPass.threshold = 0.82;
    bloomPass.strength = 0.68;
    bloomPass.radius = 0.46;
    bloomPassRef = bloomPass;

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));

    if (CONFIG.activeQuality !== 'low') {
        bokehPass = new BokehPass(scene, camera, {
            focus: 44,
            aperture: CONFIG.activeQuality === 'high' ? 0.00013 : 0.00009,
            maxblur: CONFIG.activeQuality === 'high' ? 0.007 : 0.0055,
        });
        composer.addPass(bokehPass);
    }

    composer.addPass(bloomPass);
    gradePass = new ShaderPass(CINEMATIC_GRADE_SHADER);
    gradePass.material.uniforms.uResolution.value.set(
        window.innerWidth,
        window.innerHeight
    );
    composer.addPass(gradePass);
}

const CINEMATIC_GRADE_SHADER = {
    uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    },
    vertexShader: `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uTime;
        uniform vec2 uResolution;
        varying vec2 vUv;

        float hash(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
        }

        void main() {
            vec2 center = vUv - vec2(0.5);
            float aberration = 0.0008 + length(center) * 0.0012;
            vec3 color;
            color.r = texture2D(tDiffuse, vUv + center * aberration).r;
            color.g = texture2D(tDiffuse, vUv).g;
            color.b = texture2D(tDiffuse, vUv - center * aberration).b;

            float luminance = dot(color, vec3(0.299, 0.587, 0.114));
            vec3 shadowTint = vec3(0.88, 1.01, 1.09);
            vec3 highlightTint = vec3(1.08, 1.01, 0.9);
            color *= mix(shadowTint, highlightTint, smoothstep(0.18, 0.72, luminance));

            float vignette = 1.0 - smoothstep(0.28, 0.76, length(center * vec2(1.04, 0.9))) * 0.24;
            color *= vignette;

            float grain = hash(vUv * uResolution + uTime * 17.0) - 0.5;
            color += grain * 0.012;
            gl_FragColor = vec4(color, 1.0);
        }
    `,
};

export function updatePostProcessing(elapsed) {
    if (gradePass) gradePass.material.uniforms.uTime.value = elapsed;
    if (bokehPass) {
        bokehPass.uniforms.focus.value = 44 + Math.sin(elapsed * 0.22) * 0.9;
    }
}

export function setBloomEnergy(energy) {
    if (!bloomPassRef) return;
    bloomPassRef.strength = 0.66 + energy * 0.24;
}

function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    if (gradePass) {
        gradePass.material.uniforms.uResolution.value.set(
            window.innerWidth,
            window.innerHeight
        );
    }
}
