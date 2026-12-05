/**
 * MediaPipe 手势控制。
 * 手势阈值以「手腕 → 中指指根」为基准，避免手离摄像头远近导致误判。
 * 摄像头按需开启；模型或权限失败时，页面其余交互继续正常工作。
 */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { particleSystem } from './particle.js';
import { camera } from './scene.js';
import { setGestureUI, setStatus, setDebug, setHandPosition, setMode } from './ui.js';

const IS_LOCAL_RUNTIME = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
const LOCAL_WASM_PATH = './vendor/mediapipe/wasm';
const GCORE_WASM_PATH =
    'https://gcore.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm';
const FASTLY_WASM_PATH =
    'https://fastly.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm';
const CDN_WASM_PATH =
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm';
const LOCAL_MODEL_PATH = './models/hand_landmarker.task';
const GCORE_MODEL_PATH =
    'https://gcore.jsdelivr.net/gh/SummerxiaVIP/christmas-memory-tree@gh-pages/models/hand_landmarker.task';
const FASTLY_MODEL_PATH =
    'https://fastly.jsdelivr.net/gh/SummerxiaVIP/christmas-memory-tree@gh-pages/models/hand_landmarker.task';
const CDN_MODEL_PATH =
    'https://cdn.jsdelivr.net/gh/SummerxiaVIP/christmas-memory-tree@gh-pages/models/hand_landmarker.task';

// 线上入口优先使用实测更快的 Gcore 节点。Fastly 节点偶尔会保持连接但
// 下载极慢，此时 MediaPipe 不会报错，也就无法自动进入备用源。
const WASM_PATHS = IS_LOCAL_RUNTIME
    ? [LOCAL_WASM_PATH, GCORE_WASM_PATH, CDN_WASM_PATH, FASTLY_WASM_PATH]
    : [GCORE_WASM_PATH, CDN_WASM_PATH, FASTLY_WASM_PATH, LOCAL_WASM_PATH];
const MODEL_PATHS = IS_LOCAL_RUNTIME
    ? [LOCAL_MODEL_PATH, GCORE_MODEL_PATH, CDN_MODEL_PATH, FASTLY_MODEL_PATH]
    : [GCORE_MODEL_PATH, CDN_MODEL_PATH, FASTLY_MODEL_PATH, LOCAL_MODEL_PATH];
const STABLE_FRAMES = 5;
const MAX_ERRORS = 24;
const MODEL_FETCH_TIMEOUT_MS = 15000;

const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [0, 9], [9, 10], [10, 11], [11, 12],
    [0, 13], [13, 14], [14, 15], [15, 16],
    [0, 17], [17, 18], [18, 19], [19, 20],
    [5, 9], [9, 13], [13, 17],
];

let handLandmarker = null;
let landmarkerPromise = null;
let video = null;
let canvas = null;
let context = null;
let stream = null;
let animationFrame = 0;
let lastVideoTime = -1;
let active = false;
let loading = false;
let consecutiveErrors = 0;
let stableGesture = null;
let stableFrames = 0;
let appliedGesture = null;
let smoothX = 0.5;
let smoothY = 0.5;
let startRunId = 0;
let modeBeforePinch = null;

export function isGestureActive() {
    return active;
}

/**
 * 页面空闲时提前加载 WASM 和模型，避免用户点击后才开始下载约 16 MB 资源。
 * 返回同一个 Promise，开始手势时可以直接复用，不会重复下载。
 */
export function warmUpGestures() {
    if (handLandmarker) return Promise.resolve(handLandmarker);
    if (!landmarkerPromise) {
        landmarkerPromise = createLandmarker().catch((error) => {
            landmarkerPromise = null;
            console.warn('[tree] 手势组件预加载失败，点击时重试', error);
            throw error;
        });
    }
    return landmarkerPromise;
}

export async function toggleGestures() {
    if (active) {
        stopGestures();
        return;
    }
    await startGestures();
}

