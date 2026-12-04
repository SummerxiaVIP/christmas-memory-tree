/**
 * 多层银河背景：渐变天幕、远景星场、旋臂星尘、星云和三维流星。
 * 所有元素使用低成本程序纹理和 Points/Sprite，避免额外图片下载。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { scene, camera } from './scene.js';

let skyDome = null;
let starField = null;
let twinkleField = null;
let galaxyGroup = null;
let galaxyDust = null;
let nebulas = [];
let comets = [];
let glowTexture = null;
let pointerX = 0;
let pointerY = 0;
let targetPointerX = 0;
let targetPointerY = 0;

const qualityScale = {
    high: 1,
    medium: 0.62,
    low: 0.34,
};

export function initGalaxy() {
    const scale = qualityScale[CONFIG.activeQuality] ?? 1;

    scene.background = new THREE.Color(0x01060c);
    scene.fog = new THREE.FogExp2(0x03101b, 0.0085);

    glowTexture = createGlowTexture();
    skyDome = createSkyDome();
    scene.add(skyDome);

    starField = createStarField(Math.round(3600 * scale));
    scene.add(starField);

    twinkleField = createTwinkleField(Math.round(920 * scale));
    scene.add(twinkleField);

    galaxyGroup = new THREE.Group();
    galaxyGroup.position.set(-8, 13, -34);
    galaxyGroup.rotation.set(0.25, -0.35, -0.16);
    galaxyDust = createGalaxySpiral(Math.round(2800 * scale));
    galaxyGroup.add(galaxyDust);
    scene.add(galaxyGroup);

    nebulas = createNebulas(6, scale);
    nebulas.forEach((nebula) => scene.add(nebula));

    comets = Array.from({ length: 4 }, (_, index) => createComet(index));
    comets.forEach((comet) => scene.add(comet.line));

    window.addEventListener(
        'pointermove',
        (event) => {
            targetPointerX = (event.clientX / window.innerWidth - 0.5) * 2;
            targetPointerY = (event.clientY / window.innerHeight - 0.5) * 2;
        },
        { passive: true }
    );
}

export function updateGalaxy(delta, elapsed, audioEnergy = 0) {
    if (!skyDome) return;

    pointerX += (targetPointerX - pointerX) * Math.min(1, delta * 1.8);
    pointerY += (targetPointerY - pointerY) * Math.min(1, delta * 1.8);

    skyDome.material.uniforms.uTime.value = elapsed;
    skyDome.rotation.y += delta * 0.0025;

    if (starField) {
        starField.rotation.y += delta * 0.006;
        starField.rotation.x = pointerY * 0.012;
        starField.position.x = pointerX * 0.7;
    }

    if (twinkleField) {
        twinkleField.material.uniforms.uTime.value = elapsed;
        twinkleField.material.uniforms.uEnergy.value = audioEnergy;
        twinkleField.rotation.y += delta * 0.0035;
        twinkleField.rotation.x = pointerY * 0.018;
    }

    if (galaxyGroup) {
        galaxyGroup.rotation.y += delta * 0.012;
        galaxyGroup.rotation.x = 0.25 + pointerY * 0.025;
        galaxyGroup.rotation.z = -0.16 - pointerX * 0.02;
    }

    if (galaxyDust) {
        galaxyDust.material.opacity =
            0.62 + Math.sin(elapsed * 0.45) * 0.1 + audioEnergy * 0.18;
    }

    nebulas.forEach((nebula, index) => {
        const pulse = 1 + Math.sin(elapsed * 0.16 + index * 1.7) * 0.045;
        nebula.scale.setScalar(nebula.userData.baseScale * pulse);
        nebula.material.opacity =
            nebula.userData.baseOpacity * (0.82 + Math.sin(elapsed * 0.22 + index) * 0.18);
        nebula.position.x += Math.sin(elapsed * 0.035 + index) * delta * 0.028;
    });

    updateComets(delta, elapsed);
}

function createSkyDome() {
    const geometry = new THREE.SphereGeometry(260, 48, 32);
    const material = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
            uTime: { value: 0 },
            uTop: { value: new THREE.Color(0x01050b) },
            uHorizon: { value: new THREE.Color(0x082234) },
            uNebulaA: { value: new THREE.Color(0x184c70) },
            uNebulaB: { value: new THREE.Color(0x5b316f) },
        },
        vertexShader: `
            varying vec3 vDirection;
            void main() {
                vDirection = normalize(position);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float uTime;
            uniform vec3 uTop;
            uniform vec3 uHorizon;
            uniform vec3 uNebulaA;
            uniform vec3 uNebulaB;
            varying vec3 vDirection;

            float hash(vec2 p) {
                p = fract(p * vec2(123.34, 456.21));
                p += dot(p, p + 45.32);
                return fract(p.x * p.y);
            }

            float noise(vec2 p) {
                vec2 i = floor(p);
                vec2 f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                return mix(
                    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
                    f.y
                );
            }

            float fbm(vec2 p) {
                float value = 0.0;
                float amplitude = 0.55;
                for (int i = 0; i < 5; i++) {
                    value += noise(p) * amplitude;
                    p = p * 2.03 + 11.7;
                    amplitude *= 0.48;
                }
                return value;
            }

            void main() {
                vec3 dir = normalize(vDirection);
                float height = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
                vec3 color = mix(uHorizon, uTop, smoothstep(0.08, 0.9, height));

                float longitude = atan(dir.z, dir.x);
                vec2 cloudUv = vec2(longitude * 1.2, dir.y * 3.2);
                float cloudNoise = fbm(cloudUv * 1.35 + vec2(uTime * 0.008, 0.0));
                float band = 1.0 - smoothstep(0.04, 0.34, abs(dir.y + dir.x * 0.16 - 0.16));
                float cloud = smoothstep(0.48, 0.82, cloudNoise) * band;
                vec3 nebulaColor = mix(uNebulaA, uNebulaB, cloudNoise);
                color += nebulaColor * cloud * 0.32;

                float vignette = smoothstep(0.0, 0.88, length(dir.xy));
                color *= 1.0 - vignette * 0.13;
                gl_FragColor = vec4(color, 1.0);
            }
        `,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    return mesh;
}

function createStarField(count) {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
        const radius = 70 + Math.random() * 150;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);

        positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = radius * Math.cos(phi);
        positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

        const hue = Math.random() < 0.16 ? 0.55 : Math.random() < 0.3 ? 0.12 : 0.08;
        color.setHSL(hue, 0.5 + Math.random() * 0.22, 0.62 + Math.random() * 0.3);
        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
        size: 1.02,
        map: glowTexture,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        fog: false,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
}

function createTwinkleField(count) {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
        const radius = 58 + Math.random() * 138;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = radius * Math.cos(phi);
        positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

        const palette = Math.random();
        if (palette < 0.42) color.setHSL(0.12, 0.72, 0.76);
        else if (palette < 0.74) color.setHSL(0.54, 0.65, 0.8);
        else color.setHSL(0.75, 0.5, 0.78);
        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;

        sizes[i] = 1.2 + Math.random() * 3.4;
        phases[i] = Math.random() * Math.PI * 2;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const material = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
            uEnergy: { value: 0 },
        },
        vertexShader: `
            uniform float uTime;
            uniform float uPixelRatio;
            uniform float uEnergy;
            attribute vec3 aColor;
            attribute float aSize;
            attribute float aPhase;
            varying vec3 vColor;
            varying float vTwinkle;
            void main() {
                vColor = aColor;
                float pulse = 0.58 + 0.42 * sin(uTime * 1.7 + aPhase);
                pulse = min(1.35, pulse + uEnergy * 0.5);
                vTwinkle = pulse;
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                gl_PointSize = aSize * uPixelRatio * (0.7 + pulse * 0.75);
                gl_Position = projectionMatrix * mvPosition;
            }
        `,
        fragmentShader: `
            varying vec3 vColor;
            varying float vTwinkle;
            void main() {
                vec2 p = gl_PointCoord - vec2(0.5);
                float radius = length(p);
                if (radius > 0.5) discard;
                float glow = smoothstep(0.5, 0.02, radius);
                float cross = max(
                    smoothstep(0.05, 0.0, abs(p.x)) * smoothstep(0.42, 0.0, abs(p.y)),
                    smoothstep(0.05, 0.0, abs(p.y)) * smoothstep(0.42, 0.0, abs(p.x))
                );
                float alpha = glow * (0.55 + vTwinkle * 0.45) + cross * 0.55;
                gl_FragColor = vec4(vColor * (1.25 + vTwinkle * 0.55), alpha);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
}

function createGalaxySpiral(count) {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();
    const arms = 4;

    for (let i = 0; i < count; i++) {
        const radius = 13 + Math.pow(Math.random(), 0.7) * 78;
        const arm = Math.floor(Math.random() * arms);
        const angle =
            (arm / arms) * Math.PI * 2 +
            radius * 0.045 +
            gaussian() * (0.18 + radius * 0.002);
        const flatten = 0.44 + Math.random() * 0.1;

        positions[i * 3] = Math.cos(angle) * radius;
        positions[i * 3 + 1] = gaussian() * (1.2 + radius * 0.035);
        positions[i * 3 + 2] = Math.sin(angle) * radius * flatten;

        if (Math.random() < 0.34) {
            color.setHSL(0.11, 0.72, 0.62 + Math.random() * 0.22);
        } else if (Math.random() < 0.58) {
            color.setHSL(0.53, 0.66, 0.66 + Math.random() * 0.2);
        } else {
            color.setHSL(0.72, 0.5, 0.62 + Math.random() * 0.22);
        }

        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
        size: 0.68,
        map: glowTexture,
        vertexColors: true,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        fog: false,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
}

function createNebulas(count, scale) {
    const textures = [
        createCloudTexture(0x58b8dc),
        createCloudTexture(0x9b6ac7),
        createCloudTexture(0x4ad7b1),
    ];
    const total = Math.max(2, Math.round(count * Math.max(scale, 0.55)));

    return Array.from({ length: total }, (_, index) => {
        const material = new THREE.SpriteMaterial({
            map: textures[index % textures.length],
            color: [0x79ccea, 0xb38bd9, 0x73e4ca][index % 3],
            transparent: true,
            opacity: 0.18 + (index % 3) * 0.032,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: true,
            fog: false,
        });
        const sprite = new THREE.Sprite(material);
        const spread = 56;
        sprite.position.set(
            (Math.random() - 0.5) * spread * 2,
            14 + (Math.random() - 0.5) * 30,
            -72 - Math.random() * 30
        );
        const baseScale = 38 + Math.random() * 38;
        sprite.scale.setScalar(baseScale);
        sprite.userData.baseScale = baseScale;
        sprite.userData.baseOpacity = material.opacity;
        return sprite;
    });
}

function createComet(index) {
    const segments = 18;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(segments * 3), 3)
    );
    const material = new THREE.LineBasicMaterial({
        color: index % 2 ? 0xbbe8ff : 0xffe7a8,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
    });
    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false;
    const comet = {
        line,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        progress: Math.random(),
        speed: 0.18 + Math.random() * 0.16,
        wait: index * 0.7,
    };
    resetComet(comet);
    return comet;
}

function updateComets(delta, elapsed) {
    comets.forEach((comet) => {
        if (comet.wait > 0) {
            comet.wait -= delta;
            comet.line.visible = false;
            return;
        }

        comet.line.visible = true;
        comet.progress += delta * comet.speed;
        if (comet.progress > 1.22) {
            resetComet(comet);
            return;
        }

        const positions = comet.line.geometry.attributes.position;
        for (let i = 0; i < positions.count; i++) {
            const t = THREE.MathUtils.clamp(comet.progress - i * 0.012, 0, 1);
            const x = THREE.MathUtils.lerp(comet.start.x, comet.end.x, t);
            const y = THREE.MathUtils.lerp(comet.start.y, comet.end.y, t);
            const z = THREE.MathUtils.lerp(comet.start.z, comet.end.z, t);
            positions.setXYZ(i, x, y + Math.sin(elapsed * 2 + i) * 0.025, z);
        }
        positions.needsUpdate = true;
        comet.line.material.opacity = 0.72 * Math.sin(Math.min(1, comet.progress) * Math.PI);
    });
}

function resetComet(comet) {
    const depth = -24 - Math.random() * 44;
    const fromLeft = Math.random() > 0.5;
    comet.start.set(fromLeft ? -70 : 70, 15 + Math.random() * 28, depth);
    comet.end.set(fromLeft ? 65 : -65, -18 + Math.random() * 18, depth - 18);
    comet.progress = 0;
    comet.speed = 0.18 + Math.random() * 0.17;
    comet.wait = 1.6 + Math.random() * 6.5;
    comet.line.material.opacity = 0;
}

function createGlowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.12, 'rgba(255,255,255,0.96)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.4)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function createCloudTexture(tint) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    const color = new THREE.Color(tint);
    const rgb = `${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)}`;

    context.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 24; i++) {
        const x = size * (0.2 + Math.random() * 0.6);
        const y = size * (0.2 + Math.random() * 0.6);
        const radius = size * (0.06 + Math.random() * 0.16);
        const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, `rgba(${rgb}, 0.16)`);
        gradient.addColorStop(0.42, `rgba(${rgb}, 0.07)`);
        gradient.addColorStop(1, `rgba(${rgb}, 0)`);
        context.fillStyle = gradient;
        context.fillRect(0, 0, size, size);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function gaussian() {
    return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
}
