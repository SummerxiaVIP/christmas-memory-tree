/**
 * 圣诞老人、驯鹿和树下礼物。全部用 Three.js 基础几何体组合，
 * 不额外下载模型或贴图，移动端也能保持较低开销。
 */
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { mainGroup, clock } from './scene.js';
import { damp } from './utils.js';

let decorationGroup = null;
let actors = [];
let gifts = [];
let sleighTeam = null;

export function initDecorations() {
    decorationGroup = new THREE.Group();
    mainGroup.add(decorationGroup);

    const reindeerSpecs = [
        { position: [-10.8, -8.2, 4.5], scale: 0.92, phase: 1.1 },
        { position: [8.2, -9.4, 5.6], scale: 0.74, phase: 2.7 },
    ];

    reindeerSpecs.forEach((spec, index) => {
        const reindeer = createReindeer(index);
        reindeer.position.set(...spec.position);
        reindeer.scale.setScalar(spec.scale);
        decorationGroup.add(reindeer);
        actors.push(makeActor(reindeer, new THREE.Vector3(...spec.position), spec.phase));
    });

    gifts = createGiftCluster();
    gifts.forEach((gift) => decorationGroup.add(gift));

    sleighTeam = createSleighTeam();
    decorationGroup.add(sleighTeam.group);
}

export function updateDecorations(delta, mode, audioEnergy = 0) {
    if (!decorationGroup) return;
    const elapsed = clock.elapsedTime;

    actors.forEach((actor, index) => {
        const scatter = mode === 'SCATTER' ? 1.6 : 0;
        const outward = actor.basePosition.clone().setY(0).normalize().multiplyScalar(scatter);
        const targetX = actor.basePosition.x + outward.x;
        const targetY =
            actor.basePosition.y +
            outward.y +
            Math.sin(elapsed * 0.7 + actor.phase) * 0.18;
        const targetZ = actor.basePosition.z + outward.z;
        const amount = damp(1.7, delta);

        actor.root.position.x += (targetX - actor.root.position.x) * amount;
        actor.root.position.y += (targetY - actor.root.position.y) * amount;
        actor.root.position.z += (targetZ - actor.root.position.z) * amount;
        actor.root.rotation.z = Math.sin(elapsed * 0.5 + actor.phase) * 0.035;
        actor.root.rotation.y += delta * (index === 0 ? 0.09 : 0.035);
    });

    gifts.forEach((gift, index) => {
        gift.rotation.y += delta * (0.08 + index * 0.012);
        gift.position.y =
            gift.userData.baseY + Math.sin(elapsed * 0.48 + index * 1.4) * 0.06;
    });

    if (sleighTeam) {
        const speed = mode === 'SCATTER' ? 0.014 : 0.009;
        const t = (elapsed * speed) % 1;
        const position = sleighTeam.curve.getPointAt(t);
        const tangent = sleighTeam.curve.getTangentAt(t);
        sleighTeam.group.position.copy(position);
        sleighTeam.group.position.y += Math.sin(elapsed * 1.15) * 0.22;
        sleighTeam.group.rotation.y = Math.atan2(tangent.x, tangent.z);
        sleighTeam.group.rotation.z += Math.sin(elapsed * 0.7) * 0.025;
        sleighTeam.light.intensity = 4.5 + audioEnergy * 7;
        sleighTeam.reindeer.forEach((reindeer, index) => {
            reindeer.userData.legs.forEach((leg, legIndex) => {
                leg.rotation.z =
                    Math.sin(elapsed * 5.8 + index * 1.4 + legIndex * Math.PI) * 0.44;
            });
        });
    }
}

function makeActor(root, basePosition, phase) {
    return { root, basePosition, phase };
}