export async function startGestures() {
    if (active || loading) return;
    loading = true;
    const runId = ++startRunId;
    video = document.getElementById('webcam');
    canvas = document.getElementById('hand-canvas');
    context = canvas?.getContext('2d') ?? null;
    let cameraOpened = false;

    setGestureUI({ active: false, pill: '请求权限', message: '请在浏览器提示中允许摄像头' });

    try {
        // 必须把摄像头请求放在点击后的第一个 await，移动端 Safari 才会保留用户手势授权。
        await openCamera();
        cameraOpened = true;
        active = true;
        document.getElementById('camera-placeholder')?.classList.add('is-hidden');
        video.classList.add('is-visible');
        setGestureUI({
            active: true,
            pill: '加载识别',
            message: '摄像头已开启，正在加载手势模型…',
        });

        await ensureLandmarker();
        if (runId !== startRunId || !active) return;

        appliedGesture = null;
        stableGesture = null;
        stableFrames = 0;
        lastVideoTime = -1;
        consecutiveErrors = 0;

        canvas.classList.add('is-visible');
        setGestureUI({
            active: true,
            pill: '寻找手掌',
            message: '手放入画面，握拳聚合，张手分开',
        });
        predictWebcam();
    } catch (error) {
        console.warn('[tree] 手势功能不可用', error);
        active = false;
        closeCamera();
        const message = cameraOpened
            ? '摄像头已开启，但手势模型加载失败，请刷新后重试'
            : describeCameraError(error);
        resetCameraUI('无法开启', message);
        setStatus({ pill: '无法开启', message });
        window.dispatchEvent(
            new CustomEvent('tree:toast', {
                detail: { message },
            })
        );
    } finally {
        loading = false;
    }
}

export function stopGestures() {
    startRunId += 1;
    active = false;
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    lastVideoTime = -1;
    closeCamera();
    resetCameraUI('已关闭', '重新开启后，握拳聚合、张手散开');
    STATE.hand.detected = false;
    setHandPosition(0.5, 0.5, false);
    setDebug('摄像头已关闭');
}

async function ensureLandmarker() {
    if (handLandmarker) return handLandmarker;
    return warmUpGestures();
}

async function createLandmarker() {
    // WASM 初始化与模型下载彼此独立，并行启动可显著缩短首次等待。
    const [vision, modelBuffer] = await Promise.all([
        loadVisionFileset(),
        loadModelBuffer(),
    ]);

    const options = {
        baseOptions: {
            modelAssetBuffer: modelBuffer.slice(),
            delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
    };

    try {
        handLandmarker = await HandLandmarker.createFromOptions(vision, options);
    } catch (gpuError) {
        console.warn('[tree] GPU 手势模型初始化失败，尝试 CPU', gpuError);
        options.baseOptions.delegate = 'CPU';
        options.baseOptions.modelAssetBuffer = modelBuffer.slice();
        handLandmarker = await HandLandmarker.createFromOptions(vision, options);
    }
    return handLandmarker;
}

async function loadVisionFileset() {
    let visionError = null;
    for (const wasmPath of WASM_PATHS) {
        try {
            return await FilesetResolver.forVisionTasks(wasmPath);
        } catch (error) {
            visionError = error;
            console.warn('[tree] 手势 WASM 加载失败，尝试备用源', wasmPath, error);
        }
    }
    throw visionError || new Error('手势 WASM 加载失败');
}

async function loadModelBuffer() {
    let modelError = null;
    for (const modelPath of MODEL_PATHS) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), MODEL_FETCH_TIMEOUT_MS);
        try {
            const response = await fetch(modelPath, {
                cache: 'force-cache',
                signal: controller.signal,
            });
            if (!response.ok) {
                throw new Error(`手势模型下载失败：HTTP ${response.status}`);
            }
            const buffer = new Uint8Array(await response.arrayBuffer());
            if (buffer.byteLength < 1_000_000) {
                throw new Error('手势模型文件不完整');
            }
            return buffer;
        } catch (error) {
            modelError = error;
            console.warn('[tree] 手势模型下载失败，尝试备用源', modelPath, error);
        } finally {
            clearTimeout(timer);
        }
    }
    throw modelError || new Error('手势模型加载失败');
}

async function openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
        throw new DOMException('当前浏览器不支持摄像头', 'NotSupportedError');
    }

    const preferred = {
        audio: false,
        video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, max: 30 },
            facingMode: 'user',
        },
    };
    const fallback = { audio: false, video: { facingMode: 'user' } };

    try {
        stream = await navigator.mediaDevices.getUserMedia(preferred);
    } catch (error) {
        if (error.name !== 'OverconstrainedError' && error.name !== 'ConstraintNotSatisfiedError') {
            throw error;
        }
        stream = await navigator.mediaDevices.getUserMedia(fallback);
    }

    video.srcObject = stream;
    await new Promise((resolve) => {
        if (video.readyState >= 2) resolve();
        else video.addEventListener('loadeddata', resolve, { once: true });
    });
    await video.play();
}

