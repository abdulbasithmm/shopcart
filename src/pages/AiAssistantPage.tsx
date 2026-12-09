import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  ArrowUp,
  ArrowLeft,
  Mic,
  MicOff,
  Square,
  Volume2,
  VolumeX,
  Play,
  Pause,
  RotateCcw,
  Loader2,
  MessageCircle,
  ExternalLink,
  ShoppingBag,
  Layers,
  Paperclip,
  Sun,
  Moon,
  Plus,
  Trash2,
  Copy,
  Check,
  AlertCircle,
  X,
  Home,
  LayoutGrid,
  Clapperboard,
  ShoppingCart,
  User,
  Pencil,
  Bookmark,
  History,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import {
  AiWorkspaceMode,
  DigitalProduct,
  PageView,
  Product,
  StorefrontSection,
  StudioBuilderProjectType,
} from '../types';
import {
  AiStatusResponse,
  AssistantComparisonRow,
  deleteAiConversation,
  fetchAiStatus,
  fetchSavedAiConversations,
  runImageProductSearch,
  saveAiConversation,
  SavedAiConversation,
  SavedAiConversationMessage,
  sendAssistantMessage,
  synthesizeSpeechAudio,
  transcribeVoiceAudio,
} from '../services/aiService';
import { useAuth } from '../context/AuthContext';
import { MarkdownMessage } from '../components/ai/MarkdownMessage';
import { FullScreenAiBuilder } from '../components/studio/FullScreenAiBuilder';
import { ProductImage } from '../components/common/ProductImage';
import { formatPrice } from '../utils/format';
import {
  buildDigitalWhatsAppOrderUrl,
  openWhatsAppUrl,
  resolveProductPageUrl,
  SHOPCART_WHATSAPP_BASE_URL,
} from '../utils/whatsapp';
import { trackStorefrontEvent } from '../services/analyticsService';

interface AiAssistantPageProps {
  activeSection?: StorefrontSection;
  initialMode?: AiWorkspaceMode;
  initialBuilderType?: StudioBuilderProjectType;
  initialBuilderSeed?: string;
  onClearBuilderSeed?: () => void;
  onNavigate: (
    page: PageView,
    params?: {
      productId?: string;
      digitalProductId?: string;
      category?: string;
      query?: string;
      section?: StorefrontSection;
    }
  ) => void;
  onOpenImageSearch?: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  intent?: 'general' | 'shopping' | 'support';
  imagePreviewName?: string;
  products?: Product[];
  digitalProducts?: DigitalProduct[];
  comparisonRows?: AssistantComparisonRow[];
  supportLinks?: Array<{ label: string; page: string }>;
  timestamp: string;
}

type SaveConsentState = 'undecided' | 'save' | 'dont_save';
type MicPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported' | 'insecure';

interface ComposerFeedbackState {
  type: 'info' | 'error';
  text: string;
  detail?: string;
  showMicRetry?: boolean;
}

const AI_THEME_STORAGE_KEY = 'shopcart_ai_theme_v1';
const LEGACY_AI_SESSION_STORAGE_KEY = 'shopcart_ai_session_messages_v1';

const STARTER_PROMPTS = [
  'Explain how solar panels work simply',
  'മലയാളത്തിൽ ഒരു നല്ല ആശംസ എഴുതൂ',
  'Best products under ₹2000',
  'Show Digital Products & templates',
];

function loadSavedTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  try {
    return window.localStorage.getItem(AI_THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function clearLegacySessionStorage() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(LEGACY_AI_SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function toSavableMessages(list: ChatMessage[]): SavedAiConversationMessage[] {
  return list.map((m) => ({
    id: m.id,
    role: m.role,
    text: m.text,
    intent: m.intent,
    imagePreviewName: m.imagePreviewName,
    products: m.products,
    digitalProducts: m.digitalProducts,
    comparisonRows: m.comparisonRows,
    supportLinks: m.supportLinks,
    timestamp: m.timestamp,
  }));
}

function getValidExternalUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function openExternalSafely(url: string) {
  const safe = getValidExternalUrl(url);
  if (!safe || typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = safe;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function base64ToBlobUrl(base64: string, contentType: string): string {
  const byteChars = atob(base64);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i += 1) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNumbers)], { type: contentType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

export const AiAssistantPage: React.FC<AiAssistantPageProps> = ({
  activeSection = 'shop',
  initialMode = 'assistant',
  initialBuilderType = 'website',
  initialBuilderSeed = '',
  onClearBuilderSeed,
  onNavigate,
}) => {
  const { user, isAuthenticated } = useAuth();
  const isRealSignedInUser = Boolean(isAuthenticated && user && !user.id.startsWith('usr-demo'));

  const [workspaceMode, setWorkspaceMode] = useState<AiWorkspaceMode>(initialMode);
  const [theme, setTheme] = useState<'light' | 'dark'>(loadSavedTheme);
  // Session-only by default: never persisted without explicit user consent
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    setWorkspaceMode(initialMode);
  }, [initialMode]);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  // User message editing state
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);

  // Consent-based Supabase conversation saving state
  const [saveConsent, setSaveConsent] = useState<SaveConsentState>('undecided');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [savedConversations, setSavedConversations] = useState<SavedAiConversation[]>([]);
  const [isLoadingSaved, setIsLoadingSaved] = useState(false);
  const [isSavingConversation, setIsSavingConversation] = useState(false);
  const [isDeletingConversationId, setIsDeletingConversationId] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{
    type: 'info' | 'error' | 'auth';
    text: string;
  } | null>(null);
  const [showMobileHistory, setShowMobileHistory] = useState(false);

  // Voice output (TTS)
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(false);
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const [pausedMessageId, setPausedMessageId] = useState<string | null>(null);
  const [loadingAudioMsgId, setLoadingAudioMsgId] = useState<string | null>(null);
  const [composerFeedback, setComposerFeedback] = useState<ComposerFeedbackState | null>(null);

  // Voice input (STT) & honest microphone permission tracking
  const [micPermission, setMicPermission] = useState<MicPermissionState>('unknown');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcribedDraftBanner, setTranscribedDraftBanner] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const isDark = theme === 'dark';

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef(false);

  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    clearLegacySessionStorage();
    fetchAiStatus().then(setAiStatus).catch(() => {});
  }, []);

  // Inspect browser secure-context, MediaRecorder support, and microphone permission state accurately
  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;

    if (!window.isSecureContext) {
      setMicPermission('insecure');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicPermission('unsupported');
      return;
    }

    let permissionStatus: PermissionStatus | null = null;
    const handlePermChange = () => {
      if (!permissionStatus) return;
      const state = permissionStatus.state;
      if (state === 'granted' || state === 'denied' || state === 'prompt') {
        setMicPermission(state);
      }
    };

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          permissionStatus = status;
          handlePermChange();
          status.addEventListener?.('change', handlePermChange);
        })
        .catch(() => {
          // Safari/Firefox may not support querying 'microphone' permission directly
          setMicPermission('prompt');
        });
    } else {
      setMicPermission('prompt');
    }

    return () => {
      permissionStatus?.removeEventListener?.('change', handlePermChange);
    };
  }, []);

  // Load ONLY the authenticated user's own saved conversations from Supabase (RLS-enforced)
  const loadUserSavedConversations = useCallback(async () => {
    if (!isRealSignedInUser) {
      setSavedConversations([]);
      return;
    }
    setIsLoadingSaved(true);
    const res = await fetchSavedAiConversations();
    setIsLoadingSaved(false);
    if (res.success) {
      setSavedConversations(res.conversations);
    } else if (!res.migrationRequired) {
      setSavedConversations([]);
    }
  }, [isRealSignedInUser]);

  useEffect(() => {
    if (isRealSignedInUser) {
      void loadUserSavedConversations();
    } else {
      setSavedConversations([]);
      setActiveConversationId(null);
      if (saveConsent === 'save') {
        setSaveConsent('undecided');
      }
    }
  }, [isRealSignedInUser, loadUserSavedConversations]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AI_THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage quota errors
    }
  }, [theme]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  // Auto-resize compact textarea cleanly up to 120px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  // Cleanup audio & mic streams on unmount
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        audioElementRef.current = null;
      }
      for (const url of audioUrlCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      audioUrlCacheRef.current.clear();
    };
  }, []);

  const stopActiveAudio = () => {
    if (audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current.currentTime = 0;
    }
    setPlayingMessageId(null);
    setPausedMessageId(null);
  };

  const handlePlayPauseAudio = async (
    messageId: string,
    text: string,
    forceReplay = false
  ) => {
    setComposerFeedback(null);

    if (!forceReplay && playingMessageId === messageId && audioElementRef.current) {
      audioElementRef.current.pause();
      setPlayingMessageId(null);
      setPausedMessageId(messageId);
      return;
    }

    if (!forceReplay && pausedMessageId === messageId && audioElementRef.current) {
      try {
        await audioElementRef.current.play();
        setPlayingMessageId(messageId);
        setPausedMessageId(null);
      } catch {
        setComposerFeedback({
          type: 'error',
          text: 'Could not resume audio playback in this browser.',
        });
      }
      return;
    }

    stopActiveAudio();

    let blobUrl = audioUrlCacheRef.current.get(messageId);
    if (!blobUrl) {
      setLoadingAudioMsgId(messageId);
      const res = await synthesizeSpeechAudio(text);
      setLoadingAudioMsgId(null);

      if (!res.available) {
        setComposerFeedback({
          type: 'info',
          text: res.message || 'AI voice playback is currently unavailable.',
        });
        fetchAiStatus().then(setAiStatus).catch(() => {});
        return;
      }

      if (!res.success || !res.audioBase64) {
        setComposerFeedback({
          type: 'error',
          text: res.error || 'Could not generate voice audio right now.',
        });
        return;
      }

      blobUrl = base64ToBlobUrl(res.audioBase64, res.contentType || 'audio/mpeg');
      audioUrlCacheRef.current.set(messageId, blobUrl);
    }

    const audio = new Audio(blobUrl);
    audioElementRef.current = audio;
    audio.onended = () => {
      setPlayingMessageId(null);
      setPausedMessageId(null);
    };
    audio.onerror = () => {
      setPlayingMessageId(null);
      setPausedMessageId(null);
      setComposerFeedback({
        type: 'error',
        text: 'Audio playback failed. Text reply remains available.',
      });
    };

    try {
      await audio.play();
      setPlayingMessageId(messageId);
      setPausedMessageId(null);
    } catch {
      setComposerFeedback({
        type: 'info',
        text: 'Tap Play on the message to hear the voice response.',
      });
    }
  };

  const persistConsentedConversation = useCallback(
    async (nextMessages: ChatMessage[], existingConvId: string | null) => {
      if (!isRealSignedInUser || nextMessages.length === 0) return;
      setIsSavingConversation(true);
      const res = await saveAiConversation({
        conversationId: existingConvId,
        messages: toSavableMessages(nextMessages),
        consentGiven: true,
      });
      setIsSavingConversation(false);

      if (!res.success || !res.conversation) {
        setSaveFeedback({
          type: 'error',
          text: res.error || 'Could not save this conversation right now.',
        });
        return;
      }

      const saved = res.conversation;
      setActiveConversationId(saved.id);
      setSaveFeedback(null);
      setSavedConversations((prev) => {
        const filtered = prev.filter((item) => item.id !== saved.id);
        return [saved, ...filtered];
      });
    },
    [isRealSignedInUser]
  );

  const handleConsentYesSave = async () => {
    setSaveFeedback(null);
    if (messages.length === 0) return;

    if (!isRealSignedInUser) {
      setSaveFeedback({
        type: 'auth',
        text: 'Sign in to your Shopcart account to privately save conversations.',
      });
      return;
    }

    setSaveConsent('save');
    await persistConsentedConversation(messages, activeConversationId);
  };

  const handleConsentDontSave = () => {
    clearLegacySessionStorage();
    setSaveConsent('dont_save');
    setActiveConversationId(null);
    setSaveFeedback(null);
  };

  const handleSelectSavedConversation = (conv: SavedAiConversation) => {
    stopActiveAudio();
    setMessages(
      (conv.messages || []).map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        intent: m.intent,
        imagePreviewName: m.imagePreviewName,
        products: m.products,
        digitalProducts: m.digitalProducts,
        comparisonRows: m.comparisonRows,
        supportLinks: m.supportLinks,
        timestamp: m.timestamp,
      }))
    );
    setActiveConversationId(conv.id);
    setSaveConsent('save');
    setEditingMessageId(null);
    setInput('');
    setSaveFeedback(null);
    setComposerFeedback(null);
    setTranscribedDraftBanner(false);
    setShowMobileHistory(false);
  };

  const handleDeleteSavedConversation = async (convId: string) => {
    if (!isRealSignedInUser || !convId) return;
    setIsDeletingConversationId(convId);
    const res = await deleteAiConversation(convId);
    setIsDeletingConversationId(null);

    if (!res.success) {
      setSaveFeedback({
        type: 'error',
        text: res.error || 'Could not delete conversation right now.',
      });
      return;
    }

    setSavedConversations((prev) => prev.filter((item) => item.id !== convId));
    if (activeConversationId === convId) {
      handleClearChat();
    }
  };

  const handleClearChat = () => {
    stopActiveAudio();
    for (const url of audioUrlCacheRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    audioUrlCacheRef.current.clear();
    clearLegacySessionStorage();
    setMessages([]);
    setInput('');
    setEditingMessageId(null);
    setActiveConversationId(null);
    setSaveConsent('undecided');
    setSaveFeedback(null);
    setComposerFeedback(null);
    setTranscribedDraftBanner(false);
    textareaRef.current?.focus();
  };

  const handleStartEditMessage = (msg: ChatMessage) => {
    if (msg.role !== 'user' || isSending) return;
    setEditingMessageId(msg.id);
    setInput(msg.text);
    setTranscribedDraftBanner(false);
    setComposerFeedback(null);
    window.setTimeout(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 0);
  };

  const handleCancelEditMessage = () => {
    setEditingMessageId(null);
    setInput('');
    textareaRef.current?.focus();
  };

  const handleCopyText = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      window.setTimeout(() => setCopiedMsgId(null), 1800);
    } catch {
      // Fallback copy for restricted iframe contexts
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        setCopiedMsgId(msgId);
        window.setTimeout(() => setCopiedMsgId(null), 1800);
      } catch {
        setComposerFeedback({
          type: 'info',
          text: 'Could not copy automatically. You can select and copy the message text.',
        });
      }
    }
  };

  const handleSend = async (overrideText?: string) => {
    const cleanText = (overrideText ?? input).trim();
    if (!cleanText || isSending) return;

    const activeEditId = overrideText ? null : editingMessageId;
    let baseMessages = messages;
    if (activeEditId) {
      const editIdx = messages.findIndex((m) => m.id === activeEditId);
      if (editIdx >= 0) {
        baseMessages = messages.slice(0, editIdx);
      }
    }

    setInput('');
    setEditingMessageId(null);
    setTranscribedDraftBanner(false);
    setComposerFeedback(null);

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: cleanText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const historyPayload = baseMessages.slice(-16).map((m) => {
      const physicalRefs = (m.products || []).map((p, idx) => ({
        id: String(p.id),
        type: 'physical' as const,
        name: String(p.name || ''),
        position: idx + 1,
      }));
      const digitalRefs = (m.digitalProducts || []).map((d, idx) => ({
        id: String(d.id),
        type: 'digital' as const,
        name: String(d.title || ''),
        position: physicalRefs.length + idx + 1,
      }));
      const shownProducts = [...physicalRefs, ...digitalRefs];
      return {
        role: m.role,
        text: m.text,
        hadProducts: shownProducts.length > 0,
        shownProducts: shownProducts.length > 0 ? shownProducts : undefined,
      };
    });

    const withUserMessages = [...baseMessages, userMsg];
    setMessages(withUserMessages);
    setIsSending(true);

    try {
      const response = await sendAssistantMessage({
        mode: 'auto',
        message: cleanText,
        history: historyPayload,
      });

      const isLiveAiEngine =
        response.engine === 'gemini' ||
        response.engine === 'groq' ||
        response.engine === 'openai';

      const assistantMsgId = `assistant-${Date.now()}`;
      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: response.reply,
        intent: response.intent,
        products: response.products,
        digitalProducts: response.digitalProducts,
        comparisonRows: response.comparisonRows,
        supportLinks: response.supportLinks,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      const finalMessages = [...withUserMessages, assistantMsg];
      setMessages(finalMessages);

      // Sync to Supabase ONLY when the customer has explicitly chosen "Yes, Save"
      if (saveConsent === 'save' && isRealSignedInUser) {
        void persistConsentedConversation(finalMessages, activeConversationId);
      }

      if (!isLiveAiEngine && aiStatus?.aiAvailable !== false) {
        fetchAiStatus().then(setAiStatus).catch(() => {});
      } else if (isLiveAiEngine && aiStatus?.aiAvailable === false) {
        fetchAiStatus().then(setAiStatus).catch(() => {});
      }

      if (
        voiceReplyEnabled &&
        isLiveAiEngine &&
        aiStatus?.voiceTtsAvailable &&
        response.reply
      ) {
        void handlePlayPauseAudio(assistantMsgId, response.reply, true);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleImageAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isSending || isUploadingImage) return;

    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!allowed.includes(file.type.toLowerCase()) && !['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      setComposerFeedback({
        type: 'error',
        text: 'Please attach a JPG, PNG, or WEBP image (up to 4 MB).',
      });
      return;
    }
    if (file.size <= 0 || file.size > 4 * 1024 * 1024) {
      setComposerFeedback({
        type: 'error',
        text: 'Image must be 4 MB or smaller.',
      });
      return;
    }

    setComposerFeedback(null);
    const userMsg: ChatMessage = {
      id: `user-img-${Date.now()}`,
      role: 'user',
      text: `Find matching products for attached photo: ${file.name}`,
      imagePreviewName: file.name,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const withUser = [...messages, userMsg];
    setMessages(withUser);
    setIsUploadingImage(true);
    setIsSending(true);

    try {
      const res = await runImageProductSearch(file);
      const total = (res.physicalProducts?.length || 0) + (res.digitalProducts?.length || 0);
      let replyText = '';
      if (!res.available) {
        replyText =
          'Visual product search is currently unavailable. Please use text search instead.';
      } else if (!res.success) {
        replyText = res.error || 'Could not analyze that image right now.';
      } else if (total === 0) {
        replyText = res.detected?.item
          ? `Detected **${res.detected.item}**, but no close match is currently available in Shopcart.`
          : 'This product is currently not available in Shopcart.';
      } else {
        replyText = res.detected?.item
          ? `Detected **${res.detected.item}** — here ${total === 1 ? 'is a matching item' : `are ${total} matching items`} from Shopcart's catalog:`
          : `Found ${total} matching ${total === 1 ? 'item' : 'items'} in Shopcart:`;
      }

      const assistantImgMsg: ChatMessage = {
        id: `assistant-img-${Date.now()}`,
        role: 'assistant',
        text: replyText,
        intent: 'shopping',
        products: res.physicalProducts || [],
        digitalProducts: res.digitalProducts || [],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      const finalMessages = [...withUser, assistantImgMsg];
      setMessages(finalMessages);

      if (saveConsent === 'save' && isRealSignedInUser) {
        void persistConsentedConversation(finalMessages, activeConversationId);
      }

      if (!res.available) {
        fetchAiStatus().then(setAiStatus).catch(() => {});
      }
    } finally {
      setIsUploadingImage(false);
      setIsSending(false);
    }
  };

  const startVoiceRecording = async () => {
    setComposerFeedback(null);
    setTranscribedDraftBanner(false);

    if (aiStatus && !aiStatus.voiceSttAvailable) {
      setComposerFeedback({
        type: 'info',
        text: 'Voice input is currently unavailable. You can type your message in English or Malayalam.',
      });
      return;
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setMicPermission('insecure');
      setComposerFeedback({
        type: 'error',
        text: 'Microphone access requires a secure HTTPS connection.',
        detail: 'Open Shopcart over HTTPS (or localhost) to record voice messages, or type your message below.',
      });
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicPermission('unsupported');
      setComposerFeedback({
        type: 'error',
        text: 'Voice recording is not supported in this browser.',
        detail: 'Try using the latest Chrome, Edge, Safari, or Firefox, or type your message below.',
      });
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr: any) {
        if (constraintErr?.name === 'OverconstrainedError' || constraintErr?.name === 'TypeError') {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw constraintErr;
        }
      }

      setMicPermission('granted');
      mediaStreamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/ogg',
        'audio/mp4;codecs=mp4a.40.2',
        'audio/mp4',
        'audio/wav',
      ];
      const supportedType =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || ''
          : '';
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        if (recordingTimerRef.current) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        setIsRecording(false);
        setRecordingSeconds(0);
        setComposerFeedback({
          type: 'error',
          text: 'Recording stopped unexpectedly.',
          detail: 'Tap Retry to record again, or type your message below.',
          showMicRetry: true,
        });
      };

      recorder.onstop = async () => {
        if (recordingTimerRef.current) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);
        setRecordingSeconds(0);

        if (cancelRecordingRef.current) {
          audioChunksRef.current = [];
          return;
        }

        const rawRecorderMime = recorder.mimeType || supportedType || 'audio/webm';
        const normalizedMime = rawRecorderMime.startsWith('video/webm')
          ? 'audio/webm'
          : rawRecorderMime.split(';')[0].trim() || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: normalizedMime });
        audioChunksRef.current = [];

        if (blob.size < 250) {
          setComposerFeedback({
            type: 'info',
            text: 'Recording was too short. Tap the mic, speak clearly, then tap Transcribe.',
            showMicRetry: true,
          });
          return;
        }

        setIsTranscribing(true);
        const sttRes = await transcribeVoiceAudio(blob, normalizedMime);
        setIsTranscribing(false);

        if (!sttRes.available) {
          setComposerFeedback({
            type: 'info',
            text: sttRes.message || 'Voice transcription is currently unavailable.',
          });
          fetchAiStatus().then(setAiStatus).catch(() => {});
          return;
        }

        if (!sttRes.success || !sttRes.text) {
          setComposerFeedback({
            type: 'error',
            text: sttRes.error || 'Could not recognize speech. Please try again or type your message.',
            showMicRetry: true,
          });
          return;
        }

        setInput((prev) => (prev.trim() ? `${prev.trim()} ${sttRes.text}` : sttRes.text || ''));
        setTranscribedDraftBanner(true);
        textareaRef.current?.focus();
      };

      mediaRecorderRef.current = recorder;
      // 250ms timeslice ensures chunks flush reliably across Chrome, Safari, Firefox, and mobile WebKit
      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 59) {
            if (mediaRecorderRef.current?.state === 'recording') {
              mediaRecorderRef.current.stop();
            }
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err: any) {
      const errName = String(err?.name || '');
      const denied =
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError';
      const notFound = errName === 'NotFoundError' || errName === 'DevicesNotFoundError';
      const inUse = errName === 'NotReadableError' || errName === 'TrackStartError';

      if (denied) {
        setMicPermission('denied');
        setComposerFeedback({
          type: 'error',
          text: 'Microphone access is blocked.',
          detail:
            'Allow Microphone Access in your browser site settings (click the lock or microphone icon in the address bar -> Microphone -> Allow), then tap Retry. You can also type your message below.',
          showMicRetry: true,
        });
      } else if (notFound) {
        setComposerFeedback({
          type: 'error',
          text: 'No microphone was detected on this device.',
          detail: 'Connect or enable a microphone and tap Retry, or type your message below.',
          showMicRetry: true,
        });
      } else if (inUse) {
        setComposerFeedback({
          type: 'error',
          text: 'Your microphone is currently in use by another app or tab.',
          detail: 'Close the other app using the microphone and tap Retry.',
          showMicRetry: true,
        });
      } else {
        setComposerFeedback({
          type: 'error',
          text: 'Could not start microphone recording.',
          detail: 'Check your microphone permissions and tap Retry, or type your message below.',
          showMicRetry: true,
        });
      }
    }
  };

  const stopVoiceRecording = (cancel = false) => {
    cancelRecordingRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.requestData();
      } catch {
        // Some browsers disallow requestData right before stop
      }
      mediaRecorderRef.current.stop();
    } else {
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  const handleWhatsAppPhysical = (prod: Product) => {
    trackStorefrontEvent({
      eventType: 'whatsapp_click',
      entityId: prod.id,
      entityLabel: prod.name,
      category: prod.category,
      page: 'ai-assistant',
    });
    const productUrl = resolveProductPageUrl({ productId: prod.id });
    const msg = [
      'SHOPCART – AI ASSISTANT ORDER ENQUIRY',
      '',
      `Product: ${prod.name}`,
      `Price: ${formatPrice(prod.price)}`,
      `Product Link: ${productUrl}`,
      '',
      'Please confirm availability and ordering details.',
    ].join('\n');
    openWhatsAppUrl(`${SHOPCART_WHATSAPP_BASE_URL}?text=${encodeURIComponent(msg)}`);
  };

  const handleWhatsAppDigital = (item: DigitalProduct) => {
    trackStorefrontEvent({
      eventType: 'whatsapp_click',
      entityId: item.id,
      entityLabel: item.title,
      category: item.categoryName,
      page: 'ai-assistant',
    });
    openWhatsAppUrl(
      buildDigitalWhatsAppOrderUrl({
        productId: item.id,
        title: item.title,
        categoryName: item.categoryName,
        fileFormat: item.fileFormat,
        version: item.version,
        licenseType: item.licenseType,
        price: item.price,
      })
    );
  };

  const isEmpty = messages.length === 0;

  if (workspaceMode === 'builder') {
    return (
      <FullScreenAiBuilder
        activeSection={activeSection}
        initialProjectType={initialBuilderType}
        initialSeedPrompt={initialBuilderSeed}
        onConsumeSeedPrompt={onClearBuilderSeed}
        onSwitchWorkspaceMode={(nextMode) => setWorkspaceMode(nextMode)}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <div
      className={`h-[100dvh] w-full flex overflow-hidden transition-colors duration-200 ${
        isDark ? 'bg-[#0f0f10] text-neutral-100' : 'bg-white text-neutral-900'
      }`}
    >
      {/* DESKTOP SIDEBAR (Strictly hidden on mobile) */}
      <aside
        className={`hidden md:flex md:w-[236px] lg:w-[252px] shrink-0 flex-col border-r transition-colors duration-200 ${
          isDark
            ? 'bg-[#171718] border-neutral-800/90 text-neutral-200'
            : 'bg-[#f8f8f9] border-neutral-200/90 text-neutral-800'
        }`}
      >
        {/* Sidebar Top: Brand + New Chat */}
        <div className="p-3.5 space-y-2.5">
          <div className="flex items-center justify-between px-1.5">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="flex items-center gap-2 text-left group cursor-pointer"
              title="Back to Shopcart"
            >
              <div className="w-7 h-7 rounded-lg bg-[#e58400] text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <span
                className={`text-sm font-bold tracking-tight ${
                  isDark ? 'text-white' : 'text-neutral-950'
                }`}
              >
                Shopcart AI
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleClearChat}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              isDark
                ? 'bg-neutral-900 hover:bg-neutral-800 border-neutral-800 text-neutral-100'
                : 'bg-white hover:bg-neutral-100 border-neutral-200 text-neutral-900 shadow-2xs'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Plus className="w-3.5 h-3.5" />
              <span>New Chat</span>
            </span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                isDark
                  ? 'text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800/70'
                  : 'text-neutral-600 hover:text-neutral-950 hover:bg-neutral-200/60'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Chat</span>
            </button>
          )}

          {activeConversationId && (
            <button
              type="button"
              onClick={() => void handleDeleteSavedConversation(activeConversationId)}
              disabled={isDeletingConversationId === activeConversationId}
              className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                isDark
                  ? 'text-rose-400 hover:bg-rose-950/50'
                  : 'text-rose-600 hover:bg-rose-50'
              }`}
            >
              {isDeletingConversationId === activeConversationId ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>Delete Conversation</span>
            </button>
          )}
        </div>

        {/* Private Saved Conversations (Only for Signed-in Customer) */}
        {isRealSignedInUser && (savedConversations.length > 0 || isLoadingSaved) && (
          <div
            className={`px-3 py-2 border-t max-h-48 overflow-y-auto space-y-0.5 ${
              isDark ? 'border-neutral-800/80' : 'border-neutral-200/80'
            }`}
          >
            <p className="px-2.5 pt-0.5 pb-1 text-[11px] font-medium text-neutral-500 flex items-center justify-between">
              <span>Saved Chats</span>
              {isLoadingSaved && <Loader2 className="w-3 h-3 animate-spin" />}
            </p>
            {savedConversations.map((conv) => {
              const isSelected = activeConversationId === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                    isSelected
                      ? isDark
                        ? 'bg-neutral-800 text-white'
                        : 'bg-neutral-200/80 text-neutral-950'
                      : isDark
                        ? 'text-neutral-300 hover:bg-neutral-800/70'
                        : 'text-neutral-700 hover:bg-neutral-200/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSavedConversation(conv)}
                    className="flex-1 min-w-0 text-left truncate cursor-pointer"
                    title={conv.title}
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSavedConversation(conv.id)}
                    disabled={isDeletingConversationId === conv.id}
                    aria-label={`Delete ${conv.title}`}
                    title="Delete Conversation"
                    className={`p-1 rounded opacity-70 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0 ${
                      isDark ? 'hover:text-rose-400' : 'hover:text-rose-600'
                    }`}
                  >
                    {isDeletingConversationId === conv.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Trash2 className="w-3 h-3" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Storefront Shortcuts */}
        <nav
          aria-label="Shopcart navigation"
          className={`flex-1 overflow-y-auto px-3 py-2 border-t space-y-0.5 ${
            isDark ? 'border-neutral-800/80' : 'border-neutral-200/80'
          }`}
        >
          <p
            className={`px-2.5 pt-1 pb-1.5 text-[11px] font-medium ${
              isDark ? 'text-neutral-500' : 'text-neutral-500'
            }`}
          >
            Shopcart
          </p>
          {[
            { id: 'home' as PageView, label: 'Shop', icon: Home },
            { id: 'digital' as PageView, label: 'Digital Products', icon: Layers },
            { id: 'studio' as PageView, label: 'Shopcart Studio', icon: Sparkles },
            { id: 'categories' as PageView, label: 'Categories', icon: LayoutGrid },
            { id: 'play' as PageView, label: 'Play', icon: Clapperboard },
            { id: 'cart' as PageView, label: 'Cart', icon: ShoppingCart },
            { id: 'account' as PageView, label: 'Account', icon: User },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                isDark
                  ? 'text-neutral-300 hover:text-white hover:bg-neutral-800/70'
                  : 'text-neutral-700 hover:text-neutral-950 hover:bg-neutral-200/60'
              }`}
            >
              <item.icon className="w-4 h-4 shrink-0 opacity-75" />
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Sidebar Bottom Controls: Theme & Voice */}
        <div
          className={`p-3 border-t space-y-1.5 ${
            isDark ? 'border-neutral-800/80' : 'border-neutral-200/80'
          }`}
        >
          <button
            type="button"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              isDark
                ? 'hover:bg-neutral-800 text-neutral-200'
                : 'hover:bg-neutral-200/60 text-neutral-700'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              <span>{isDark ? 'Light Theme' : 'Dark Theme'}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (voiceReplyEnabled) {
                stopActiveAudio();
                setVoiceReplyEnabled(false);
              } else {
                if (aiStatus && !aiStatus.voiceTtsAvailable) {
                  setComposerFeedback({
                    type: 'info',
                    text: 'Voice replies are currently unavailable. Text responses remain fully available.',
                  });
                }
                setVoiceReplyEnabled(true);
              }
            }}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              isDark
                ? 'hover:bg-neutral-800 text-neutral-200'
                : 'hover:bg-neutral-200/60 text-neutral-700'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {voiceReplyEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-500" />
              ) : (
                <VolumeX className="w-4 h-4 opacity-70" />
              )}
              <span>Voice Replies</span>
            </span>
            <span
              className={`text-[11px] font-semibold ${
                voiceReplyEnabled
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-neutral-500'
              }`}
            >
              {voiceReplyEnabled ? 'On' : 'Off'}
            </span>
          </button>
        </div>
      </aside>

      {/* MAIN CHAT COLUMN */}
      <div className="flex-1 min-w-0 flex flex-col h-full pb-[calc(3.9rem+env(safe-area-inset-bottom))] md:pb-0 relative">
        {/* Clean Minimal Top Header (No provider or model metadata) */}
        <header
          className={`h-13 shrink-0 px-3 sm:px-6 border-b flex items-center justify-between gap-2 transition-colors duration-200 ${
            isDark
              ? 'bg-[#0f0f10]/95 border-neutral-800/80'
              : 'bg-white/95 border-neutral-200/80'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() =>
                onNavigate(
                  activeSection === 'studio'
                    ? 'studio'
                    : activeSection === 'digital'
                      ? 'digital'
                      : 'home',
                  { section: activeSection }
                )
              }
              aria-label="Back to Shopcart"
              className={`md:hidden p-2 -ml-1 rounded-lg transition-colors cursor-pointer ${
                isDark
                  ? 'text-neutral-300 hover:bg-neutral-800'
                  : 'text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span
              className={`text-sm sm:text-[15px] font-semibold tracking-tight truncate ${
                isDark ? 'text-white' : 'text-neutral-950'
              }`}
            >
              Shopcart AI
            </span>
            <button
              type="button"
              onClick={() => setWorkspaceMode('builder')}
              className={`ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isDark
                  ? 'border-neutral-700 bg-neutral-900 text-[#F28C28] hover:bg-neutral-800'
                  : 'border-neutral-200 bg-neutral-50 text-[#222222] hover:border-[#F28C28] hover:text-[#F28C28]'
              }`}
            >
              <Sparkles className="w-3 h-3 text-[#F28C28] shrink-0" />
              <span>AI Builder</span>
            </button>
            {messages.length > 0 && saveConsent === 'save' && activeConversationId && (
              <span
                className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-medium ${
                  isDark ? 'text-emerald-400' : 'text-emerald-700'
                }`}
              >
                <ShieldCheck className="w-3 h-3" />
                <span>{isSavingConversation ? 'Saving...' : 'Saved'}</span>
              </span>
            )}
            {messages.length > 0 && saveConsent === 'dont_save' && (
              <span className="hidden sm:inline text-[11px] text-neutral-500">
                Session only
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {isRealSignedInUser && savedConversations.length > 0 && (
              <button
                type="button"
                onClick={() => setShowMobileHistory((v) => !v)}
                title="Saved Conversations"
                aria-label="Saved Conversations"
                className={`md:hidden p-2 rounded-lg transition-colors cursor-pointer ${
                  showMobileHistory
                    ? isDark
                      ? 'bg-neutral-800 text-white'
                      : 'bg-neutral-200 text-neutral-950'
                    : isDark
                      ? 'text-neutral-300 hover:bg-neutral-800'
                      : 'text-neutral-600 hover:bg-neutral-100'
                }`}
              >
                <History className="w-4 h-4" />
              </button>
            )}

            {activeConversationId && (
              <button
                type="button"
                onClick={() => void handleDeleteSavedConversation(activeConversationId)}
                disabled={isDeletingConversationId === activeConversationId}
                title="Delete Conversation"
                aria-label="Delete Conversation"
                className={`p-2 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'text-rose-400 hover:bg-rose-950/50'
                    : 'text-rose-600 hover:bg-rose-50'
                }`}
              >
                {isDeletingConversationId === activeConversationId ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span className="hidden lg:inline">Delete</span>
              </button>
            )}

            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                title="Clear Chat"
                aria-label="Clear Chat"
                className={`p-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isDark
                    ? 'text-neutral-300 hover:bg-neutral-800 hover:text-white'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Clear Chat</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (voiceReplyEnabled) {
                  stopActiveAudio();
                  setVoiceReplyEnabled(false);
                } else {
                  if (aiStatus && !aiStatus.voiceTtsAvailable) {
                    setComposerFeedback({
                      type: 'info',
                      text: 'Voice replies are currently unavailable. Text responses remain fully available.',
                    });
                  }
                  setVoiceReplyEnabled(true);
                }
              }}
              title={voiceReplyEnabled ? 'Turn off voice replies' : 'Turn on voice replies'}
              aria-label={voiceReplyEnabled ? 'Turn off voice replies' : 'Turn on voice replies'}
              className={`md:hidden p-2 rounded-lg transition-colors cursor-pointer ${
                voiceReplyEnabled
                  ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : isDark
                    ? 'text-neutral-300 hover:bg-neutral-800'
                    : 'text-neutral-600 hover:bg-neutral-100'
              }`}
            >
              {voiceReplyEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              title={isDark ? 'Switch to White Theme' : 'Switch to Dark Theme'}
              aria-label={isDark ? 'Switch to White Theme' : 'Switch to Dark Theme'}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                isDark
                  ? 'text-amber-400 hover:bg-neutral-800'
                  : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'
              }`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Mobile Private Saved Conversations Panel */}
        {showMobileHistory && isRealSignedInUser && (
          <div
            className={`md:hidden border-b px-3.5 py-2.5 max-h-56 overflow-y-auto space-y-1 ${
              isDark
                ? 'bg-[#171718] border-neutral-800 text-neutral-200'
                : 'bg-[#f8f8f9] border-neutral-200 text-neutral-800'
            }`}
          >
            <div className="flex items-center justify-between pb-1">
              <span className="text-xs font-semibold">Your Saved Conversations</span>
              <button
                type="button"
                onClick={() => setShowMobileHistory(false)}
                aria-label="Close saved conversations"
                className="p-1 rounded hover:opacity-75 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {savedConversations.map((conv) => (
              <div
                key={conv.id}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs ${
                  activeConversationId === conv.id
                    ? isDark
                      ? 'bg-neutral-800 text-white'
                      : 'bg-neutral-200 text-neutral-950'
                    : isDark
                      ? 'hover:bg-neutral-800/70'
                      : 'hover:bg-neutral-200/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectSavedConversation(conv)}
                  className="flex-1 text-left truncate cursor-pointer"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteSavedConversation(conv.id)}
                  disabled={isDeletingConversationId === conv.id}
                  aria-label={`Delete ${conv.title}`}
                  className="p-1 text-rose-500 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Customer-Friendly Mode Notice (Never exposes provider names or model IDs) */}
        {aiStatus && (!aiStatus.aiConfigured || aiStatus.aiAvailable === false) && (
          <div
            className={`px-3.5 sm:px-6 py-2 border-b text-xs flex items-start gap-2 ${
              isDark
                ? 'bg-amber-950/35 border-amber-900/50 text-amber-200'
                : 'bg-amber-50/80 border-amber-200/80 text-amber-950'
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5 text-[#e58400] shrink-0 mt-0.5" />
            <p className="leading-snug">
              Shopcart AI is currently in catalogue search mode. You can still search products, compare items, and order on WhatsApp.
            </p>
          </div>
        )}

        {/* Messages / Empty Greeting Viewport */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-6">
          {isEmpty ? (
            <div className="h-full max-w-2xl mx-auto flex flex-col items-center justify-center py-8 text-center">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center mb-4 ${
                  isDark
                    ? 'bg-neutral-900 border border-neutral-800 text-[#f59e0b]'
                    : 'bg-neutral-100 border border-neutral-200/80 text-[#e58400]'
                }`}
              >
                <Sparkles className="w-5 h-5" />
              </div>
              <h1
                className={`text-2xl sm:text-3xl font-semibold tracking-tight text-balance ${
                  isDark ? 'text-white' : 'text-neutral-950'
                }`}
              >
                How can I help you today?
              </h1>
              <p
                className={`text-sm mt-2 max-w-md ${
                  isDark ? 'text-neutral-400' : 'text-neutral-500'
                }`}
              >
                Ask anything in English or Malayalam, or search Shopcart physical and digital products.
              </p>

              <div className="mt-7 w-full grid grid-cols-1 sm:grid-cols-2 gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSend(prompt)}
                    className={`text-left px-3.5 py-2.5 rounded-2xl border text-[13px] leading-snug transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-neutral-900/70 hover:bg-neutral-800 border-neutral-800 text-neutral-200'
                        : 'bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-700 hover:text-neutral-950'
                    }`}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto py-5 sm:py-7 space-y-6">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isPlaying = playingMessageId === msg.id;
                const isPaused = pausedMessageId === msg.id;
                const isAudioLoading = loadingAudioMsgId === msg.id;
                const hasProducts =
                  (msg.products && msg.products.length > 0) ||
                  (msg.digitalProducts && msg.digitalProducts.length > 0);

                if (isUser) {
                  const isBeingEdited = editingMessageId === msg.id;
                  return (
                    <div key={msg.id} className="flex flex-col items-end gap-1 group">
                      <div
                        className={`max-w-[85%] sm:max-w-[75%] rounded-3xl px-4 py-2.5 text-[14.5px] sm:text-[15px] leading-relaxed whitespace-pre-wrap break-words transition-all ${
                          isBeingEdited
                            ? isDark
                              ? 'bg-neutral-800 text-neutral-100 ring-1 ring-emerald-500/70'
                              : 'bg-emerald-50 text-neutral-950 ring-1 ring-emerald-400'
                            : isDark
                              ? 'bg-neutral-800 text-neutral-100'
                              : 'bg-[#f4f4f5] text-neutral-950'
                        }`}
                      >
                        {msg.text}
                      </div>
                      {!msg.imagePreviewName && (
                        <div className="flex items-center gap-2 px-1 text-[11px] text-neutral-500">
                          <span className="tabular-nums">{msg.timestamp}</span>
                          <button
                            type="button"
                            onClick={() => handleStartEditMessage(msg)}
                            disabled={isSending}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer disabled:opacity-40 ${
                              isDark
                                ? 'hover:bg-neutral-800 hover:text-neutral-200'
                                : 'hover:bg-neutral-100 hover:text-neutral-900'
                            }`}
                            title="Edit message"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        isDark
                          ? 'bg-neutral-800 text-amber-400 border border-neutral-700'
                          : 'bg-neutral-100 text-[#e58400] border border-neutral-200'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>

                    <div className="flex-1 min-w-0 space-y-3">
                      <div className={isDark ? 'text-neutral-100' : 'text-neutral-900'}>
                        <MarkdownMessage content={msg.text} isDark={isDark} />
                      </div>

                      {/* Comparison Table (Only when comparing real products) */}
                      {msg.comparisonRows && msg.comparisonRows.length >= 2 && (
                        <div
                          className={`rounded-2xl border overflow-hidden ${
                            isDark
                              ? 'border-neutral-800 bg-neutral-900/60'
                              : 'border-neutral-200 bg-white'
                          }`}
                        >
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left">
                              <thead
                                className={
                                  isDark
                                    ? 'bg-neutral-900 text-neutral-400 border-b border-neutral-800'
                                    : 'bg-neutral-50 text-neutral-600 border-b border-neutral-200'
                                }
                              >
                                <tr>
                                  <th className="py-2.5 px-3 font-semibold">Product</th>
                                  <th className="py-2.5 px-3 font-semibold">Price</th>
                                  <th className="py-2.5 px-3 font-semibold">Status</th>
                                  <th className="py-2.5 px-3 font-semibold">Rating</th>
                                </tr>
                              </thead>
                              <tbody
                                className={
                                  isDark
                                    ? 'divide-y divide-neutral-800'
                                    : 'divide-y divide-neutral-100'
                                }
                              >
                                {msg.comparisonRows.map((row) => (
                                  <tr key={row.id}>
                                    <td className="py-2.5 px-3 font-medium">
                                      <button
                                        type="button"
                                        onClick={() => onNavigate('product', { productId: row.id })}
                                        className="text-left hover:underline cursor-pointer"
                                      >
                                        {row.name}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 font-semibold tabular-nums whitespace-nowrap">
                                      {formatPrice(row.price)}
                                    </td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                      <span
                                        className={
                                          row.inStock
                                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                            : 'text-rose-600 dark:text-rose-400 font-medium'
                                        }
                                      >
                                        {row.inStock ? 'In Stock' : 'Out of Stock'}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                                      {row.rating > 0 ? `${row.rating.toFixed(1)} / 5` : '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Relevant Shopcart Product Cards (Rendered ONLY when products match) */}
                      {hasProducts && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
                          {msg.products?.map((prod) => (
                            <div
                              key={prod.id}
                              className={`rounded-2xl border p-3 flex items-center gap-3 transition-colors ${
                                isDark
                                  ? 'bg-neutral-900/70 border-neutral-800 hover:border-neutral-700'
                                  : 'bg-white border-neutral-200 hover:border-neutral-300'
                              }`}
                            >
                              <div
                                onClick={() => onNavigate('product', { productId: prod.id })}
                                className={`w-16 h-16 rounded-xl overflow-hidden shrink-0 cursor-pointer border ${
                                  isDark
                                    ? 'bg-neutral-800 border-neutral-700'
                                    : 'bg-neutral-50 border-neutral-200'
                                }`}
                              >
                                <ProductImage product={prod} size="sm" showBadge={false} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p
                                  onClick={() => onNavigate('product', { productId: prod.id })}
                                  className={`text-xs font-semibold line-clamp-1 cursor-pointer hover:underline ${
                                    isDark ? 'text-white' : 'text-neutral-950'
                                  }`}
                                >
                                  {prod.name}
                                </p>
                                <p
                                  className={`text-[11px] truncate mt-0.5 ${
                                    isDark ? 'text-neutral-400' : 'text-neutral-500'
                                  }`}
                                >
                                  {prod.category} ·{' '}
                                  <span
                                    className={
                                      prod.inStock
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-rose-500'
                                    }
                                  >
                                    {prod.inStock ? 'In Stock' : 'Out of Stock'}
                                  </span>
                                </p>
                                <div className="flex items-baseline gap-1.5 mt-1 tabular-nums">
                                  <span
                                    className={`text-xs font-bold ${
                                      isDark ? 'text-white' : 'text-neutral-950'
                                    }`}
                                  >
                                    {formatPrice(prod.price)}
                                  </span>
                                  {prod.originalPrice > prod.price && (
                                    <span className="text-[10px] text-neutral-400 line-through">
                                      {formatPrice(prod.originalPrice)}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onNavigate('product', { productId: prod.id })}
                                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                      isDark
                                        ? 'border-neutral-700 hover:bg-neutral-800 text-neutral-200'
                                        : 'border-neutral-200 hover:bg-neutral-100 text-neutral-800'
                                    }`}
                                  >
                                    <ShoppingBag className="w-3 h-3" />
                                    <span>View Product</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleWhatsAppPhysical(prod)}
                                    className="px-2.5 py-1 rounded-lg bg-[#e58400] hover:bg-[#c76f00] text-[11px] font-semibold text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    <span>WhatsApp</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}

                          {msg.digitalProducts?.map((item) => {
                            const validPurchaseUrl = getValidExternalUrl(item.purchaseUrl);
                            return (
                              <div
                                key={item.id}
                                className={`rounded-2xl border p-3 flex items-center gap-3 transition-colors ${
                                  isDark
                                    ? 'bg-neutral-900/70 border-neutral-800 hover:border-neutral-700'
                                    : 'bg-white border-neutral-200 hover:border-neutral-300'
                                }`}
                              >
                                <img
                                  src={item.coverImage}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  onClick={() =>
                                    onNavigate('digital-product', { digitalProductId: item.id })
                                  }
                                  className="w-16 h-16 rounded-xl object-cover shrink-0 bg-neutral-900 cursor-pointer"
                                />
                                <div className="flex-1 min-w-0">
                                  <p
                                    onClick={() =>
                                      onNavigate('digital-product', { digitalProductId: item.id })
                                    }
                                    className={`text-xs font-semibold line-clamp-1 cursor-pointer hover:underline ${
                                      isDark ? 'text-white' : 'text-neutral-950'
                                    }`}
                                  >
                                    {item.title}
                                  </p>
                                  <p
                                    className={`text-[11px] truncate mt-0.5 ${
                                      isDark ? 'text-neutral-400' : 'text-neutral-500'
                                    }`}
                                  >
                                    Digital · {item.fileFormat}
                                  </p>
                                  <p
                                    className={`text-xs font-bold mt-1 tabular-nums ${
                                      isDark ? 'text-white' : 'text-neutral-950'
                                    }`}
                                  >
                                    {formatPrice(item.price)}
                                  </p>
                                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onNavigate('digital-product', { digitalProductId: item.id })
                                      }
                                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                        isDark
                                          ? 'border-neutral-700 hover:bg-neutral-800 text-neutral-200'
                                          : 'border-neutral-200 hover:bg-neutral-100 text-neutral-800'
                                      }`}
                                    >
                                      <Layers className="w-3 h-3" />
                                      <span>View Product</span>
                                    </button>
                                    {validPurchaseUrl ? (
                                      <button
                                        type="button"
                                        onClick={() => openExternalSafely(validPurchaseUrl)}
                                        className="px-2.5 py-1 rounded-lg bg-[#e58400] hover:bg-[#c76f00] text-[11px] font-semibold text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                                      >
                                        <ExternalLink className="w-3 h-3" />
                                        <span>Purchase</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleWhatsAppDigital(item)}
                                        className="px-2.5 py-1 rounded-lg bg-[#e58400] hover:bg-[#c76f00] text-[11px] font-semibold text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                                      >
                                        <MessageCircle className="w-3 h-3" />
                                        <span>WhatsApp</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Support Navigation Links */}
                      {msg.supportLinks && msg.supportLinks.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {msg.supportLinks.map((link) => (
                            <button
                              key={link.label}
                              type="button"
                              onClick={() => onNavigate(link.page as PageView)}
                              className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                isDark
                                  ? 'bg-neutral-900 hover:bg-neutral-800 border-neutral-800 text-neutral-200'
                                  : 'bg-neutral-50 hover:bg-neutral-100 border-neutral-200 text-neutral-800'
                              }`}
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>{link.label}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Quiet Action Bar + Unboxed Source Metadata */}
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] ${
                          isDark ? 'text-neutral-500' : 'text-neutral-500'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleCopyText(msg.id, msg.text)}
                            className={`px-2 py-1 rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer ${
                              isDark
                                ? 'hover:bg-neutral-800 hover:text-neutral-200'
                                : 'hover:bg-neutral-100 hover:text-neutral-900'
                            }`}
                            title="Copy response"
                          >
                            {copiedMsgId === msg.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedMsgId === msg.id ? 'Copied' : 'Copy'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handlePlayPauseAudio(msg.id, msg.text, false)}
                            disabled={isAudioLoading}
                            className={`px-2 py-1 rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                              isPlaying
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : isDark
                                  ? 'hover:bg-neutral-800 hover:text-neutral-200'
                                  : 'hover:bg-neutral-100 hover:text-neutral-900'
                            }`}
                            title={isPlaying ? 'Pause voice' : isPaused ? 'Resume voice' : 'Listen'}
                          >
                            {isAudioLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isPlaying ? (
                              <Pause className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isAudioLoading
                                ? 'Loading'
                                : isPlaying
                                  ? 'Pause'
                                  : isPaused
                                    ? 'Resume'
                                    : 'Listen'}
                            </span>
                          </button>

                          {(isPlaying || isPaused || audioUrlCacheRef.current.has(msg.id)) && (
                            <button
                              type="button"
                              onClick={() => void handlePlayPauseAudio(msg.id, msg.text, true)}
                              disabled={isAudioLoading}
                              className={`p-1 rounded-md transition-colors cursor-pointer ${
                                isDark
                                  ? 'hover:bg-neutral-800 hover:text-neutral-200'
                                  : 'hover:bg-neutral-100 hover:text-neutral-900'
                              }`}
                              title="Replay audio"
                              aria-label="Replay audio"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span>Shopcart AI</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{msg.timestamp}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Minimal Typing Indicator */}
              {isSending && (
                <div className="flex items-start gap-3">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                      isDark
                        ? 'bg-neutral-800 text-amber-400 border border-neutral-700'
                        : 'bg-neutral-100 text-[#e58400] border border-neutral-200'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex items-center gap-1.5 py-2.5">
                    <span
                      className={`w-2 h-2 rounded-full animate-bounce [animation-delay:-0.2s] ${
                        isDark ? 'bg-neutral-500' : 'bg-neutral-400'
                      }`}
                    />
                    <span
                      className={`w-2 h-2 rounded-full animate-bounce [animation-delay:-0.1s] ${
                        isDark ? 'bg-neutral-500' : 'bg-neutral-400'
                      }`}
                    />
                    <span
                      className={`w-2 h-2 rounded-full animate-bounce ${
                        isDark ? 'bg-neutral-500' : 'bg-neutral-400'
                      }`}
                    />
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* COMPACT CURVED MESSAGE COMPOSER + PRIVACY CONSENT */}
        <div className="shrink-0 px-3 sm:px-6 pt-2 pb-2.5 sm:pb-4">
          <div className="max-w-3xl mx-auto space-y-1.5">
            {/* Explicit Conversation Saving Consent Prompt */}
            {messages.length >= 2 && !isSending && saveConsent === 'undecided' && (
              <div
                className={`px-3.5 py-2.5 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  isDark
                    ? 'bg-[#171718] border-neutral-800 text-neutral-200'
                    : 'bg-[#f8f9fa] border-neutral-200 text-neutral-800'
                }`}
              >
                <div className="flex items-start sm:items-center gap-2 min-w-0">
                  <Bookmark className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
                  <span className="font-medium leading-snug">
                    Would you like to save this conversation?
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleConsentYesSave()}
                    disabled={isSavingConversation}
                    className="px-3 py-1.5 rounded-xl bg-[#00482b] hover:bg-[#003a22] text-white text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isSavingConversation ? 'Saving...' : 'Yes, Save'}
                  </button>
                  <button
                    type="button"
                    onClick={handleConsentDontSave}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-medium transition-colors cursor-pointer ${
                      isDark
                        ? 'border-neutral-700 text-neutral-300 hover:bg-neutral-800'
                        : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'
                    }`}
                  >
                    No, Don&apos;t Save
                  </button>
                </div>
              </div>
            )}

            {/* Save Feedback / Sign-in Required Prompt */}
            {saveFeedback && (
              <div
                className={`px-3.5 py-2 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                  saveFeedback.type === 'error'
                    ? isDark
                      ? 'bg-rose-950/40 border-rose-900/60 text-rose-300'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                    : isDark
                      ? 'bg-neutral-900 border-neutral-800 text-neutral-200'
                      : 'bg-neutral-100 border-neutral-200 text-neutral-800'
                }`}
              >
                <span className="leading-snug flex-1 min-w-[180px]">{saveFeedback.text}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {saveFeedback.type === 'auth' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('account')}
                      className="px-2.5 py-1 rounded-lg bg-[#00482b] hover:bg-[#003a22] text-white font-semibold cursor-pointer"
                    >
                      Sign In
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSaveFeedback(null)}
                    aria-label="Dismiss save notice"
                    className="p-0.5 hover:opacity-75 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Editing Message Banner */}
            {editingMessageId && (
              <div
                className={`px-3 py-1.5 rounded-xl border text-[11px] flex items-center justify-between gap-2 ${
                  isDark
                    ? 'bg-emerald-950/35 border-emerald-900/60 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Pencil className="w-3 h-3" />
                  <span>Editing your message — update below and tap Send.</span>
                </span>
                <button
                  type="button"
                  onClick={handleCancelEditMessage}
                  className="px-2 py-0.5 rounded-md font-semibold hover:underline cursor-pointer shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Voice Transcription Draft Review Notice */}
            {transcribedDraftBanner && !editingMessageId && (
              <div
                className={`px-3 py-1.5 rounded-xl border text-[11px] flex items-center justify-between gap-2 ${
                  isDark
                    ? 'bg-emerald-950/40 border-emerald-900/60 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <span className="leading-snug">
                  Voice transcribed — edit your message below, then tap Send.
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setInput('');
                      setTranscribedDraftBanner(false);
                    }}
                    className="font-semibold hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setTranscribedDraftBanner(false)}
                    aria-label="Dismiss notice"
                    className="p-0.5 hover:opacity-75 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Inline Voice / Microphone Permission / Attachment Feedback */}
            {composerFeedback && (
              <div
                className={`px-3.5 py-2.5 rounded-2xl border text-[11.5px] flex items-start justify-between gap-2.5 ${
                  composerFeedback.type === 'error'
                    ? isDark
                      ? 'bg-rose-950/40 border-rose-900/60 text-rose-200'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                    : isDark
                      ? 'bg-neutral-900 border-neutral-800 text-neutral-300'
                      : 'bg-neutral-100 border-neutral-200 text-neutral-700'
                }`}
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <p className="font-semibold leading-snug">{composerFeedback.text}</p>
                  {composerFeedback.detail && (
                    <p className="leading-snug opacity-90">{composerFeedback.detail}</p>
                  )}
                  {composerFeedback.showMicRetry && (
                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void startVoiceRecording()}
                        className="px-2.5 py-1 rounded-lg bg-[#00482b] hover:bg-[#003a22] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Retry Microphone</span>
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setComposerFeedback(null)}
                  aria-label="Dismiss message"
                  className="p-0.5 hover:opacity-75 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Active Recording Strip */}
            {isRecording && (
              <div
                className={`px-3.5 py-2 rounded-2xl border flex items-center justify-between gap-2 text-xs ${
                  isDark
                    ? 'bg-rose-950/40 border-rose-900/60 text-rose-200'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <span className="font-medium tabular-nums">
                  Recording voice · 0:{String(recordingSeconds).padStart(2, '0')}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stopVoiceRecording(true)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium hover:underline cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => stopVoiceRecording(false)}
                    className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Transcribe</span>
                  </button>
                </div>
              </div>
            )}

            {/* Compact Curved Message Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className={`flex items-end gap-1.5 rounded-[26px] border px-2 py-1.5 transition-colors duration-200 ${
                editingMessageId
                  ? isDark
                    ? 'bg-[#1a1a1c] border-emerald-600/70'
                    : 'bg-white border-emerald-400 shadow-xs'
                  : isDark
                    ? 'bg-[#1a1a1c] border-neutral-800 focus-within:border-neutral-600'
                    : 'bg-[#f4f4f5] border-neutral-200/90 focus-within:bg-white focus-within:border-neutral-300 shadow-xs'
              }`}
            >
              {/* Hidden image attachment input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImageAttachment}
                className="hidden"
              />

              {/* Compact Attachment Button */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSending || isUploadingImage || Boolean(editingMessageId)}
                title="Attach product photo for visual search"
                aria-label="Attach photo"
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-45 ${
                  isDark
                    ? 'text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800'
                    : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                {isUploadingImage ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Paperclip className="w-4 h-4" />
                )}
              </button>

              {/* Auto-Expanding Compact Input */}
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  } else if (e.key === 'Escape' && editingMessageId) {
                    handleCancelEditMessage();
                  }
                }}
                placeholder={
                  editingMessageId ? 'Edit your message...' : 'Message Shopcart AI...'
                }
                aria-label={editingMessageId ? 'Edit your message' : 'Message Shopcart AI'}
                className={`flex-1 min-w-0 bg-transparent border-0 resize-none py-2 px-1 text-[14px] sm:text-[14.5px] leading-snug max-h-[120px] focus:outline-none ${
                  isDark
                    ? 'text-neutral-100 placeholder:text-neutral-500'
                    : 'text-neutral-900 placeholder:text-neutral-500'
                }`}
              />

              {/* Compact Microphone Button */}
              <button
                type="button"
                onClick={() => (isRecording ? stopVoiceRecording(false) : void startVoiceRecording())}
                disabled={isTranscribing || isSending}
                title={
                  isRecording
                    ? 'Stop and transcribe'
                    : micPermission === 'denied'
                      ? 'Microphone blocked — tap for Allow instructions & Retry'
                      : 'Voice input'
                }
                aria-label={isRecording ? 'Stop recording' : 'Start voice input'}
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-45 ${
                  isRecording
                    ? 'bg-rose-600 text-white'
                    : micPermission === 'denied'
                      ? isDark
                        ? 'text-rose-400 hover:bg-neutral-800'
                        : 'text-rose-600 hover:bg-rose-100/70'
                      : isDark
                        ? 'text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800'
                        : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                {isTranscribing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isRecording ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : micPermission === 'denied' ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>

              {/* Compact Circular Send Button */}
              <button
                type="submit"
                disabled={isSending || !input.trim()}
                title={editingMessageId ? 'Save edit and send' : 'Send message'}
                aria-label={editingMessageId ? 'Save edit and send' : 'Send message'}
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:opacity-35 ${
                  editingMessageId
                    ? 'bg-[#00482b] hover:bg-[#003a22] text-white'
                    : isDark
                      ? 'bg-white hover:bg-neutral-200 text-neutral-950'
                      : 'bg-neutral-950 hover:bg-neutral-800 text-white'
                }`}
              >
                <ArrowUp className="w-4 h-4" strokeWidth={2.4} />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
