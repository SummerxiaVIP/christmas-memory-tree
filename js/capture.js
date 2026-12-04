/**
 * 把当前 3D 画面变成“冬日来信”纪念图，或导出干净原图。
 */
import { composer, renderer } from './scene.js';

const TITLE = '冬日来信';
const SUBTITLE = '圣诞快乐 · MERRY CHRISTMAS';
let latestDataUrl = '';

export async function createMomentImage(withLetterHeader = true) {
    composer.render();
    const gl = renderer.domElement;
    const canvas = document.createElement('canvas');
    canvas.width = gl.width;
    canvas.height = gl.height;
    const context = canvas.getContext('2d');
    context.drawImage(gl, 0, 0);

    if (withLetterHeader) drawLetterHeader(context, canvas.width, canvas.height);
    latestDataUrl = canvas.toDataURL('image/png');
    return latestDataUrl;
}

export function getLatestDataUrl() {
    return latestDataUrl;
}

export function downloadDataUrl(dataUrl, filename = 'winter-letter.png') {
    if (!dataUrl) return false;
    if (isIOS()) {
        const opened = Boolean(window.open(dataUrl, '_blank'));
        if (!opened) return false;
    } else {
        const link = document.createElement('a');
        link.download = filename;
        link.href = dataUrl;
        link.click();
    }
    return true;
}

export async function saveImage() {
    const dataUrl = await createMomentImage(true);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    return downloadDataUrl(dataUrl, `winter-letter-${stamp}.png`);
}

function isIOS() {
    const ua = navigator.userAgent;
    return (
        /iPad|iPhone|iPod/.test(ua) ||
        (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
    );
}

function drawLetterHeader(context, width, height) {
    const scale = width / 1600;

    context.save();
    context.textAlign = 'center';
    context.shadowColor = 'rgba(252, 238, 167, 0.55)';
    context.shadowBlur = 38 * scale;

    const size = Math.round(54 * scale);
    context.font = `400 ${size}px "Songti SC", "STSong", Georgia, serif`;
    context.letterSpacing = `${Math.round(5 * scale)}px`;

    const gradient = context.createLinearGradient(0, 56 * scale, 0, 56 * scale + size);
    gradient.addColorStop(0, '#fffdf4');
    gradient.addColorStop(0.55, '#f6dea0');
    gradient.addColorStop(1, '#c89d4f');
    context.fillStyle = gradient;
    context.fillText(TITLE, width / 2, (58 + 54) * scale);

    context.shadowBlur = 0;
    context.letterSpacing = `${Math.round(5 * scale)}px`;
    context.font = `400 ${Math.round(13 * scale)}px ui-monospace, Menlo, monospace`;
    context.fillStyle = 'rgba(244, 218, 151, 0.68)';
    context.fillText(SUBTITLE, width / 2, (58 + 91) * scale);

    const margin = 34 * scale;
    context.strokeStyle = 'rgba(231, 197, 119, 0.26)';
    context.lineWidth = 1 * scale;
    context.strokeRect(margin, margin, width - margin * 2, height - margin * 2);
    context.restore();
}
