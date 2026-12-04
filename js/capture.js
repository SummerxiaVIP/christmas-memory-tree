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

export async function createStoryPoster() {
    composer.render();
    const gl = renderer.domElement;
    const poster = document.createElement('canvas');
    poster.width = 1080;
    poster.height = 1920;
    const context = poster.getContext('2d');
    const width = poster.width;
    const height = poster.height;

    const background = context.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, '#06121b');
    background.addColorStop(0.48, '#081e2b');
    background.addColorStop(1, '#160d22');
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);

    const halo = context.createRadialGradient(
        width * 0.5,
        height * 0.4,
        20,
        width * 0.5,
        height * 0.4,
        width * 0.62
    );
    halo.addColorStop(0, 'rgba(38, 128, 139, 0.26)');
    halo.addColorStop(0.48, 'rgba(68, 45, 106, 0.13)');
    halo.addColorStop(1, 'rgba(3, 8, 12, 0)');
    context.fillStyle = halo;
    context.fillRect(0, 0, width, height);

    for (let i = 0; i < 260; i++) {
        const alpha = 0.16 + Math.random() * 0.62;
        const radius = 0.4 + Math.random() * 1.6;
        context.beginPath();
        context.fillStyle = `rgba(255,240,190,${alpha})`;
        context.arc(
            Math.random() * width,
            Math.random() * height,
            radius,
            0,
            Math.PI * 2
        );
        context.fill();
    }

    context.strokeStyle = 'rgba(231,197,119,0.5)';
    context.lineWidth = 2;
    context.strokeRect(46, 46, width - 92, height - 92);
    context.strokeStyle = 'rgba(231,197,119,0.18)';
    context.lineWidth = 1;
    context.strokeRect(60, 60, width - 120, height - 120);

    context.textAlign = 'center';
    context.shadowColor = 'rgba(255,224,139,0.5)';
    context.shadowBlur = 36;
    context.fillStyle = '#fff2be';
    context.font = '400 86px "Songti SC", "STSong", Georgia, serif';
    context.fillText('冬日来信', width / 2, 180);
    context.shadowBlur = 0;
    context.fillStyle = 'rgba(240,219,163,0.72)';
    context.font = '400 19px ui-monospace, Menlo, monospace';
    context.fillText('WINTER LETTER · MERRY CHRISTMAS', width / 2, 224);

    const box = { x: 92, y: 292, width: 896, height: 1180 };
    const sourceAspect = gl.width / gl.height;
    const targetAspect = box.width / box.height;
    let drawWidth = box.width;
    let drawHeight = box.height;
    if (sourceAspect > targetAspect) drawHeight = box.width / sourceAspect;
    else drawWidth = box.height * sourceAspect;
    const drawX = box.x + (box.width - drawWidth) / 2;
    const drawY = box.y + (box.height - drawHeight) / 2;
    context.save();
    context.shadowColor = 'rgba(0,0,0,0.7)';
    context.shadowBlur = 42;
    context.drawImage(gl, drawX, drawY, drawWidth, drawHeight);
    context.restore();
    context.strokeStyle = 'rgba(245,220,151,0.4)';
    context.lineWidth = 2;
    context.strokeRect(drawX, drawY, drawWidth, drawHeight);

    context.fillStyle = '#9e3530';
    context.font = '400 34px "Songti SC", "STSong", Georgia, serif';
    context.fillText('圣诞快乐', width / 2, 1550);
    context.fillStyle = 'rgba(241,230,204,0.72)';
    context.font = '400 22px "Songti SC", "STSong", Georgia, serif';
    context.fillText('愿所有惦念，都有回音。', width / 2, 1612);

    const today = new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    }).format(new Date());
    context.fillStyle = 'rgba(231,197,119,0.5)';
    context.font = '400 18px ui-monospace, Menlo, monospace';
    context.fillText(today.replace(/\//g, ' · '), width / 2, 1760);

    return poster.toDataURL('image/png');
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
