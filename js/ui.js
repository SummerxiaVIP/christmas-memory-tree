/**
 * 页面交互层：上传、模式切换、摄像头入口、说明弹层、状态提示与导出。
 * 修改版保留 MIT 原项目的交互骨架，并针对中文使用场景重做了视觉层级。
 */
import { STATE } from './config.js';
import { handleImageFiles } from './photos.js';
import { saveImage } from './capture.js';
import { isDemoMode } from './demo.js';

const ONBOARD_KEY = 'christmas-photo-tree:onboarded-v2';

let statusPill = null;
let statusText = null;
let debugInfo = null;
let onboarding = null;
let cameraDot = null;
let gestureButton = null;
let gestureButtonLabel = null;
let gestureToggleHandler = null;

const MODE_COPY = {
    TREE: '聚合圣诞树',
    SCATTER: '记忆星云',
    FOCUS: '照片特写',
};

/** 主入口在完成场景初始化和手势绑定后调用。 */
export function initUI() {
    statusPill = document.getElementById('status-pill');
    statusText = document.getElementById('status-info');
    debugInfo = document.getElementById('debug-info');
    onboarding = document.getElementById('onboarding');
    cameraDot = document.getElementById('camera-dot');
    gestureButton = document.getElementById('gesture-toggle');
    gestureButtonLabel = document.getElementById('gesture-button-label');

    document.getElementById('upload-trigger').addEventListener('click', () => {
        document.getElementById('file-input').click();
    });
    document.getElementById('file-input').addEventListener('change', onFileInput);
    document.getElementById('save-btn').addEventListener('click', onSave);
    document.getElementById('help-btn').addEventListener('click', () => showOnboarding(true));
    document.getElementById('onboarding-close').addEventListener('click', () => showOnboarding(false));
    document.getElementById('onboarding-start').addEventListener('click', () => showOnboarding(false));

    document.querySelectorAll('.mode-button[data-mode]').forEach((button) => {
        button.addEventListener('click', () => {
            if (isDemoMode()) return;
            setMode(button.dataset.mode);
        });
    });

    gestureButton.addEventListener('click', () => {
        gestureToggleHandler?.();
    });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('tree:photo-count', (event) => {
        updatePhotoCount(event.detail?.count ?? 0);
    });
    window.addEventListener('tree:toast', (event) => {
        showToast(event.detail?.message ?? '');
    });
    setupDropZone();
    setMode(STATE.mode);

    let hasSeen = false;
    try {
        hasSeen = localStorage.getItem(ONBOARD_KEY) === '1';
    } catch {
        hasSeen = false;
    }
    const skipOnboarding = new URLSearchParams(location.search).get('guide') === '0';
    if (!isDemoMode() && !hasSeen && !skipOnboarding) showOnboarding(true);
}

/** 由 main.js 注入摄像头的开启 / 关闭动作，避免 UI 与识别模块互相循环依赖。 */
export function setGestureToggleHandler(handler) {
    gestureToggleHandler = handler;
}

function onFileInput(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    handleImageFiles(files);
}

async function onSave(event) {
    const button = event.currentTarget;
    const label = button.querySelector('span:last-child');
    if (!label) return;

    const original = label.textContent;
    button.disabled = true;
    label.textContent = '正在保存';

    try {
        const ok = await saveImage();
        label.textContent = ok ? '已保存' : '请重试';
        showToast(ok ? '画面已保存为 PNG' : '浏览器阻止了下载，请重试');
    } catch (error) {
        console.error('[tree] 保存画面失败', error);
        label.textContent = '保存失败';
        showToast('保存失败，请稍后重试');
    }

    setTimeout(() => {
        label.textContent = original;
        button.disabled = false;
    }, 1600);
}

function onKeyDown(event) {
    if (event.target instanceof HTMLInputElement) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isDemoMode()) return;

    if (event.key === 'Escape') {
        showOnboarding(false);
        return;
    }

    switch (event.key.toLowerCase()) {
        case 'h':
            document.body.classList.toggle('ui-hidden-all');
            break;
        case 'd':
            document.body.classList.toggle('debug-visible');
            break;
        case 't':
            setMode('TREE');
            break;
        case 's':
            setMode('SCATTER');
            break;
    }
}

function setupDropZone() {
    const zone = document.getElementById('drop-zone');
    let dragDepth = 0;

    window.addEventListener('dragenter', (event) => {
        if (!hasImageFiles(event.dataTransfer)) return;
        event.preventDefault();
        dragDepth += 1;
        zone.classList.add('is-visible');
    });

    window.addEventListener('dragover', (event) => {
        if (!hasImageFiles(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
    });

    window.addEventListener('dragleave', (event) => {
        if (!hasImageFiles(event.dataTransfer)) return;
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) zone.classList.remove('is-visible');
    });

    window.addEventListener('drop', (event) => {
        event.preventDefault();
        dragDepth = 0;
        zone.classList.remove('is-visible');

        const files = Array.from(event.dataTransfer?.files || []);
        if (files.length) handleImageFiles(files);
    });
}

function hasImageFiles(dataTransfer) {
    return Array.from(dataTransfer?.types || []).includes('Files');
}

export function setMode(mode) {
    if (!MODE_COPY[mode]) return;
    STATE.mode = mode;
    if (mode !== 'FOCUS') STATE.focusTarget = null;

    document.querySelectorAll('.mode-button[data-mode]').forEach((button) => {
        button.classList.toggle('is-active', button.dataset.mode === mode);
    });
    const label = document.getElementById('mode-label');
    if (label) label.textContent = MODE_COPY[mode];
}

export function setGestureUI({ active, pill, message }) {
    if (pill && statusPill) statusPill.textContent = pill;
    if (message && statusText) statusText.textContent = message;

    if (cameraDot) cameraDot.classList.toggle('is-live', Boolean(active));
    if (gestureButton) gestureButton.classList.toggle('is-active', Boolean(active));
    if (gestureButtonLabel) {
        gestureButtonLabel.textContent = active ? '关闭摄像头' : '开启手势识别';
    }
}

export function setHandPosition(x, y, visible) {
    const cursor = document.getElementById('hand-cursor');
    if (!cursor) return;
    cursor.classList.toggle('is-visible', Boolean(visible));
    if (!visible) return;
    cursor.style.left = `${(1 - x) * 100}%`;
    cursor.style.top = `${y * 100}%`;
}

export function updatePhotoCount(count) {
    const el = document.getElementById('photo-count');
    if (!el) return;
    el.textContent = String(count);
    el.animate(
        [
            { opacity: 0.2, transform: 'translateY(3px)' },
            { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 260, easing: 'ease-out' }
    );
}

export function showToast(message, duration = 2400) {
    const region = document.getElementById('toast-region');
    if (!region || !message) return;

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    region.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('is-leaving');
        setTimeout(() => toast.remove(), 240);
    }, duration);
}

export function showOnboarding(show) {
    if (!onboarding) return;
    onboarding.hidden = !show;
    if (show) return;
    try {
        localStorage.setItem(ONBOARD_KEY, '1');
    } catch {
        // 隐私模式下 localStorage 可能不可用，不影响功能。
    }
}

export function setStatus({ pill, message }) {
    if (pill && statusPill) statusPill.textContent = pill;
    if (message && statusText) statusText.textContent = message;
}

export function setDebug(text) {
    if (debugInfo) debugInfo.textContent = text;
}

export function hideLoader() {
    const loader = document.getElementById('loader');
    if (!loader) return;
    requestAnimationFrame(() => {
        loader.style.opacity = '0';
        loader.style.visibility = 'hidden';
        setTimeout(() => loader.remove(), 760);
    });
}
