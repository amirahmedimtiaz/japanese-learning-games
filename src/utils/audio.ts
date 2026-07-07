let audioContext: AudioContext | null = null;

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext
  }
}

type WebkitAudioContextConstructor = typeof AudioContext & {
  new (): AudioContext
}

const getAudioContext = () => {
  if (!audioContext) {
    const AudioContextImpl = window.AudioContext || (window.webkitAudioContext as WebkitAudioContextConstructor | undefined)
    if (!AudioContextImpl) {
      throw new Error('AudioContext is not supported in this browser')
    }
    audioContext = new AudioContextImpl()
  }
  return audioContext;
};

// Warm up voices
if ('speechSynthesis' in window) {
  window.speechSynthesis.getVoices();
  if (window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
  }
}

export const playKanaSound = (text: string) => {
  if ('speechSynthesis' in window) {
    // Resume audio context in case it's needed for speech
    const context = getAudioContext();
    if (context.state === 'suspended') {
      context.resume();
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    utterance.rate = 0.8;
    
    const voices = window.speechSynthesis.getVoices();
    const jaVoice = voices.find(v => v.lang.toLowerCase().includes('ja'));
    if (jaVoice) {
      utterance.voice = jaVoice;
    }

    window.speechSynthesis.speak(utterance);
  }
};

export const playFeedbackSound = () => {
  // Feedback sounds (dings/thuds) are disabled per user request.
  // We only want the Japanese pronunciation.
};
