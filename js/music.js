/**
 * 背景音乐：
 * 1. 默认使用 Web Audio 实时合成的原创雪夜铃音，不依赖音频文件；
 * 2. 用户可以导入自己拥有授权的本地音频，文件不会上传。
 */
import { showToast } from './ui.js';

const MELODY = [
    74, 77, 81, 79, 77, 76, 74, 76,
    77, 79, 81, 84, 83, 81, 79, 77,
    74, 77, 81, 86, 84, 81, 79, 77,
    76, 79, 83, 81, 79, 76, 74, 0,
];

const CHORDS = [
    [50, 57, 62, 65],
    [46, 53, 58, 62],
    [41, 48, 53, 57],
    [48, 55, 60, 64],
];

const BPM = 88;
const BEAT_SECONDS = 60 / BPM;

let context = null;
let masterGain = null;
let melodyBus = null;
let padBus = null;
let reverb = null;
let delay = null;
let schedulerId = 0;
let sequenceStep = 0;
let nextNoteTime = 0;
let arrangementStep = 0;
let playing = false;
let volume = 0.42;
let audioUrl = null;
let analyser = null;
let analyserData = null;
let mediaSource = null;

let titleEl = null;
let descriptionEl = null;
let playLabel = null;
let playIcon = null;
let panelEl = null;
let toggleButton = null;
let audioEl = null;
let volumeEl = null;
let volumeValueEl = null;
let sourceMode = 'synth';
let hasInteracted = false;

export function initMusic() {
    titleEl = document.getElementById('music-title');
    descriptionEl = document.getElementById('music-description');
    playLabel = document.getElementById('music-play-label');
    playIcon = document.querySelector('#music-play .play-icon');
    panelEl = document.getElementById('music-panel');
    toggleButton = document.getElementById('music-toggle');
    audioEl = document.getElementById('music-audio');
    volumeEl = document.getElementById('music-volume');
    volumeValueEl = document.getElementById('music-volume-value');

    toggleButton.addEventListener('click', async () => {
        const willOpen = panelEl.hidden;
        if (willOpen) openPanel();
        if (!hasInteracted) {
            hasInteracted = true;
            await startPlayback();
        } else {
            await togglePlayback();
        }
    });

    document.getElementById('music-close').addEventListener('click', closePanel);
    document.getElementById('music-play').addEventListener('click', togglePlayback);
    document.getElementById('audio-input').addEventListener('change', handleAudioFile);
    audioEl.addEventListener('play', () => setPlayingUI(true));
    audioEl.addEventListener('pause', () => setPlayingUI(false));

    volumeEl.addEventListener('input', () => {
        volume = Number(volumeEl.value) / 100;
        volumeValueEl.value = volumeEl.value;
        updateVolumeTrack();
        applyVolume();
    });
    updateVolumeTrack();

    window.addEventListener('keydown', (event) => {
        if (event.target instanceof HTMLInputElement) return;
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.key.toLowerCase() === 'm') {
            event.preventDefault();
            hasInteracted = true;
            togglePlayback();
        }
    });
}

function openPanel() {
    panelEl.hidden = false;
    toggleButton.setAttribute('aria-expanded', 'true');
}

function closePanel() {
    panelEl.hidden = true;
    toggleButton.setAttribute('aria-expanded', 'false');
}

async function togglePlayback() {
    if (sourceMode === 'file' && audioEl.src) {
        if (audioEl.paused) {
            await playAudioFile();
        } else {
            audioEl.pause();
        }
        return;
    }

    if (playing) pauseSynth();
    else await startSynth();
}

async function startPlayback() {
    if (sourceMode === 'file' && audioEl.src) await playAudioFile();
    else await startSynth();
}

async function startSynth() {
    ensureAudioContext();
    await context.resume();
    stopScheduler();
    sequenceStep = 0;
    arrangementStep = 0;
    nextNoteTime = context.currentTime + 0.06;
    schedulerId = window.setInterval(scheduleAhead, 80);
    scheduleAhead();
    playing = true;
    setPlayingUI(true);
    setTrackCopy('雪夜铃音', '原创氛围音乐 · 铃铛与星光滑音');
}

function pauseSynth() {
    playing = false;
    stopScheduler();
    setPlayingUI(false);
}

function stopScheduler() {
    if (!schedulerId) return;
    clearInterval(schedulerId);
    schedulerId = 0;
}

function ensureAudioContext() {
    if (context) return;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    context = new AudioContextClass();
    masterGain = context.createGain();
    masterGain.gain.value = volume;
    analyser = context.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.82;
    analyserData = new Uint8Array(analyser.frequencyBinCount);

    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 12;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.25;

    melodyBus = context.createGain();
    melodyBus.gain.value = 0.88;
    padBus = context.createGain();
    padBus.gain.value = 0.48;

    reverb = context.createConvolver();
    reverb.buffer = createImpulse(2.8, 2.6);
    const reverbGain = context.createGain();
    reverbGain.gain.value = 0.24;

    delay = context.createDelay(1);
    delay.delayTime.value = 0.33;
    const feedback = context.createGain();
    feedback.gain.value = 0.2;
    const delayGain = context.createGain();
    delayGain.gain.value = 0.16;

    melodyBus.connect(compressor);
    melodyBus.connect(reverb);
    melodyBus.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(delayGain);
    delayGain.connect(compressor);
    reverb.connect(reverbGain);
    reverbGain.connect(compressor);
    padBus.connect(compressor);
    padBus.connect(reverb);
    compressor.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(context.destination);
}

