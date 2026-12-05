/**
 * 入口：先让 3D 场景运行，再加载照片和按需启用手势。
 */
import { CONFIG, STATE, applyQuality } from './config.js';
import {
    initScene,
    composer,
    controls,
    mainGroup,
    clock,
    updatePostProcessing,
    setBloomEnergy,
} from './scene.js';
import { createTree, createDust, updateStar, updateTreeStructure } from './tree.js';
import { createSnow, updateSnow } from './snow.js';
import { initPhotos, loadInitialPhotos } from './photos.js';
import { updateParticles, particleSystem } from './particle.js';
import { initGalaxy, updateGalaxy } from './galaxy.js';
import { initDecorations, updateDecorations } from './decorations.js';
import { toggleGestures, warmUpGestures } from './gestures.js?v=gesture-warmup-20261205';
import { initUI, hideLoader, setGestureToggleHandler } from './ui.js';
import { initMusic, getAudioEnergy } from './music.js';
import { initDemo, isDemoMode, updateDemo } from './demo.js';

function boot() {
    const tier = applyQuality();
    console.info(
        `[tree] quality=${tier}, ornaments=${CONFIG.particles.count}, dust=${CONFIG.particles.dustCount}, snow=${CONFIG.particles.snowCount}`
    );

    initDemo(pickRandomPhoto);
    initScene();
    mainGroup.position.y = 2.1;
    initGalaxy();
    createTree();
    initDecorations();
    createDust();
    createSnow();
    initPhotos();
    initUI();
    initMusic();
    setGestureToggleHandler(toggleGestures);

    animate();
    hideLoader();
    loadInitialPhotos();

    if (isDemoMode()) return;

    // 等人手空闲后再预加载手势组件，避免和首屏 3D 资源争抢带宽。
    const scheduleWarmup = () => {
        warmUpGestures().catch(() => {
            // 预加载失败不打断页面；用户点击手势时仍会再次尝试。
        });
    };
    if ('requestIdleCallback' in window) {
        window.requestIdleCallback(scheduleWarmup, { timeout: 2500 });
    } else {
        setTimeout(scheduleWarmup, 1200);
    }
}

function pickRandomPhoto() {
    const photos = particleSystem.filter((particle) => particle.type === 'PHOTO');
    return photos.length
        ? photos[Math.floor(Math.random() * photos.length)].mesh
        : null;
}

function animate() {
    requestAnimationFrame(animate);

    const delta = Math.min(clock.getDelta(), 0.1);
    const audioEnergy = getAudioEnergy();
    updateDemo(delta, pickRandomPhoto);
    updateRotation(delta);
    updateGalaxy(delta, clock.elapsedTime, audioEnergy);
    updateTreeStructure(delta, STATE.mode);
    updateDecorations(delta, STATE.mode, audioEnergy);
    mainGroup.updateMatrixWorld(true);
    updateParticles(delta, STATE.mode, STATE.focusTarget);
    updateSnow(delta);
    updateStar(audioEnergy);
    updatePostProcessing(clock.elapsedTime);
    setBloomEnergy(audioEnergy);
    controls.update();
    composer.render();
}

function updateRotation(delta) {
    if (STATE.mode === 'SCATTER' && STATE.hand.detected) {
        const targetY = STATE.hand.x * Math.PI * 0.82;
        const targetX = STATE.hand.y * Math.PI * 0.22;
        STATE.rotation.y += (targetY - STATE.rotation.y) * 3.0 * delta;
        STATE.rotation.x += (targetX - STATE.rotation.x) * 3.0 * delta;
    } else if (!STATE.userControllingCamera) {
        const spin = STATE.mode === 'TREE' ? 0.24 : 0.08;
        STATE.rotation.y += spin * delta;
        if (STATE.mode === 'TREE') {
            STATE.rotation.x += (0 - STATE.rotation.x) * 2.0 * delta;
        }
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

boot();
