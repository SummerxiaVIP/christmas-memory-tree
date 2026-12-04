/**
 * 照片系统：本地导入、降采样、拍立得相框、沿树螺旋排布。
 * 用户照片不会离开浏览器，也不会上传到任何服务器。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup } from './scene.js';
import { Particle, particleSystem } from './particle.js';
import { createPlaceholderTexture } from './utils.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const MAX_TEXTURE_EDGE = 1280;
const photoMeshGroup = new THREE.Group();
const textureLoader = new THREE.TextureLoader();

const FRAME_OUTER_MAT = new THREE.MeshStandardMaterial({
    color: 0x8b6a2d,
    metalness: 0.85,
    roughness: 0.25,
});
const FRAME_INNER_MAT = new THREE.MeshStandardMaterial({
    color: 0xfff6dd,
    metalness: 0,
    roughness: 0.9,
});
const FRAME_UNIT_GEO = new THREE.BoxGeometry(1, 1, 0.04);

let layoutQueued = false;
let userPhotoCount = 0;
let photoGlowTexture = null;

export function initPhotos() {
    mainGroup.add(photoMeshGroup);
}

export function photoCount() {
    return photoMeshGroup.children.length;
}

export function getUserPhotoCount() {
    return userPhotoCount;
}

export async function loadInitialPhotos() {
    const local = await readManifest();

    if (local.length) {
        for (const name of local) {
            await loadPhotoUrl(`./images/${name}`);
        }
    }

    if (photoCount() === 0) {
        for (let i = 0; i < CONFIG.photos.placeholderCount; i++) {
            addPhotoToScene(createPlaceholderTexture(i), { placeholder: true });
        }
    }

    dispatchPhotoCount();
}

async function readManifest() {
    try {
        const response = await fetch(CONFIG.preload.manifest, { cache: 'no-cache' });
        if (!response.ok) return [];
        const list = await response.json();
        return Array.isArray(list)
            ? list.filter((name) => typeof name === 'string').slice(0, CONFIG.photos.maxCount)
            : [];
    } catch {
        return [];
    }
}

function loadPhotoUrl(url) {
    return new Promise((resolve) => {
        textureLoader.load(
            url,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                if (addPhotoToScene(texture)) userPhotoCount += 1;
                resolve(true);
            },
            undefined,
            () => {
                console.warn(`[tree] 照片加载失败：${url}`);
                resolve(false);
            }
        );
    });
}

export function addPhotoToScene(texture, { placeholder = false } = {}) {
    if (photoCount() >= CONFIG.photos.maxCount) {
        texture.dispose();
        return false;
    }

    let imageAspect = 1;
    if (texture.image?.width && texture.image?.height) {
        imageAspect = texture.image.width / texture.image.height;
    }

    const longestSide = 1.16;
    const photoWidth = imageAspect >= 1 ? longestSide : longestSide * imageAspect;
    const photoHeight = imageAspect >= 1 ? longestSide / imageAspect : longestSide;
    const frameWidth = photoWidth + 0.17;
    const frameHeight = photoHeight + 0.25;

    const group = new THREE.Group();
    group.userData.placeholder = placeholder;

    const goldRim = new THREE.Mesh(FRAME_UNIT_GEO, FRAME_OUTER_MAT);
    goldRim.scale.set(frameWidth, frameHeight, 1);
    goldRim.position.z = -0.025;

    const paperFrame = new THREE.Mesh(FRAME_UNIT_GEO, FRAME_INNER_MAT);
    paperFrame.scale.set(frameWidth - 0.055, frameHeight - 0.055, 1);
    paperFrame.position.set(0, 0.025, 0.005);

    const photoMaterial = new THREE.MeshBasicMaterial({
        map: texture,
        side: THREE.DoubleSide,
        toneMapped: false,
    });
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(photoWidth, photoHeight), photoMaterial);
    photo.position.set(0, 0.075, 0.035);

    const caption = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.max(0.25, photoWidth * 0.42), 0.025),
        new THREE.MeshBasicMaterial({
            color: 0xcba85c,
            transparent: true,
            opacity: placeholder ? 0.32 : 0.62,
            side: THREE.DoubleSide,
        })
    );
    caption.position.set(0, -frameHeight / 2 + 0.09, 0.035);

    const hanger = new THREE.Mesh(
        new THREE.TorusGeometry(0.075, 0.014, 6, 16),
        FRAME_OUTER_MAT
    );
    hanger.position.set(0, frameHeight / 2 + 0.08, 0.01);

    const clip = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(0.3, photoWidth * 0.35), 0.035, 0.045),
        FRAME_OUTER_MAT
    );
    clip.position.set(0, frameHeight / 2 - 0.015, 0.045);

    if (!photoGlowTexture) photoGlowTexture = createPhotoGlowTexture();
    const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
            map: photoGlowTexture,
            color: 0xffe2a2,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
        })
    );
    const glowWidth = frameWidth * 1.8;
    const glowHeight = frameHeight * 1.75;
    glow.scale.set(glowWidth, glowHeight, 1);
    glow.position.z = -0.09;
    group.userData.focusGlow = glow;
    group.userData.glowBase = new THREE.Vector2(glowWidth, glowHeight);

    group.add(glow, goldRim, paperFrame, photo, caption, hanger, clip);
    group.scale.setScalar(0.82);

    photoMeshGroup.add(group);
    particleSystem.push(new Particle(group, 'PHOTO'));

    queueLayout();
    return true;
}

function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    queueMicrotask(() => {
        layoutQueued = false;
        updatePhotoLayout();
        dispatchPhotoCount();
    });
}

export function updatePhotoLayout() {
    const photos = particleSystem.filter((particle) => particle.type === 'PHOTO');
    if (!photos.length) return;

    const fullHeight = CONFIG.particles.treeHeight;
    const height = fullHeight * 0.9;
    const stepY = height / photos.length;

    photos.forEach((particle, index) => {
        const y = -height / 2 + stepY * index + stepY / 2;
        const normalizedHeight = (y + fullHeight / 2) / fullHeight;
        const radius =
            Math.max(CONFIG.particles.treeRadius * (1 - normalizedHeight), 0.9) + 2.45;
        const angle =
            normalizedHeight * Math.PI * 2 * CONFIG.photos.loops + index * GOLDEN_ANGLE;

        particle.posTree.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    });
}

export function handleImageFiles(fileList) {
    const files = Array.from(fileList || []).filter(isImageFile);
    if (!files.length) {
        window.dispatchEvent(
            new CustomEvent('tree:toast', { detail: { message: '没有找到可读取的图片文件' } })
        );
        return;
    }

    const room = CONFIG.photos.maxCount - userPhotoCount;
    if (room <= 0) {
        window.dispatchEvent(
            new CustomEvent('tree:toast', {
                detail: { message: `最多可以放入 ${CONFIG.photos.maxCount} 张照片` },
            })
        );
        return;
    }

    const selected = files.slice(0, room);
    removePlaceholders();
    loadUserFiles(selected);
}

async function loadUserFiles(files) {
    let added = 0;
    let failed = 0;

    for (const file of files) {
        try {
            const texture = await createDownscaledTexture(file);
            texture.colorSpace = THREE.SRGBColorSpace;
            if (addPhotoToScene(texture)) {
                userPhotoCount += 1;
                added += 1;
            }
        } catch (error) {
            failed += 1;
            console.warn(`[tree] 无法读取 ${file.name}`, error);
        }
    }

    dispatchPhotoCount();

    if (added > 0) {
        const suffix = failed ? `，${failed} 张读取失败` : '';
        window.dispatchEvent(
            new CustomEvent('tree:toast', {
                detail: { message: `${added} 张照片已挂上圣诞树${suffix}` },
            })
        );
    } else {
        window.dispatchEvent(
            new CustomEvent('tree:toast', { detail: { message: '照片读取失败，请换一张试试' } })
        );
    }
}

async function createDownscaledTexture(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_TEXTURE_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#0a1b15';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
}

function removePlaceholders() {
    const placeholders = photoMeshGroup.children.filter((child) => child.userData.placeholder);
    if (!placeholders.length) return;

    placeholders.forEach((group) => {
        photoMeshGroup.remove(group);
        const index = particleSystem.findIndex((particle) => particle.mesh === group);
        if (index >= 0) particleSystem.splice(index, 1);
        group.traverse((object) => {
            if (object.isMesh && object.material?.map) {
                object.material.map.dispose();
                object.material.dispose();
            }
        });
    });
    updatePhotoLayout();
}

function isImageFile(file) {
    return (
        file &&
        (file.type.startsWith('image/') ||
            /\.(avif|bmp|gif|jpe?g|png|webp)$/i.test(file.name || ''))
    );
}

function dispatchPhotoCount() {
    window.dispatchEvent(
        new CustomEvent('tree:photo-count', { detail: { count: userPhotoCount } })
    );
}

function createPhotoGlowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(64, 64, 8, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,242,196,0.9)');
    gradient.addColorStop(0.38, 'rgba(255,214,125,0.34)');
    gradient.addColorStop(1, 'rgba(255,214,125,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}