function createSanta() {
    const group = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({
        color: 0xd5262c,
        roughness: 0.5,
        emissive: 0x3a0505,
        emissiveIntensity: 0.24,
    });
    const redBright = new THREE.MeshStandardMaterial({
        color: 0xf13a3e,
        roughness: 0.4,
        emissive: 0x4a0808,
        emissiveIntensity: 0.28,
    });
    const white = new THREE.MeshStandardMaterial({
        color: 0xfff8e8,
        roughness: 0.75,
        emissive: 0x3b3325,
        emissiveIntensity: 0.15,
    });
    const skin = new THREE.MeshStandardMaterial({ color: 0xf2b58e, roughness: 0.72 });
    const black = new THREE.MeshStandardMaterial({ color: 0x16120e, roughness: 0.55 });
    const gold = new THREE.MeshStandardMaterial({
        color: 0xe6bd61,
        metalness: 0.85,
        roughness: 0.18,
        emissive: 0x3b2806,
        emissiveIntensity: 0.3,
    });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.48, 0.85, 8, 16), red);
    body.position.y = -0.42;
    group.add(body);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 16), black);
    belt.position.y = -0.4;
    group.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.035), gold);
    buckle.position.set(0, -0.4, 0.48);
    group.add(buckle);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 20, 16), skin);
    head.position.set(0, 0.26, 0.02);
    group.add(head);

    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.62, 12), white);
    beard.position.set(0, -0.02, 0.2);
    beard.rotation.x = Math.PI;
    group.add(beard);

    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.75, 16), redBright);
    hat.position.set(0, 0.82, 0);
    hat.rotation.z = -0.16;
    group.add(hat);

    const hatTrim = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.07, 8, 20), white);
    hatTrim.position.set(0, 0.52, 0);
    hatTrim.rotation.x = Math.PI / 2;
    group.add(hatTrim);

    const pompom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), white);
    pompom.position.set(-0.12, 1.15, 0);
    group.add(pompom);

    addSphere(group, 0.035, black, -0.11, 0.31, 0.31);
    addSphere(group, 0.035, black, 0.11, 0.31, 0.31);
    addSphere(group, 0.09, skin, 0, 0.2, 0.34);

    const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.55, 6, 10), red);
    leftArm.position.set(-0.48, -0.32, 0.12);
    leftArm.rotation.z = -0.72;
    group.add(leftArm);

    const rightArm = leftArm.clone();
    rightArm.position.x = 0.48;
    rightArm.rotation.z = 0.58;
    group.add(rightArm);

    addSphere(group, 0.13, skin, -0.67, 0.02, 0.16);
    addSphere(group, 0.13, skin, 0.67, 0.08, 0.16);

    return group;
}

function createReindeer(index) {
    const group = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({
        color: index === 0 ? 0x9a5b30 : 0x744326,
        roughness: 0.92,
    });
    const furLight = new THREE.MeshStandardMaterial({ color: 0xc5905e, roughness: 0.88 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2c1c12, roughness: 0.92 });
    const antler = new THREE.MeshStandardMaterial({ color: 0xd5b77d, roughness: 0.68 });
    const nose = new THREE.MeshStandardMaterial({
        color: 0xff3d38,
        emissive: 0xff1810,
        emissiveIntensity: 1.8,
        roughness: 0.4,
    });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 14), fur);
    body.scale.set(1.45, 0.75, 0.72);
    group.add(body);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), furLight);
    chest.position.set(0.6, 0.02, 0.02);
    chest.scale.set(0.8, 0.9, 0.72);
    group.add(chest);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.27, 0.65, 12), fur);
    neck.position.set(0.75, 0.42, 0);
    neck.rotation.z = -0.28;
    group.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), fur);
    head.position.set(0.93, 0.72, 0);
    head.scale.set(1.05, 0.9, 0.85);
    group.add(head);

    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), furLight);
    muzzle.position.set(1.16, 0.62, 0);
    muzzle.scale.set(1.25, 0.7, 0.8);
    group.add(muzzle);

    const noseMesh = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), nose);
    noseMesh.position.set(1.37, 0.61, 0);
    group.add(noseMesh);

    addSphere(group, 0.035, dark, 1.02, 0.81, 0.2);
    addSphere(group, 0.035, dark, 1.02, 0.81, -0.2);

    [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.32, 8), fur);
        ear.position.set(0.88, 0.96, side * 0.24);
        ear.rotation.z = side * 0.42;
        group.add(ear);

        const hornStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.62, 6), antler);
        hornStem.position.set(0.88, 1.22, side * 0.16);
        hornStem.rotation.z = side * 0.34;
        group.add(hornStem);

        for (let branch = 0; branch < 2; branch++) {
            const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.34, 6), antler);
            twig.position.set(0.78 + branch * 0.16, 1.37 + branch * 0.11, side * 0.16);
            twig.rotation.z = side * (0.8 + branch * 0.18);
            group.add(twig);
        }
    });

    const legPositions = [
        [-0.42, -0.58, 0.24],
        [-0.42, -0.58, -0.24],
        [0.45, -0.58, 0.24],
        [0.45, -0.58, -0.24],
    ];
    const legs = [];
    legPositions.forEach(([x, y, z]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.7, 7), dark);
        leg.position.set(x, y, z);
        leg.rotation.z = (x - 0.02) * 0.08;
        group.add(leg);
        legs.push(leg);
    });
    group.userData.legs = legs;

    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), furLight);
    tail.position.set(-0.75, 0.1, 0);
    group.add(tail);

    return group;
}

