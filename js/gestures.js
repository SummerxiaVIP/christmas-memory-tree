/**
 * MediaPipe 手势控制。
 * 手势阈值以「手腕 → 中指指根」为基准，避免手离摄像头远近导致误判。
 * 摄像头按需开启；模型或权限失败时，页面其余交互继续正常工作。
 */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { CONFIG, STATE } from './config.js';
import { particleSystem } from './particle.js';
import { setGestureUI, setStatus, setDebug, setHandPosition, setMode } from './ui.js';

const WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm';
const MODEL_PATH =
    'https://cdn.jsdelivr.net/gh/SummerxiaVIP/christmas-memory-tree@gh-pages/models/hand_landmarker.task';
const STABLE_FRAMES = 5;
const MAX_ERRORS = 24;

const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [0, 9], [9, 10], [10, 11], [11, 12],
    [0, 13], [13, 14], [14, 15], [15, 16],
    [0, 17], [17, 18], [18, 19], [19, 20],
    [5, 9], [9, 13], [13, 17],
];

let handLandmarker = null;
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

export function isGestureActive() {
    return active;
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
    video = document.getElementById('webcam');
    canvas = document.getElementById('hand-canvas');
    context = canvas?.getContext('2d') ?? null;

    setGestureUI({ active: false, pill: '准备中', message: '正在加载手势模型…' });

    try {
        await ensureLandmarker();
        await openCamera();
        active = true;
        appliedGesture = null;
        stableGesture = null;
        stableFrames = 0;
        lastVideoTime = -1;
        consecutiveErrors = 0;

        document.getElementById('camera-placeholder')?.classList.add('is-hidden');
        video.classList.add('is-visible');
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
        resetCameraUI('无法开启', '摄像头不可用，可用按钮或 T / S 键控制');
        setStatus({ pill: '无法开启', message: '鼠标、按钮与键盘操作仍可正常使用' });
        window.dispatchEvent(
            new CustomEvent('tree:toast', {
                detail: { message: '无法开启手势，请允许摄像头权限或检查模型网络' },
            })
        );
    } finally {
        loading = false;
    }
}

export function stopGestures() {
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
    if (handLandmarker) return;

    const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
    const options = {
        baseOptions: {
            modelAssetPath: MODEL_PATH,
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
        handLandmarker = await HandLandmarker.createFromOptions(vision, options);
    }
}

async function openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('当前浏览器不支持摄像头');
    }

    stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, max: 30 },
            facingMode: 'user',
        },
    });

    video.srcObject = stream;
    await new Promise((resolve) => {
        if (video.readyState >= 2) resolve();
        else video.addEventListener('loadeddata', resolve, { once: true });
    });
    await video.play();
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
        PINCH: ['捏合', '捏合 · 正在靠近一张照片'],
        NEUTRAL: ['已识别', '手掌已识别，握拳或张开手掌'],
    };
    const label = labels[gesture] ?? labels.NEUTRAL;
    setGestureUI({ active: true, pill: label[0], message: label[1] });

    if (stableFrames < STABLE_FRAMES || appliedGesture === gesture) return;
    appliedGesture = gesture;

    if (gesture === 'FIST') {
        setMode('TREE');
    } else if (gesture === 'OPEN') {
        setMode('SCATTER');
    } else if (gesture === 'PINCH') {
        focusRandomPhoto();
    }
}

function focusRandomPhoto() {
    const photos = particleSystem.filter((particle) => particle.type === 'PHOTO');
    if (!photos.length) return;
    STATE.mode = 'FOCUS';
    STATE.focusTarget = photos[Math.floor(Math.random() * photos.length)].mesh;
    setMode('FOCUS');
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