function describeCameraError(error) {
    if (!window.isSecureContext) {
        return '摄像头需要 HTTPS 安全链接，请从分享地址打开';
    }

    switch (error?.name) {
        case 'NotAllowedError':
        case 'PermissionDeniedError':
            return '摄像头权限被拒绝；若在微信内，请用 Safari 或 Chrome 打开并允许权限';
        case 'NotFoundError':
        case 'DevicesNotFoundError':
            return '没有检测到摄像头设备';
        case 'NotReadableError':
        case 'TrackStartError':
            return '摄像头被其他应用占用，请关闭会议或相机应用后重试';
        case 'SecurityError':
            return '浏览器阻止了摄像头；若在微信内，请点右上角用 Safari 或 Chrome 打开';
        case 'NotSupportedError':
            return '当前浏览器不支持摄像头，请使用 Safari、Chrome 或 Edge';
        default:
            return error?.message || '摄像头无法开启，请重新授权后重试';
    }
}

function predictWebcam() {
    if (!active) return;
    animationFrame = requestAnimationFrame(predictWebcam);
    if (!handLandmarker || !video || video.readyState < 2) return;
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    try {
        const result = handLandmarker.detectForVideo(video, performance.now());
        processGestures(result);
        consecutiveErrors = 0;
    } catch (error) {
        consecutiveErrors += 1;
        if (consecutiveErrors === MAX_ERRORS) {
            console.warn('[tree] 手势识别连续异常', error);
            setStatus({ pill: '识别暂停', message: '识别状态不稳定，鼠标仍可操作' });
        }
    }
}

function processGestures(result) {
    const landmarks = result.landmarks?.[0];
    if (!landmarks) {
        STATE.hand.detected = false;
        stableGesture = null;
        stableFrames = 0;
        if (modeBeforePinch !== null) {
            setMode(modeBeforePinch);
            modeBeforePinch = null;
        }
        clearSkeleton();
        setHandPosition(0.5, 0.5, false);
        setGestureUI({
            active: true,
            pill: '寻找手掌',
            message: '将掌心面向摄像头，保持约一臂距离',
        });
        setDebug('未检测到手');
        return;
    }

    const wrist = landmarks[0];
    const middleMCP = landmarks[9];
    const handSize = Math.hypot(middleMCP.x - wrist.x, middleMCP.y - wrist.y);
    if (handSize < CONFIG.gestures.minHandSize) {
        STATE.hand.detected = false;
        setHandPosition(0.5, 0.5, false);
        return;
    }

    STATE.hand.detected = true;
    smoothX = smoothX * 0.72 + middleMCP.x * 0.28;
    smoothY = smoothY * 0.72 + middleMCP.y * 0.28;
    STATE.hand.x = -(smoothX - 0.5) * 2;
    STATE.hand.y = (smoothY - 0.5) * 2;

    const fingerTips = [8, 12, 16, 20];
    const tipDistance =
        fingerTips.reduce(
            (sum, index) =>
                sum +
                Math.hypot(
                    landmarks[index].x - wrist.x,
                    landmarks[index].y - wrist.y
                ),
            0
        ) / fingerTips.length;

    const extensionRatio = tipDistance / handSize;
    const pinchRatio =
        Math.hypot(
            landmarks[4].x - landmarks[8].x,
            landmarks[4].y - landmarks[8].y
        ) / handSize;

    let gesture = 'NEUTRAL';
    if (extensionRatio < CONFIG.gestures.fistExtensionRatio) gesture = 'FIST';
    else if (pinchRatio < CONFIG.gestures.pinchRatio) gesture = 'PINCH';
    else if (extensionRatio > CONFIG.gestures.openExtensionRatio) gesture = 'OPEN';

    drawSkeleton(landmarks);
    setHandPosition(smoothX, smoothY, true);
    setDebug(
        `hand ${handSize.toFixed(3)} · ext ${extensionRatio.toFixed(2)} · pinch ${pinchRatio.toFixed(2)}`
    );
    updateGestureState(gesture);
}