function scheduleAhead() {
    if (!context || !playing) return;

    while (nextNoteTime < context.currentTime + 0.28) {
        const midi = MELODY[sequenceStep % MELODY.length];
        if (midi) {
            scheduleBell(midiToFrequency(midi), nextNoteTime, 1.22, 0.052);
            if (sequenceStep % 4 === 0) {
                scheduleBell(midiToFrequency(midi + 12), nextNoteTime + 0.035, 0.75, 0.018);
            }
        }

        if (sequenceStep % 8 === 0) {
            const chord = CHORDS[arrangementStep % CHORDS.length];
            chord.forEach((note, index) => {
                schedulePad(midiToFrequency(note), nextNoteTime, BEAT_SECONDS * 7.5, 0.018 - index * 0.002);
            });
            arrangementStep += 1;
        }

        nextNoteTime += BEAT_SECONDS;
        sequenceStep += 1;
    }
}

function scheduleBell(frequency, startTime, duration, level) {
    const fundamental = context.createOscillator();
    const harmonic = context.createOscillator();
    const gain = context.createGain();
    const harmonicGain = context.createGain();

    fundamental.type = 'sine';
    harmonic.type = 'triangle';
    fundamental.frequency.setValueAtTime(frequency, startTime);
    harmonic.frequency.setValueAtTime(frequency * 2.01, startTime);
    harmonicGain.gain.value = 0.16;

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(level, startTime + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    fundamental.connect(gain);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(gain);
    gain.connect(melodyBus);
    fundamental.start(startTime);
    harmonic.start(startTime);
    fundamental.stop(startTime + duration + 0.02);
    harmonic.stop(startTime + duration + 0.02);
}

function schedulePad(frequency, startTime, duration, level) {
    const oscillator = context.createOscillator();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();

    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(frequency, startTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(780, startTime);
    filter.Q.value = 0.6;

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(level, startTime + 0.5);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(padBus);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.04);
}

function createImpulse(duration, decay) {
    const length = Math.floor(context.sampleRate * duration);
    const impulse = context.createBuffer(2, length, context.sampleRate);

    for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
        const data = impulse.getChannelData(channel);
        for (let i = 0; i < length; i++) {
            const envelope = Math.pow(1 - i / length, decay);
            data[i] = (Math.random() * 2 - 1) * envelope;
        }
    }
    return impulse;
}

function midiToFrequency(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
}

async function handleAudioFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (isUnsupportedAiff(file)) {
        showToast('AIFF 格式当前浏览器无法播放，请改用 MP3 或 M4A 文件');
        if (titleEl) titleEl.textContent = '请选择兼容格式';
        if (descriptionEl) descriptionEl.textContent = '推荐 MP3 / M4A · 浏览器不支持 AIFF';
        return;
    }

    ensureAudioContext();
    await context.resume();
    if (!mediaSource) {
        mediaSource = context.createMediaElementSource(audioEl);
        mediaSource.connect(analyser);
    }

    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = URL.createObjectURL(file);
    audioEl.src = audioUrl;
    audioEl.loop = true;
    audioEl.volume = volume;
    sourceMode = 'file';
    pauseSynth();

    const displayName = file.name.replace(/\.[^.]+$/, '');
    setTrackCopy(displayName || '本地音乐', '本地音频 · 仅当前浏览器播放');

    try {
        await playAudioFile();
        showToast('已载入本地背景音乐');
    } catch (error) {
        console.warn('[tree] 音频无法播放', error);
        showToast('无法播放这个音频文件，请换 MP3 或 M4A 格式');
    }
}

function isUnsupportedAiff(file) {
    const isAiff =
        /\.(aiff?|aifc)$/i.test(file.name || '') ||
        /audio\/(x-)?aiff?/i.test(file.type || '');
    if (!isAiff) return false;
    return !audioEl.canPlayType('audio/aiff') && !audioEl.canPlayType('audio/x-aiff');
}

async function playAudioFile() {
    try {
        await audioEl.play();
        playing = true;
        setPlayingUI(true);
    } catch (error) {
        playing = false;
        setPlayingUI(false);
        throw error;
    }
}

function applyVolume() {
    if (masterGain) masterGain.gain.setTargetAtTime(volume, context.currentTime, 0.05);
    if (audioEl) audioEl.volume = volume;
}

function updateVolumeTrack() {
    if (!volumeEl) return;
    const percent = Math.round(volume * 100);
    volumeEl.style.background = `linear-gradient(90deg, var(--gold) 0 ${percent}%, rgba(255, 255, 255, 0.12) ${percent}%)`;
}

function setPlayingUI(isPlaying) {
    toggleButton.classList.toggle('is-playing', isPlaying);
    toggleButton.setAttribute('aria-label', isPlaying ? '暂停背景音乐' : '播放背景音乐');
    if (playLabel) playLabel.textContent = isPlaying ? '暂停音乐' : '播放音乐';
    if (playIcon) playIcon.textContent = isPlaying ? 'Ⅱ' : '▶';
}

function setTrackCopy(title, description) {
    if (titleEl) titleEl.textContent = title;
    if (descriptionEl) descriptionEl.textContent = description;
}

export function getAudioEnergy() {
    if (!analyser || !analyserData || !playing) return 0.08;
    analyser.getByteFrequencyData(analyserData);
    let sum = 0;
    const start = 1;
    const end = Math.min(12, analyserData.length);
    for (let i = start; i < end; i++) sum += analyserData[i];
    return Math.min(1, sum / ((end - start) * 255));
}
