/**
 * 树身：装饰物（方块 / 球 / 拐杖糖）、顶端的星星、悬浮金尘。
 *
 * 装饰物和金尘全部走 InstancedMesh：同一种「几何体 + 材质」的组合只提交一次
 * draw call。合起来 3500 个粒子从 3500 次 draw call 降到 6 次，
 * 这是中低端设备能跑满帧的关键。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup, camera, clock } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';
import { createCaneTexture, createSnowflakeTexture } from './utils.js';

let star = null;
let trunk = null;
let treeStructure = null;
let fairyGarland = null;

export function createTree() {
    const caneCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.5, 0),
        new THREE.Vector3(0, 0.3, 0),
        new THREE.Vector3(0.1, 0.5, 0),
        new THREE.Vector3(0.3, 0.4, 0),
    ]);

    const geo = {
        sphere: new THREE.SphereGeometry(0.5, 32, 32),
        box: new THREE.BoxGeometry(0.55, 0.55, 0.55),
        cane: new THREE.TubeGeometry(caneCurve, 16, 0.08, 8, false),
    };

    const mat = {
        gold: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.champagneGold,
            metalness: 1.0, roughness: 0.1,
            envMapIntensity: 2.0,
            emissive: 0x443300, emissiveIntensity: 0.3,
        }),
        green: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.deepGreen,
            metalness: 0.2, roughness: 0.8,
            emissive: 0x002200, emissiveIntensity: 0.2,
        }),
        red: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.accentRed,
            metalness: 0.3, roughness: 0.2, clearcoat: 1.0,
            emissive: 0x330000,
        }),
        cane: new THREE.MeshStandardMaterial({ map: createCaneTexture(), roughness: 0.4 }),
    };

    // 每种装饰物的出现权重，加起来是 1
    const kinds = [
        { type: 'BOX',          geo: geo.box,    mat: mat.green, weight: 0.38 },
        { type: 'GOLD_BOX',     geo: geo.box,    mat: mat.gold,  weight: 0.22 },
        { type: 'GOLD_SPHERE',  geo: geo.sphere, mat: mat.gold,  weight: 0.16 },
        { type: 'RED',          geo: geo.sphere, mat: mat.red,   weight: 0.20 },
        { type: 'CANE',         geo: geo.cane,   mat: mat.cane,  weight: 0.04 },
    ];

    // InstancedMesh 的容量必须提前确定，所以先掷骰子决定每种各有几个
    const assignments = rollKinds(kinds, CONFIG.particles.count);

    kinds.forEach((kind, k) => {
        const total = assignments[k];
        if (!total) return;

        const instanced = makeInstancedMesh(kind.geo, kind.mat, total);

        for (let i = 0; i < total; i++) {
            const holder = new THREE.Object3D();
            holder.scale.setScalar(0.24 + Math.random() * 0.34);
            holder.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
            particleSystem.push(new Particle(holder, kind.type, false, { mesh: instanced, index: i }));
        }
    });

    trunk = createTrunk();
    mainGroup.add(trunk);

    treeStructure = createTreeStructure();
    mainGroup.add(treeStructure);

    fairyGarland = createFairyGarland();
    mainGroup.add(fairyGarland);

    star = createStar();
    mainGroup.add(star);
}

/** 按权重把 total 个名额分配给各种装饰物。 */
function rollKinds(kinds, total) {
    const counts = new Array(kinds.length).fill(0);

    for (let i = 0; i < total; i++) {
        let r = Math.random();
        let k = 0;
        while (k < kinds.length - 1 && (r -= kinds[k].weight) >= 0) k++;
        counts[k]++;
    }

    return counts;
}

function makeInstancedMesh(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // 粒子散开后会远超初始包围球，交给 GPU 画就好，不值得每帧重算
    mesh.frustumCulled = false;
    mainGroup.add(mesh);
    return registerInstancedMesh(mesh);
}

/**
 * 让星星始终正对镜头。
 *
 * 星星是一个沿 Z 轴挤出的扁平五角星，而整棵树是持续自转的 —— 每转过 90°
 * 就会看到它的侧面，变成一块没有形状的金片。做成 billboard 之后，
 * 无论树怎么转、用户怎么拖动视角，星星都保持完整的五角形。
 */