function updateGestureState(gesture) {
    if (gesture === stableGesture) stableFrames += 1;
    else {
        stableGesture = gesture;
        stableFrames = 1;
    }

    const labels = {
        FIST: ['握拳', '握拳 · 合拢成圣诞树'],
        OPEN: ['张手', '张手 · 记忆散成星云'],
        PINCH: ['捏合', '捏合 · 抓取手指对准的照片'],
        NEUTRAL: ['已识别', '手掌已识别，握拳或张开手掌'],
    };
    const label = labels[gesture] ?? labels.NEUTRAL;
    setGestureUI({ active: true, pill: label[0], message: label[1] });

    if (stableFrames < STABLE_FRAMES || appliedGesture === gesture) return;
    appliedGesture = gesture;

    if (gesture === 'FIST') {
        modeBeforePinch = null;
        setMode('TREE');
    } else if (gesture === 'OPEN') {
        modeBeforePinch = null;
        setMode('SCATTER');
    } else if (gesture === 'PINCH') {
        if (modeBeforePinch === null) modeBeforePinch = STATE.mode;
        grabNearestPhoto();
    } else if (gesture === 'NEUTRAL' && modeBeforePinch !== null) {
        setMode(modeBeforePinch);
        modeBeforePinch = null;
        setGestureUI({
            active: true,
            pill: '释放',
            message: '照片已放回圣诞树',
        });
    }
}

function grabNearestPhoto() {
    const photos = particleSystem.filter((particle) => particle.type === 'PHOTO');
    if (!photos.length) return false;

    const screenX = 0.5 - STATE.hand.x * 0.5;
    const screenY = 0.5 + STATE.hand.y * 0.5;
    const pointer = new THREE.Vector2(screenX * 2 - 1, -(screenY * 2 - 1));
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, camera);

    const roots = new Set(photos.map((particle) => particle.mesh));
    const intersections = raycaster.intersectObjects([...roots], true);
    let selected = null;

    if (intersections.length) {
        let node = intersections[0].object;
        while (node && !selected) {
            selected = photos.find((particle) => particle.mesh === node) || null;
            node = node.parent;
        }
    }

    if (!selected) {
        let bestDistance = 0.38;
        const projected = new THREE.Vector3();
        photos.forEach((particle) => {
            particle.mesh.getWorldPosition(projected);
            projected.project(camera);
            const photoX = (projected.x + 1) * 0.5;
            const photoY = (1 - projected.y) * 0.5;
            const distance = Math.hypot(photoX - screenX, photoY - screenY);
            if (distance < bestDistance) {
                bestDistance = distance;
                selected = particle;
            }
        });
    }

    if (!selected) {
        setGestureUI({
            active: true,
            pill: '未抓取',
            message: '捏合时对准一张树上的照片',
        });
        return false;
    }

    STATE.mode = 'FOCUS';
    STATE.focusTarget = selected.mesh;
    setMode('FOCUS');
    setGestureUI({
        active: true,
        pill: '已抓住',
        message: '照片已靠近 · 松开手指放回',
    });
    window.dispatchEvent(
        new CustomEvent('tree:toast', { detail: { message: '已抓取一张照片' } })
    );
    return true;
}

function drawSkeleton(landmarks) {
    if (!context || !video) return;
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }

    context.clearRect(0, 0, width, height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineWidth = Math.max(2, width / 260);
    context.strokeStyle = 'rgba(247, 220, 145, 0.84)';
    context.shadowColor = 'rgba(247, 220, 145, 0.7)';
    context.shadowBlur = 8;

    for (const [start, end] of HAND_CONNECTIONS) {
        context.beginPath();
        context.moveTo(landmarks[start].x * width, landmarks[start].y * height);
        context.lineTo(landmarks[end].x * width, landmarks[end].y * height);
        context.stroke();
    }

    context.shadowBlur = 0;
    context.fillStyle = 'rgba(255, 247, 215, 0.92)';
    for (const landmark of landmarks) {
        context.beginPath();
        context.arc(landmark.x * width, landmark.y * height, Math.max(2.2, width / 230), 0, Math.PI * 2);
        context.fill();
    }
}

function clearSkeleton() {
    if (context && canvas) context.clearRect(0, 0, canvas.width, canvas.height);
}

function closeCamera() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    if (video) video.srcObject = null;
    clearSkeleton();
}

function resetCameraUI(pill, message) {
    video?.classList.remove('is-visible');
    canvas?.classList.remove('is-visible');
    document.getElementById('camera-placeholder')?.classList.remove('is-hidden');
    setGestureUI({ active: false, pill, message });
}

window.addEventListener('pagehide', stopGestures);
