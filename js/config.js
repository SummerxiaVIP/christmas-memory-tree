/**
 * 全局视觉配置与运行时状态。
 * 想调整树的大小、粒子数量或手势灵敏度，大部分参数都在这里。
 */
export const CONFIG = {
    colors: {
        bg: 0x03110d,
        fog: 0x03110d,
        champagneGold: 0xffd77a,
        deepGreen: 0x0b4a31,
        accentRed: 0xb82126,
    },

    quality: {
        high: { count: 1800, dustCount: 1900, snowCount: 900, pixelRatio: 2 },
        medium: { count: 1150, dustCount: 1100, snowCount: 520, pixelRatio: 1.5 },
        low: { count: 680, dustCount: 520, snowCount: 300, pixelRatio: 1 },
    },

    particles: {
        treeHeight: 24,
        treeRadius: 8.6,
    },

    render: {},

    camera: {
        z: 44,
        minDistance: 15,
        maxDistance: 115,
    },

    photos: {
        maxCount: 36,
        loops: 3,
        placeholderCount: 11,
    },

    preload: {
        manifest: './images/manifest.json',
        fallbackImages: [],
    },

    gestures: {
        fistExtensionRatio: 1.5,
        openExtensionRatio: 1.7,
        pinchRatio: 0.37,
        minHandSize: 0.02,
    },
};

export const STATE = {
    mode: 'TREE',
    focusTarget: null,
    hand: { detected: false, x: 0, y: 0 },
    rotation: { x: 0, y: 0 },
    userControllingCamera: false,
};

export function applyQuality() {
    const forced = new URLSearchParams(location.search).get('quality');
    const valid =
        forced !== null &&
        Object.prototype.hasOwnProperty.call(CONFIG.quality, forced);
    const tier = valid ? forced : detectTier();

    const { count, dustCount, snowCount, pixelRatio } = CONFIG.quality[tier];
    Object.assign(CONFIG.particles, { count, dustCount, snowCount });
    Object.assign(CONFIG.render, { pixelRatio });
    CONFIG.activeQuality = tier;
    return tier;
}

function detectTier() {
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
    const cores = navigator.hardwareConcurrency || 4;
    const narrow = Math.min(window.innerWidth, window.innerHeight) < 500;

    if (isTouch && (narrow || cores <= 4)) return 'low';
    if (isTouch || cores <= 4) return 'medium';
    return 'high';
}
