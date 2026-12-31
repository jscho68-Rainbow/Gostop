/**
 * Pure WebAudio sound synthesizer for Dalbit Matgo.
 * No external audio files. Lazily creates AudioContext only after a user gesture.
 * Gracefully degrades to a silent no-op if WebAudio is unavailable.
 */
export function createSoundEngine({ initialEnabled = true } = {}) {
  let enabled = Boolean(initialEnabled);
  let unlocked = false;
  let ctx = null;
  let noiseBuffer = null;

  function getAudioContextCtor() {
    if (typeof window === 'undefined') return null;
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function ensureContext() {
    if (!unlocked) return null;
    if (ctx) {
      if (ctx.state === 'suspended') {
        try {
          ctx.resume().catch(() => {});
        } catch {
          // Ignore resume failures
        }
      }
      return ctx;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function getNoiseBuffer(audioCtx) {
    if (noiseBuffer && noiseBuffer.sampleRate === audioCtx.sampleRate) {
      return noiseBuffer;
    }
    const length = Math.floor(audioCtx.sampleRate * 0.5);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      channel[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buffer;
    return buffer;
  }

  function playTone(audioCtx, {
    type = 'sine',
    freq = 440,
    endFreq = null,
    start = 0,
    duration = 0.1,
    volume = 0.18,
    attack = 0.006,
  }) {
    const t0 = audioCtx.currentTime + start;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + Math.min(attack, duration * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function playNoise(audioCtx, {
    filterType = 'bandpass',
    freq = 1200,
    endFreq = null,
    q = 1.5,
    start = 0,
    duration = 0.06,
    volume = 0.22,
  }) {
    const t0 = audioCtx.currentTime + start;
    const src = audioCtx.createBufferSource();
    src.buffer = getNoiseBuffer(audioCtx);

    const filter = audioCtx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null && endFreq > 0) {
      filter.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
    }
    filter.Q.setValueAtTime(q, t0);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  function synthesize(audioCtx, name) {
    switch (name) {
      case 'playCard':
        // 패 내기 (착!)
        playNoise(audioCtx, {
          filterType: 'bandpass',
          freq: 1550,
          endFreq: 680,
          q: 1.4,
          duration: 0.052,
          volume: 0.34,
        });
        playTone(audioCtx, {
          type: 'triangle',
          freq: 210,
          endFreq: 78,
          duration: 0.055,
          volume: 0.24,
        });
        break;

      case 'flip':
        // 더미에서 뒤집기
        playNoise(audioCtx, {
          filterType: 'highpass',
          freq: 2200,
          q: 0.8,
          duration: 0.04,
          volume: 0.16,
        });
        playTone(audioCtx, {
          type: 'sine',
          freq: 360,
          endFreq: 620,
          duration: 0.045,
          volume: 0.11,
        });
        break;

      case 'deal':
        // 패 나누기 가벼운 스침
        playNoise(audioCtx, {
          filterType: 'bandpass',
          freq: 1800,
          q: 1.2,
          duration: 0.03,
          volume: 0.12,
        });
        break;

      case 'capture':
        // 먹기
        playNoise(audioCtx, {
          filterType: 'bandpass',
          freq: 1300,
          q: 1.8,
          duration: 0.04,
          volume: 0.18,
        });
        playTone(audioCtx, {
          type: 'triangle',
          freq: 523.25,
          endFreq: 659.25,
          duration: 0.09,
          volume: 0.14,
        });
        playTone(audioCtx, {
          type: 'sine',
          freq: 783.99,
          start: 0.05,
          duration: 0.09,
          volume: 0.11,
        });
        break;

      case 'stealPi':
        // 피 뺏기
        playTone(audioCtx, {
          type: 'sine',
          freq: 640,
          endFreq: 350,
          duration: 0.08,
          volume: 0.14,
        });
        playTone(audioCtx, {
          type: 'triangle',
          freq: 420,
          endFreq: 720,
          start: 0.065,
          duration: 0.09,
          volume: 0.14,
        });
        break;

      case 'ppuk':
        // 뻑 (둔탁하고 코믹한 울림)
        playTone(audioCtx, {
          type: 'triangle',
          freq: 260,
          endFreq: 105,
          duration: 0.16,
          volume: 0.24,
        });
        playTone(audioCtx, {
          type: 'sawtooth',
          freq: 165,
          endFreq: 82,
          start: 0.04,
          duration: 0.18,
          volume: 0.09,
        });
        break;

      case 'jjok':
        // 쪽 (경쾌한 팝)
        playTone(audioCtx, {
          type: 'sine',
          freq: 520,
          endFreq: 960,
          duration: 0.09,
          volume: 0.19,
        });
        playTone(audioCtx, {
          type: 'triangle',
          freq: 780,
          endFreq: 1180,
          start: 0.06,
          duration: 0.11,
          volume: 0.15,
        });
        break;

      case 'tdadak':
        // 따닥 (연속 타격감 + 상승음)
        playNoise(audioCtx, { filterType: 'bandpass', freq: 1600, duration: 0.04, volume: 0.24 });
        playNoise(audioCtx, {
          filterType: 'bandpass',
          freq: 1900,
          start: 0.065,
          duration: 0.045,
          volume: 0.26,
        });
        playTone(audioCtx, { type: 'triangle', freq: 523.25, duration: 0.08, volume: 0.16 });
        playTone(audioCtx, {
          type: 'triangle',
          freq: 659.25,
          start: 0.065,
          duration: 0.09,
          volume: 0.16,
        });
        playTone(audioCtx, {
          type: 'sine',
          freq: 880,
          start: 0.13,
          duration: 0.13,
          volume: 0.15,
        });
        break;

      case 'ssaksseuri':
        // 싹쓸이 (화려한 상승 아르페지오)
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          playTone(audioCtx, {
            type: 'triangle',
            freq,
            start: idx * 0.055,
            duration: 0.15,
            volume: 0.15,
          });
        });
        break;

      case 'shake':
        // 흔들기 (패 흔드는 리듬)
        for (let i = 0; i < 4; i += 1) {
          playNoise(audioCtx, {
            filterType: 'bandpass',
            freq: 1700 + (i % 2) * 450,
            q: 2,
            start: i * 0.05,
            duration: 0.038,
            volume: 0.22,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: i % 2 === 0 ? 440 : 554.37,
            start: i * 0.05,
            duration: 0.048,
            volume: 0.11,
          });
        }
        break;

      case 'bomb':
        // 폭탄 (묵직한 저음 폭발 + 파열음)
        playTone(audioCtx, {
          type: 'sine',
          freq: 150,
          endFreq: 36,
          duration: 0.3,
          volume: 0.34,
        });
        playNoise(audioCtx, {
          filterType: 'lowpass',
          freq: 920,
          endFreq: 160,
          q: 0.9,
          duration: 0.28,
          volume: 0.34,
        });
        break;

      case 'go':
        // 고 (기세 좋게 상승)
        playTone(audioCtx, { type: 'triangle', freq: 440, duration: 0.1, volume: 0.18 });
        playTone(audioCtx, {
          type: 'triangle',
          freq: 659.25,
          start: 0.08,
          duration: 0.16,
          volume: 0.2,
        });
        break;

      case 'stop':
        // 스톱 (단호한 화음)
        [523.25, 783.99, 1046.5].forEach((freq) => {
          playTone(audioCtx, {
            type: 'triangle',
            freq,
            duration: 0.26,
            volume: 0.13,
          });
        });
        playNoise(audioCtx, {
          filterType: 'bandpass',
          freq: 1200,
          duration: 0.05,
          volume: 0.2,
        });
        break;

      case 'bak':
        // 피박 / 광박 강조
        playTone(audioCtx, {
          type: 'sawtooth',
          freq: 293.66,
          endFreq: 220,
          duration: 0.2,
          volume: 0.12,
        });
        playTone(audioCtx, {
          type: 'triangle',
          freq: 440,
          start: 0.05,
          duration: 0.2,
          volume: 0.15,
        });
        break;

      case 'reward':
        // 즉시 보상 (첫뻑, 첫 손패 피 등)
        [659.25, 880, 1174.66].forEach((freq, idx) => {
          playTone(audioCtx, {
            type: 'triangle',
            freq,
            start: idx * 0.055,
            duration: 0.14,
            volume: 0.15,
          });
        });
        break;

      case 'teukpi':
        // 특피 완성
        [587.33, 783.99, 1046.5].forEach((freq, idx) => {
          playTone(audioCtx, {
            type: 'sine',
            freq,
            start: idx * 0.05,
            duration: 0.16,
            volume: 0.16,
          });
        });
        break;

      case 'baekhwajeom':
        // 백화점 달성 (화려한 화음)
        [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((freq, idx) => {
          playTone(audioCtx, {
            type: 'triangle',
            freq,
            start: idx * 0.045,
            duration: 0.18,
            volume: 0.15,
          });
        });
        break;

      case 'nagari':
        // 나가리 선언
        playTone(audioCtx, { type: 'sine', freq: 440, endFreq: 349.23, duration: 0.16, volume: 0.14 });
        playTone(audioCtx, {
          type: 'sine',
          freq: 329.63,
          start: 0.12,
          duration: 0.22,
          volume: 0.13,
        });
        break;

      case 'win':
        // 승리 팡파레
        [
          { freq: 523.25, start: 0, duration: 0.12 },
          { freq: 659.25, start: 0.1, duration: 0.12 },
          { freq: 783.99, start: 0.2, duration: 0.14 },
          { freq: 1046.5, start: 0.31, duration: 0.3 },
        ].forEach((n) => {
          playTone(audioCtx, {
            type: 'triangle',
            freq: n.freq,
            start: n.start,
            duration: n.duration,
            volume: 0.17,
          });
        });
        break;

      case 'lose':
        // 패배 하강 음형
        [
          { freq: 392.0, start: 0, duration: 0.14 },
          { freq: 349.23, start: 0.12, duration: 0.14 },
          { freq: 329.63, start: 0.24, duration: 0.16 },
          { freq: 261.63, start: 0.38, duration: 0.28 },
        ].forEach((n) => {
          playTone(audioCtx, {
            type: 'sine',
            freq: n.freq,
            start: n.start,
            duration: n.duration,
            volume: 0.15,
          });
        });
        break;

      default:
        break;
    }
  }

  return {
    unlock() {
      unlocked = true;
      if (enabled) {
        ensureContext();
      }
    },

    setEnabled(nextEnabled) {
      enabled = Boolean(nextEnabled);
      if (enabled && unlocked) {
        ensureContext();
      }
    },

    isEnabled() {
      return enabled;
    },

    play(name) {
      if (!enabled || !unlocked || !name) return;
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      try {
        synthesize(audioCtx, name);
      } catch {
        // Never break gameplay on audio errors
      }
    },
  };
}