function createSleighTeam() {
    const group = new THREE.Group();
    const sleigh = createSleigh();
    group.add(sleigh);

    const santa = createSanta();
    santa.scale.setScalar(0.46);
    santa.position.set(0, 1.05, -1.3);
    sleigh.add(santa);

    const reindeer = [];
    const placements = [
        [-0.95, 0.1, 2.5],
        [0.95, 0.1, 2.5],
        [0, 0.08, 3.65],
    ];
    placements.forEach(([x, y, z], index) => {
        const model = createReindeer(index);
        model.scale.setScalar(0.4);
        model.position.set(x, y, z);
        model.rotation.y = -Math.PI / 2;
        group.add(model);
        reindeer.push(model);
    });

    const harnessMaterial = new THREE.LineBasicMaterial({
        color: 0xe8c979,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
    });
    placements.forEach(([x, y, z]) => {
        const geometry = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 0.28, 0.7),
            new THREE.Vector3(x * 0.5, 0.2, 1.7),
            new THREE.Vector3(x, y + 0.12, z - 0.5),
        ]);
        group.add(new THREE.Line(geometry, harnessMaterial));
    });

    const curve = new THREE.CatmullRomCurve3(
        [
            new THREE.Vector3(-17, 6, -7),
            new THREE.Vector3(-7, 10.5, -13),
            new THREE.Vector3(8, 11.5, -11),
            new THREE.Vector3(18, 7, -3),
            new THREE.Vector3(13, 3.8, 10),
            new THREE.Vector3(1, 6, 15),
            new THREE.Vector3(-13, 4.2, 11),
            new THREE.Vector3(-19, 3.2, 1),
        ],
        true,
        'catmullrom',
        0.18
    );

    const light = new THREE.PointLight(0xffd28a, 5, 18, 2);
    light.position.set(0, 1.4, 0.2);
    group.add(light);
    group.scale.setScalar(0.82);

    return { group, curve, reindeer, light };
}

function createSleigh() {
    const group = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({
        color: 0x9d1720,
        roughness: 0.42,
        metalness: 0.15,
        emissive: 0x290307,
        emissiveIntensity: 0.35,
    });
    const gold = new THREE.MeshStandardMaterial({
        color: 0xe8c36a,
        metalness: 1,
        roughness: 0.16,
        emissive: 0x3f2b08,
        emissiveIntensity: 0.4,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1712, roughness: 0.68 });

    const body = new THREE.Mesh(
        new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
        red
    );
    body.scale.set(0.92, 1.2, 1.75);
    body.position.y = 0.18;
    group.add(body);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.22, 1.3), gold);
    seat.position.set(0, 0.72, -0.2);
    group.add(seat);

    const frontRail = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.055, 8, 20, Math.PI),
        gold
    );
    frontRail.position.set(0, 1.0, 0.8);
    frontRail.rotation.x = Math.PI / 2;
    group.add(frontRail);

    [-1, 1].forEach((side) => {
        const runner = new THREE.Mesh(
            new THREE.CylinderGeometry(0.045, 0.045, 3.2, 8),
            dark
        );
        runner.position.set(side * 0.86, -0.55, 0.2);
        runner.rotation.x = Math.PI / 2;
        group.add(runner);

        const support = new THREE.Mesh(
            new THREE.CylinderGeometry(0.035, 0.035, 0.7, 6),
            gold
        );
        support.position.set(side * 0.82, -0.25, -0.45);
        group.add(support);
    });

    const gift = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.45, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x1f5f46, roughness: 0.58 })
    );
    gift.position.set(-0.48, 0.16, -1.05);
    gift.rotation.y = 0.35;
    group.add(gift);

    return group;
}

function createGiftCluster() {
    const colors = [0xb71f2d, 0x1b6b4a, 0x234a91, 0xc49a42];
    const ribbon = new THREE.MeshStandardMaterial({
        color: 0xf3d590,
        metalness: 0.5,
        roughness: 0.34,
        emissive: 0x2f2208,
        emissiveIntensity: 0.25,
    });
    const positions = [
        [-4.2, -11.55, 2.6, 1.25],
        [4.5, -11.65, 1.4, 1.05],
        [-2.2, -11.7, 4.5, 0.82],
        [5.9, -11.8, 3.3, 0.72],
    ];

    return positions.map(([x, y, z, size], index) => {
        const group = new THREE.Group();
        const box = new THREE.Mesh(
            new THREE.BoxGeometry(size, size * 0.72, size * 0.85),
            new THREE.MeshStandardMaterial({
                color: colors[index % colors.length],
                roughness: 0.6,
                metalness: 0.08,
            })
        );
        group.add(box);

        const ribbonA = new THREE.Mesh(
            new THREE.BoxGeometry(size * 0.1, size * 0.75, size * 0.9),
            ribbon
        );
        const ribbonB = new THREE.Mesh(
            new THREE.BoxGeometry(size * 1.02, size * 0.75, size * 0.1),
            ribbon
        );
        group.add(ribbonA, ribbonB);
        group.position.set(x, y, z);
        group.rotation.y = index * 0.63;
        group.userData.baseY = y;
        return group;
    });
}

function addSphere(group, radius, material, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
}
