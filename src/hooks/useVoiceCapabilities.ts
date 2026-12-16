import { useCallback, useEffect, useState } from 'react';

export type MicPermissionState =
  | 'unknown'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unsupported'
  | 'insecure';

export interface BrowserVoiceCapabilities {
  isSecureContext: boolean;
  hasGetUserMedia: boolean;
  hasMediaRecorder: boolean;
  hasSpeechRecognition: boolean;
  hasSpeechSynthesis: boolean;
  hasMalayalamBrowserVoice: boolean;
  hasEnglishBrowserVoice: boolean;
  micPermission: MicPermissionState;
  setMicPermission: (next: MicPermissionState) => void;
  refreshPermissions: () => void;
  pickBrowserVoice: (lang: 'ml' | 'en' | 'mixed') => SpeechSynthesisVoice | null;
}

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

export interface BrowserSpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function getBrowserSpeechRecognitionCtor():
  | (new () => BrowserSpeechRecognitionInstance)
  | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognitionInstance;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/**
 * Inspects browser audio recording, speech recognition, speech synthesis voices, and
 * microphone permission status WITHOUT prompting the user for microphone access.
 */
export function useVoiceCapabilities(): BrowserVoiceCapabilities {
  const isSecureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;
  const hasGetUserMedia =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
  const hasMediaRecorder = typeof MediaRecorder !== 'undefined';
  const hasSpeechRecognition = Boolean(getBrowserSpeechRecognitionCtor());
  const hasSpeechSynthesis =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.speechSynthesis?.speak === 'function';

  const [micPermission, setMicPermission] = useState<MicPermissionState>(() => {
    if (typeof window === 'undefined') return 'unknown';
    if (!window.isSecureContext) return 'insecure';
    if (!hasGetUserMedia && !hasSpeechRecognition) return 'unsupported';
    return 'prompt';
  });

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  // Load browser speech synthesis voices asynchronously (Chrome/Safari/Edge emit voiceschanged)
  useEffect(() => {
    if (!hasSpeechSynthesis) return;
    const synth = window.speechSynthesis;

    const loadVoices = () => {
      try {
        const list = synth.getVoices() || [];
        if (list.length > 0) setVoices(list);
      } catch {
        // ignore voice enumeration errors
      }
    };

    loadVoices();
    synth.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [hasSpeechSynthesis]);

  const inspectPermission = useCallback(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    if (!window.isSecureContext) {
      setMicPermission('insecure');
      return;
    }
    if (!hasGetUserMedia && !hasSpeechRecognition) {
      setMicPermission('unsupported');
      return;
    }

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (
            status.state === 'granted' ||
            status.state === 'denied' ||
            status.state === 'prompt'
          ) {
            setMicPermission(status.state);
          }
        })
        .catch(() => {
          // Safari/Firefox may not support querying 'microphone' directly
          setMicPermission((prev) => (prev === 'unknown' ? 'prompt' : prev));
        });
    } else {
      setMicPermission((prev) => (prev === 'unknown' ? 'prompt' : prev));
    }
  }, [hasGetUserMedia, hasSpeechRecognition]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    if (!window.isSecureContext) {
      setMicPermission('insecure');
      return;
    }
    if (!hasGetUserMedia && !hasSpeechRecognition) {
      setMicPermission('unsupported');
      return;
    }

    let permStatus: PermissionStatus | null = null;
    const handleChange = () => {
      if (!permStatus) return;
      if (
        permStatus.state === 'granted' ||
        permStatus.state === 'denied' ||
        permStatus.state === 'prompt'
      ) {
        setMicPermission(permStatus.state);
      }
    };

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          permStatus = status;
          handleChange();
          status.addEventListener?.('change', handleChange);
        })
        .catch(() => {
          setMicPermission('prompt');
        });
    } else {
      setMicPermission('prompt');
    }

    return () => {
      permStatus?.removeEventListener?.('change', handleChange);
    };
  }, [hasGetUserMedia, hasSpeechRecognition]);

  const hasMalayalamBrowserVoice = voices.some((v) =>
    v.lang.toLowerCase().startsWith('ml')
  );
  const hasEnglishBrowserVoice = voices.some((v) =>
    v.lang.toLowerCase().startsWith('en')
  );

  const pickBrowserVoice = useCallback(
    (lang: 'ml' | 'en' | 'mixed'): SpeechSynthesisVoice | null => {
      if (!voices.length) return null;
      if (lang === 'ml') {
        return (
          voices.find((v) => v.lang.toLowerCase() === 'ml-in') ||
          voices.find((v) => v.lang.toLowerCase().startsWith('ml')) ||
          null
        );
      }
      if (lang === 'mixed') {
        return (
          voices.find((v) => v.lang.toLowerCase() === 'ml-in') ||
          voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
          null
        );
      }
      return (
        voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
        voices.find((v) => v.lang.toLowerCase() === 'en-us') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
        voices[0] ||
        null
      );
    },
    [voices]
  );

  return {
    isSecureContext,
    hasGetUserMedia,
    hasMediaRecorder,
    hasSpeechRecognition,
    hasSpeechSynthesis,
    hasMalayalamBrowserVoice,
    hasEnglishBrowserVoice,
    micPermission,
    setMicPermission,
    refreshPermissions: inspectPermission,
    pickBrowserVoice,
  };
}