export function updateStar(audioEnergy = 0) {
    if (!star) return;

    star.lookAt(camera.position);

    // 轻微的明暗呼吸，让树顶不至于死板
    const pulse =
        1.0 + 0.35 * Math.sin(clock.elapsedTime * 1.6) + audioEnergy * 0.75;
    star.material.emissiveIntensity = pulse;
    if (fairyGarland) {
        fairyGarland.material.opacity =
            0.56 + Math.sin(clock.elapsedTime * 1.2) * 0.16 + audioEnergy * 0.2;
        fairyGarland.rotation.y += 0.0009;
    }
}

export function updateTreeStructure(delta, mode) {
    if (!trunk) return;
    const targetOpacity = mode === 'TREE' ? 1 : 0.24;
    const targetScale = mode === 'TREE' ? 1 : 0.88;
    const amount = Math.min(1, delta * 3.2);

    trunk.materials.forEach((material) => {
        material.opacity += (targetOpacity - material.opacity) * amount;
    });
    treeStructure.materials.forEach((material) => {
        if (material.userData.baseOpacity === undefined) {
            material.userData.baseOpacity = material.opacity;
        }
        material.opacity +=
            (material.userData.baseOpacity * targetOpacity - material.opacity) * amount;
    });
    trunk.scale.y += (targetScale - trunk.scale.y) * amount;
    trunk.position.y +=
        ((mode === 'TREE' ? 0 : -0.45) - trunk.position.y) * amount;
    treeStructure.scale.y += (targetScale - treeStructure.scale.y) * amount;
    treeStructure.position.y +=
        ((mode === 'TREE' ? 0 : -0.25) - treeStructure.position.y) * amount;
}

function createStar() {
    const shape = new THREE.Shape();
    const points = 5;
    const outerRadius = 1.18;
    const innerRadius = 0.53;

    for (let i = 0; i < points * 2; i++) {
        const angle = (i * Math.PI) / points + Math.PI / 2;
        const r = i % 2 === 0 ? outerRadius : innerRadius;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 0.4,
        bevelEnabled: true,
        bevelThickness: 0.1,
        bevelSize: 0.1,
        bevelSegments: 2,
    });
    geometry.center();

    const material = new THREE.MeshStandardMaterial({
        color: 0xffdd88,
        emissive: 0xffaa00, emissiveIntensity: 1.0,
        metalness: 1.0, roughness: 0,
    });

    const star = new THREE.Mesh(geometry, material);
    star.position.set(0, CONFIG.particles.treeHeight / 2 + 0.58, 0);
    return star;
}

function createTrunk() {
    const group = new THREE.Group();
    const bark = new THREE.MeshStandardMaterial({
        color: 0x5a301b,
        roughness: 0.94,
        metalness: 0,
        emissive: 0x210c05,
        emissiveIntensity: 0.34,
        transparent: true,
        opacity: 1,
    });
    const barkLight = new THREE.MeshStandardMaterial({
        color: 0x6a3a20,
        roughness: 0.88,
        emissive: 0x1d0b04,
        emissiveIntensity: 0.2,
        transparent: true,
        opacity: 1,
    });
    const snow = new THREE.MeshStandardMaterial({
        color: 0xe8f3ef,
        roughness: 0.75,
        emissive: 0x7b9990,
        emissiveIntensity: 0.12,
        transparent: true,
        opacity: 0.92,
    });

    const main = new THREE.Mesh(
        new THREE.CylinderGeometry(0.82, 1.26, 3.15, 14, 4),
        bark
    );
    main.position.y = -13.1;
    group.add(main);

    for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.88 + i * 0.09, 0.025, 6, 24),
            barkLight
        );
        ring.position.y = -12.2 - i * 0.62;
        ring.rotation.x = Math.PI / 2;
        group.add(ring);
    }

    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 7; i++) {
        const angle = (i / 7) * Math.PI * 2 + 0.3;
        const direction = new THREE.Vector3(
            Math.cos(angle),
            -0.22,
            Math.sin(angle)
        ).normalize();
        const root = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.35, 2.2, 7),
            i % 2 ? barkLight : bark
        );
        root.quaternion.setFromUnitVectors(up, direction);
        root.position.copy(direction).multiplyScalar(0.72);
        root.position.y = -14.25;
        group.add(root);
    }

    const snowMound = new THREE.Mesh(
        new THREE.SphereGeometry(2.45, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        snow
    );
    snowMound.scale.set(1, 0.28, 1);
    snowMound.position.y = -14.35;
    group.add(snowMound);

    const warmLight = new THREE.PointLight(0xff9a48, 3.6, 8, 2);
    warmLight.position.set(0, -12.7, 2.2);
    group.add(warmLight);

    group.position.y = 0;
    group.materials = [bark, barkLight, snow];
    group.traverse((object) => {
        if (object.isMesh) object.renderOrder = 1;
    });
    return group;
}

function createTreeStructure() {
    const group = new THREE.Group();
    const materials = [];
    const height = CONFIG.particles.treeHeight;
    const baseRadius = CONFIG.particles.treeRadius;
    const levels = 9;

    for (let level = 0; level < levels; level++) {
        const t = level / (levels - 1);
        const y = -height * 0.48 + t * height * 0.93;
        const radius = Math.max(baseRadius * (1 - t) * 0.92, 0.65);
        const layerHeight = 4.2 - t * 1.2;
        const geometry = new THREE.ConeGeometry(radius, layerHeight, 32, 1, true);
        const material = new THREE.MeshStandardMaterial({
            color: new THREE.Color().setHSL(0.36, 0.48, 0.08 + t * 0.018),
            roughness: 0.96,
            metalness: 0,
            emissive: 0x021b10,
            emissiveIntensity: 0.32,
            transparent: true,
            opacity: 0.48 - t * 0.02,
            depthWrite: false,
            side: THREE.DoubleSide,
            flatShading: true,
        });
        material.userData.baseOpacity = material.opacity;
        materials.push(material);
        const tier = new THREE.Mesh(geometry, material);
        tier.position.y = y;
        tier.rotation.y = level * 0.37;
        group.add(tier);
    }

    const tuftCount = CONFIG.activeQuality === 'low' ? 150 : 260;
    const tuftGeometry = new THREE.ConeGeometry(0.13, 1.35, 5);
    const tuftMaterial = new THREE.MeshStandardMaterial({
        color: 0x0b4e32,
        roughness: 0.94,
        emissive: 0x032016,
        emissiveIntensity: 0.38,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
    });
    tuftMaterial.userData.baseOpacity = 0.72;
    materials.push(tuftMaterial);

    const tufts = new THREE.InstancedMesh(tuftGeometry, tuftMaterial, tuftCount);
    const holder = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < tuftCount; i++) {
        const t = Math.pow(Math.random(), 0.72);
        const y = (t - 0.48) * height;
        const radius = Math.max(baseRadius * (1 - t) * 0.98, 0.45);
        const angle = Math.random() * Math.PI * 2;
        const direction = new THREE.Vector3(
            Math.cos(angle),
            -0.36 - Math.random() * 0.24,
            Math.sin(angle)
        ).normalize();
        holder.position.set(
            Math.cos(angle) * radius * 0.92,
            y,
            Math.sin(angle) * radius * 0.92
        );
        holder.quaternion.setFromUnitVectors(up, direction);
        const scale = 0.68 + Math.random() * 0.55;
        holder.scale.setScalar(scale);
        holder.updateMatrix();
        tufts.setMatrixAt(i, holder.matrix);
    }
    tufts.instanceMatrix.needsUpdate = true;
    tufts.frustumCulled = false;
    group.add(tufts);

    group.materials = materials;
    return group;
}

function createFairyGarland() {
    const count = CONFIG.activeQuality === 'low' ? 130 : 260;
    const positions = new Float32Array(count * 3);
    const height = CONFIG.particles.treeHeight;

    for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const y = t * height * 0.94 - height * 0.47;
        const radius = Math.max(CONFIG.particles.treeRadius * (1 - t) * 1.01, 0.26);
        const angle = t * Math.PI * 13 + (i % 2) * 0.16;
        positions[i * 3] = Math.cos(angle) * radius;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = Math.sin(angle) * radius;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
        color: 0xffe8a5,
        size: CONFIG.activeQuality === 'low' ? 0.35 : 0.42,
        map: createSnowflakeTexture(),
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
}

/** 悬浮的金色尘埃，只在「散开」状态下可见。 */
export function createDust() {
    const count = CONFIG.particles.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.08, 0);
    const material = new THREE.MeshBasicMaterial({ color: 0xffeebb, transparent: true, opacity: 0.8 });
    const instanced = makeInstancedMesh(geometry, material, count);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.5 + Math.random());
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}
