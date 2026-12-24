import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileArchive,
  Globe,
  History,
  Info,
  Layers,
  Loader2,
  Maximize2,
  MessageCircle,
  MessageSquare,
  Minimize2,
  Monitor,
  Plus,
  RefreshCw,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Undo2,
  Redo2,
  X,
} from 'lucide-react';
import type {
  AiWorkspaceMode,
  GeneratedProjectBundle,
  PageView,
  StorefrontSection,
  StudioBuilderChatMessage,
  StudioBuilderProjectType,
} from '../../types';
import { sendStudioBuilderChat } from '../../services/studioService';
import {
  buildSandboxedPreviewHtml,
  downloadProjectAsZip,
  downloadStandaloneHtml,
} from '../../utils/studioSandbox';
import { buildStudioWhatsAppUrl, openWhatsAppUrl } from '../../utils/whatsapp';
import { MarkdownMessage } from '../ai/MarkdownMessage';
import { useToast } from '../../context/ToastContext';

interface FullScreenAiBuilderProps {
  activeSection?: StorefrontSection;
  initialProjectType?: StudioBuilderProjectType;
  initialSeedPrompt?: string;
  onConsumeSeedPrompt?: () => void;
  onSwitchWorkspaceMode: (mode: AiWorkspaceMode) => void;
  onNavigate: (
    page: PageView,
    params?: { section?: StorefrontSection }
  ) => void;
}

const WELCOME_MESSAGE =
  'Welcome to Shopcart AI Builder! Tell me what you want to create. I can help you build a website or application step by step.';

const PROJECT_TYPE_OPTIONS: Array<{
  id: StudioBuilderProjectType;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  placeholder: string;
  starters: string[];
}> = [
  {
    id: 'website',
    label: 'Create a Website',
    shortLabel: 'Website',
    icon: Globe,
    placeholder:
      'Describe your website idea (e.g., "Build a modern bakery website with menu filter, gallery, and WhatsApp order form")...',
    starters: [
      'Build a modern minimalist coffee shop website with interactive menu categories and table booking form',
      'Create a responsive digital marketing agency website with services, process steps, and inquiry form',
      'Design a clean personal portfolio website for a full-stack developer with filterable project cards',
    ],
  },
  {
    id: 'web_app',
    label: 'Create a Web App',
    shortLabel: 'Web App',
    icon: Layers,
    placeholder:
      'Describe your web app idea (e.g., "Build an invoice generator web app with line items, GST total, and print view")...',
    starters: [
      'Build a clean expense tracker web app with categories, monthly budget bar, and interactive transaction list',
      'Create a clinic appointment booking web app with doctor selection, date slots, and instant booking summary',
      'Build a task & sprint board web app with To Do, In Progress, and Done columns and task creation',
    ],
  },
  {
    id: 'android_app',
    label: 'Create an Android App',
    shortLabel: 'Android App',
    icon: Smartphone,
    placeholder:
      'Describe your Android app idea (e.g., "Build a daily habit tracker Android app with streak counter and bottom navigation")...',
    starters: [
      'Build a daily fitness & water intake Android app with interactive check-ins and bottom navigation tabs',
      'Create a local grocery delivery Android app prototype with category chips, product list, and cart screen',
      'Build a salon appointment Android app with service picker, time slots, and booking confirmation screen',
    ],
  },
];

const SAVED_PROJECTS_STORAGE_KEY = 'shopcart_ai_builder_projects_v1';

const GENERATION_STAGES = [
  'Analyzing your idea & layout structure...',
  'Writing clean responsive HTML, CSS & JS...',
  'Preparing your isolated live preview...',
];

const QUICK_EDIT_CHIPS = [
  { label: 'Dark mode theme', prompt: 'Convert the design to a sleek dark mode theme with orange accents while keeping all sections intact.' },
  { label: 'Add WhatsApp button', prompt: 'Add a clear floating or section WhatsApp order button linking to https://wa.me/918547515968 with a prefilled inquiry message.' },
  { label: 'Malayalam labels', prompt: 'Translate the main visible headings, navigation, and button labels into natural Malayalam while keeping the layout clean.' },
  { label: 'Add contact form', prompt: 'Add a clean contact / inquiry form with instant on-page confirmation (without using alert()).' },
];

interface SavedBuilderProject {
  id: string;
  project: GeneratedProjectBundle;
  messages: StudioBuilderChatMessage[];
  updatedAt: string;
}

function loadSavedProjects(): SavedBuilderProject[] {
  try {
    const raw = window.localStorage.getItem(SAVED_PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && item.id && item.project && typeof item.project.html === 'string')
      .slice(0, 12);
  } catch {
    return [];
  }
}

function persistSavedProjects(items: SavedBuilderProject[]) {
  try {
    window.localStorage.setItem(SAVED_PROJECTS_STORAGE_KEY, JSON.stringify(items.slice(0, 12)));
  } catch {
    // Ignore storage quota errors silently
  }
}

type PreviewViewport = 'desktop' | 'tablet' | 'mobile';
type CodeTab = 'preview' | 'html' | 'css' | 'js' | 'android';

export const FullScreenAiBuilder: React.FC<FullScreenAiBuilderProps> = ({
  activeSection = 'studio',
  initialProjectType = 'website',
  initialSeedPrompt = '',
  onConsumeSeedPrompt,
  onSwitchWorkspaceMode,
  onNavigate,
}) => {
  const { showToast } = useToast();
  const [projectType, setProjectType] = useState<StudioBuilderProjectType>(initialProjectType);
  const [messages, setMessages] = useState<StudioBuilderChatMessage[]>([
    {
      id: 'welcome-msg',
      role: 'assistant',
      content: WELCOME_MESSAGE,
      stage: 'welcome',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<GeneratedProjectBundle | null>(null);
  const [codeTab, setCodeTab] = useState<CodeTab>('preview');
  const [viewport, setViewport] = useState<PreviewViewport>(
    initialProjectType === 'android_app' ? 'mobile' : 'desktop'
  );
  const [mobilePane, setMobilePane] = useState<'chat' | 'workspace'>('chat');
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [savedProjects, setSavedProjects] = useState<SavedBuilderProject[]>(() => loadSavedProjects());
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => `proj-${Date.now()}`);
  const [versionHistory, setVersionHistory] = useState<GeneratedProjectBundle[]>([]);
  const [versionIndex, setVersionIndex] = useState<number>(-1);
  const [generationStageIdx, setGenerationStageIdx] = useState(0);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const seedHandledRef = useRef<string>('');
  const abortControllerRef = useRef<AbortController | null>(null);

  const activeTypeConfig = useMemo(
    () => PROJECT_TYPE_OPTIONS.find((o) => o.id === projectType) || PROJECT_TYPE_OPTIONS[0],
    [projectType]
  );

  // Sync initialProjectType changes
  useEffect(() => {
    setProjectType(initialProjectType);
    setViewport(initialProjectType === 'android_app' ? 'mobile' : 'desktop');
  }, [initialProjectType]);

  // Auto-scroll conversation
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isGenerating]);

  // Cycle phased status messages while generating
  useEffect(() => {
    if (!isGenerating) {
      setGenerationStageIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setGenerationStageIdx((idx) => (idx + 1) % GENERATION_STAGES.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [isGenerating]);

  // Cleanup any in-flight request on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Auto-resize composer
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  // Pre-fill composer if arriving from "Create Similar Website" or service brief
  useEffect(() => {
    const trimmed = initialSeedPrompt.trim();
    if (trimmed && seedHandledRef.current !== trimmed) {
      seedHandledRef.current = trimmed;
      setInput(trimmed);
      onConsumeSeedPrompt?.();
      window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 80);
    }
  }, [initialSeedPrompt, onConsumeSeedPrompt]);

  const sandboxedPreviewDoc = useMemo(() => {
    if (!activeProject) return '';
    return buildSandboxedPreviewHtml({
      title: activeProject.projectTitle,
      html: activeProject.html,
      css: activeProject.css,
      js: activeProject.js,
    });
  }, [activeProject]);

  const handleBackNavigation = () => {
    if (activeSection === 'studio') {
      onNavigate('studio', { section: 'studio' });
    } else if (activeSection === 'digital') {
      onNavigate('digital', { section: 'digital' });
    } else {
      onNavigate('home', { section: 'shop' });
    }
  };

  const handleNewChat = () => {
    abortControllerRef.current?.abort();
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        content: WELCOME_MESSAGE,
        stage: 'welcome',
        timestamp: new Date().toISOString(),
      },
    ]);
    setInput('');
    setActiveProject(null);
    setActiveSessionId(`proj-${Date.now()}`);
    setVersionHistory([]);
    setVersionIndex(-1);
    setErrorBanner(null);
    setCodeTab('preview');
    setMobilePane('chat');
    setIsFullscreenPreview(false);
    setShowHistoryDrawer(false);
    seedHandledRef.current = '';
  };

  const handleOpenSavedProject = (saved: SavedBuilderProject) => {
    abortControllerRef.current?.abort();
    setActiveSessionId(saved.id);
    setProjectType(saved.project.projectType);
    setActiveProject(saved.project);
    setMessages(
      saved.messages.length > 0
        ? saved.messages
        : [
            {
              id: `welcome-${Date.now()}`,
              role: 'assistant',
              content: WELCOME_MESSAGE,
              stage: 'welcome',
              timestamp: saved.updatedAt,
            },
          ]
    );
    setVersionHistory([saved.project]);
    setVersionIndex(0);
    setCodeTab('preview');
    setViewport(saved.project.projectType === 'android_app' ? 'mobile' : 'desktop');
    setErrorBanner(null);
    setShowHistoryDrawer(false);
    setMobilePane('workspace');
    showToast(`Opened "${saved.project.projectTitle}".`, 'success');
  };

  const handleDeleteSavedProject = (id: string) => {
    setSavedProjects((prev) => {
      const next = prev.filter((item) => item.id !== id);
      persistSavedProjects(next);
      return next;
    });
    showToast('Removed saved project.', 'success');
  };

  const handleStepVersion = (delta: -1 | 1) => {
    const nextIdx = versionIndex + delta;
    if (nextIdx < 0 || nextIdx >= versionHistory.length) return;
    setVersionIndex(nextIdx);
    setActiveProject(versionHistory[nextIdx]);
    setCodeTab('preview');
  };

  const handleCancelGeneration = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
  };

  const handleSelectProjectType = (nextType: StudioBuilderProjectType) => {
    setProjectType(nextType);
    setViewport(nextType === 'android_app' ? 'mobile' : 'desktop');
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast('Copied response to clipboard.', 'success');
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast('Unable to copy automatically.', 'error');
    }
  };

  const handleCopyActiveCode = async () => {
    if (!activeProject) return;
    const text =
      codeTab === 'css'
        ? activeProject.css
        : codeTab === 'js'
          ? activeProject.js
          : codeTab === 'android'
            ? activeProject.androidStarterCode || ''
            : sandboxedPreviewDoc;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      showToast('Copied source code to clipboard.', 'success');
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      showToast('Unable to copy code automatically.', 'error');
    }
  };

  const sendMessage = async (overrideText?: string, forceGenerate = false) => {
    const textToSend = (overrideText ?? input).trim();
    if ((!textToSend && !forceGenerate) || isGenerating) return;

    const effectiveText =
      textToSend ||
      `Generate the complete ${activeTypeConfig.shortLabel.toLowerCase()} code now based on our conversation.`;

    const userMsg: StudioBuilderChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: effectiveText,
      timestamp: new Date().toISOString(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setErrorBanner(null);
    setIsGenerating(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const apiMessages = nextMessages
        .filter((m) => m.stage !== 'welcome' && m.stage !== 'error')
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await sendStudioBuilderChat({
        projectType,
        messages: apiMessages,
        currentProject: activeProject,
        forceGenerate,
        signal: controller.signal,
      });

      if (!res.success) {
        if (res.error === 'Cancelled') {
          showToast('Generation cancelled.', 'info');
          return;
        }
        setErrorBanner(res.reply);
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: res.reply,
            stage: 'error',
            timestamp: new Date().toISOString(),
          },
        ]);
        return;
      }

      const assistantMsg: StudioBuilderChatMessage = {
        id: `asst-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        stage: res.stage,
        suggestedQuestions: res.suggestedQuestions,
        projectSnapshot: res.project,
        provider: res.provider,
        model: res.model,
        timestamp: new Date().toISOString(),
      };

      const updatedMessages = [...nextMessages, assistantMsg];
      setMessages(updatedMessages);

      if (res.project) {
        const nextProject = res.project;
        setActiveProject(nextProject);
        setCodeTab('preview');
        setVersionHistory((prev) => {
          const base = prev.slice(0, versionIndex + 1);
          const next = [...base, nextProject].slice(-10);
          setVersionIndex(next.length - 1);
          return next;
        });
        if (nextProject.projectType === 'android_app') {
          setViewport('mobile');
        }
        // Save to localStorage history so refreshes never lose work
        setSavedProjects((prev) => {
          const entry: SavedBuilderProject = {
            id: activeSessionId,
            project: nextProject,
            messages: updatedMessages.slice(-24),
            updatedAt: new Date().toISOString(),
          };
          const filtered = prev.filter((item) => item.id !== activeSessionId);
          const next = [entry, ...filtered].slice(0, 12);
          persistSavedProjects(next);
          return next;
        });
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsGenerating(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const handleBuildWithTeam = () => {
    openWhatsAppUrl(
      buildStudioWhatsAppUrl({
        projectType:
          projectType === 'android_app'
            ? 'App Development'
            : projectType === 'web_app'
              ? 'App Development'
              : 'Website Development',
        projectIdea: activeProject
          ? `${activeProject.projectTitle}: ${activeProject.summary}`
          : undefined,
      })
    );
  };

  const hasUserMessages = messages.some((m) => m.role === 'user');
  const activeCodeText = activeProject
    ? codeTab === 'html'
      ? activeProject.html
      : codeTab === 'css'
        ? activeProject.css
        : codeTab === 'js'
          ? activeProject.js
          : codeTab === 'android'
            ? activeProject.androidStarterCode || '// No Android starter code generated yet.'
            : ''
    : '';

  return (
    <div className="h-[100dvh] w-full bg-[#FFFFFF] text-[#222222] flex flex-col overflow-hidden pb-[calc(3.9rem+env(safe-area-inset-bottom))] md:pb-0">
      {/* FULL-SCREEN TOP HEADER */}
      <header className="h-14 shrink-0 border-b border-neutral-200 bg-[#FFFFFF] px-3 sm:px-5 flex items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={handleBackNavigation}
            aria-label="Back to storefront"
            className="p-2 -ml-1 rounded-xl text-neutral-600 hover:text-[#222222] hover:bg-neutral-100 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#F28C28] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <span className="text-sm sm:text-[15px] font-extrabold tracking-tight text-[#222222] truncate">
              Shopcart AI Builder
            </span>
          </div>

          {/* Unified Shopcart AI Mode Switcher (Assistant <-> AI Builder) */}
          <div
            role="tablist"
            aria-label="Switch AI mode"
            className="hidden sm:inline-flex items-center p-0.5 rounded-lg bg-neutral-100 border border-neutral-200 ml-2 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={false}
              onClick={() => onSwitchWorkspaceMode('assistant')}
              className="px-2.5 py-1 rounded-md text-xs font-semibold text-neutral-600 hover:text-[#222222] transition-colors whitespace-nowrap cursor-pointer"
            >
              Shopcart AI
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={true}
              className="px-2.5 py-1 rounded-md text-xs font-bold bg-[#FFFFFF] text-[#222222] shadow-xs whitespace-nowrap cursor-pointer"
            >
              AI Builder
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Mobile Chat / Preview Toggle when code exists */}
          {activeProject && (
            <div className="lg:hidden inline-flex items-center p-0.5 rounded-lg bg-neutral-100 border border-neutral-200">
              <button
                type="button"
                onClick={() => setMobilePane('chat')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  mobilePane === 'chat' ? 'bg-white text-[#222222] shadow-xs' : 'text-neutral-600'
                }`}
              >
                Chat
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('workspace')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  mobilePane === 'workspace'
                    ? 'bg-[#F28C28] text-white shadow-xs'
                    : 'text-neutral-600'
                }`}
              >
                Preview
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onSwitchWorkspaceMode('assistant')}
            className="sm:hidden px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-700 hover:text-[#222222] cursor-pointer whitespace-nowrap"
          >
            Shop AI
          </button>

          <button
            type="button"
            onClick={() => setShowHistoryDrawer((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-neutral-200 bg-[#FFFFFF] hover:bg-neutral-50 text-xs font-bold text-[#222222] transition-colors cursor-pointer whitespace-nowrap min-h-[36px]"
            aria-label="Saved projects"
          >
            <History className="w-3.5 h-3.5 text-[#F28C28]" />
            <span className="hidden sm:inline">Saved</span>
            {savedProjects.length > 0 && (
              <span className="text-[11px] font-bold text-neutral-500">({savedProjects.length})</span>
            )}
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-[#FFFFFF] hover:bg-neutral-50 text-xs font-bold text-[#222222] transition-colors cursor-pointer whitespace-nowrap min-h-[36px]"
          >
            <Plus className="w-3.5 h-3.5 text-[#F28C28]" />
            <span>New Chat</span>
          </button>
        </div>
      </header>

      {/* PROJECT TYPE SELECTOR BAR */}
      <div className="shrink-0 border-b border-neutral-200 bg-[#FAFAFB] px-3 sm:px-5 py-2 flex items-center justify-between gap-3 overflow-x-auto">
        <div
          role="radiogroup"
          aria-label="Choose what to create"
          className="flex items-center gap-1.5 shrink-0"
        >
          {PROJECT_TYPE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = projectType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleSelectProjectType(opt.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer border ${
                  active
                    ? 'bg-[#222222] text-white border-[#222222]'
                    : 'bg-[#FFFFFF] text-neutral-700 border-neutral-200 hover:border-[#F28C28] hover:text-[#222222]'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#F28C28]' : 'text-neutral-500'}`}
                />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleBuildWithTeam}
          className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-[#F28C28] transition-colors whitespace-nowrap cursor-pointer shrink-0"
        >
          <MessageCircle className="w-3.5 h-3.5 text-[#F28C28]" />
          <span>Want our team to build it? WhatsApp Studio</span>
        </button>
      </div>

      {/* MAIN FULL-SCREEN WORKSPACE (ChatGPT-style centered chat -> split live sandbox workbench once code exists) */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* CHAT CONVERSATION PANE */}
        <section
          aria-label="AI Builder conversation"
          className={`flex flex-col min-h-0 bg-[#FFFFFF] transition-all ${
            isFullscreenPreview
              ? 'hidden'
              : activeProject
                ? `${mobilePane === 'chat' ? 'flex' : 'hidden'} lg:flex w-full lg:w-[44%] xl:w-[42%] lg:border-r lg:border-neutral-200`
                : 'flex w-full'
          }`}
        >
          {/* Scrollable Messages Area */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 sm:py-6">
            <div className={`mx-auto space-y-5 ${activeProject ? 'max-w-2xl' : 'max-w-3xl'}`}>
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isErr = msg.stage === 'error';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                        isUser
                          ? 'bg-[#222222] text-white'
                          : isErr
                            ? 'bg-rose-50 border border-rose-200 text-rose-900'
                            : 'bg-[#F8F8F9] border border-neutral-200/90 text-[#222222]'
                      }`}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                      ) : (
                        <div className="space-y-3">
                          <MarkdownMessage content={msg.content} isDark={false} />

                          {/* Snapshot badge if this message produced or updated a build */}
                          {msg.projectSnapshot && (
                            <div className="pt-2.5 mt-2 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs text-neutral-600">
                                <span className="font-bold text-[#222222]">
                                  {msg.projectSnapshot.projectTitle}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span>v{msg.projectSnapshot.version}</span>
                                <span aria-hidden="true"> · </span>
                                <span>Sandboxed preview ready</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveProject(msg.projectSnapshot!);
                                    setCodeTab('preview');
                                    setMobilePane('workspace');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold transition-colors cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>View Preview</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => downloadProjectAsZip(msg.projectSnapshot!)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-neutral-200 hover:border-[#222222] text-[#222222] text-xs font-bold transition-colors cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Export ZIP</span>
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Suggested follow-up prompts / quick edits */}
                          {msg.suggestedQuestions && msg.suggestedQuestions.length > 0 && (
                            <div className="pt-2 flex flex-wrap gap-1.5">
                              {msg.suggestedQuestions.map((suggestion, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  disabled={isGenerating}
                                  onClick={() => void sendMessage(suggestion)}
                                  className="text-left text-xs px-3 py-1.5 rounded-lg bg-white border border-neutral-200 hover:border-[#F28C28] text-neutral-700 hover:text-[#222222] transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {suggestion}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Copy Response & Utility Row for Assistant Messages */}
                    {!isUser && msg.stage !== 'welcome' && (
                      <div className="mt-1.5 px-1 flex items-center gap-3 text-xs text-neutral-500">
                        <button
                          type="button"
                          onClick={() => handleCopyText(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 hover:text-[#222222] transition-colors cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700 font-semibold">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy response</span>
                            </>
                          )}
                        </button>

                        {msg.stage === 'clarifying' && !activeProject && (
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() =>
                              void sendMessage(
                                'Generate the complete responsive code now with your recommended structure and design.',
                                true
                              )
                            }
                            className="inline-flex items-center gap-1 text-[#F28C28] hover:text-[#D97716] font-bold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Generate Code Now</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Starter Prompts on Initial Welcome Screen */}
              {!hasUserMessages && (
                <div className="pt-2 space-y-2.5">
                  <p className="text-xs font-semibold text-neutral-500">
                    Try a starting idea for {activeTypeConfig.shortLabel}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {activeTypeConfig.starters.map((starter, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => void sendMessage(starter, true)}
                        className="text-left p-3.5 rounded-xl bg-[#FFFFFF] border border-neutral-200 hover:border-[#F28C28] text-xs sm:text-[13px] text-neutral-700 hover:text-[#222222] leading-relaxed transition-all cursor-pointer"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Loading Indicator with Phased Status & Cancel */}
              {isGenerating && (
                <div className="flex items-start">
                  <div className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-2xl bg-[#FFF8F1] border border-[#F28C28]/30 text-sm text-[#222222]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#F28C28] shrink-0" />
                    <span className="font-medium">
                      {activeProject
                        ? 'Updating your code and refreshing the preview...'
                        : GENERATION_STAGES[generationStageIdx]}
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelGeneration}
                      className="text-xs font-bold text-neutral-500 hover:text-rose-600 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Error Banner with Retry */}
          {errorBanner && (
            <div className="mx-4 sm:mx-6 mb-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3 text-xs text-rose-800">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span className="truncate">{errorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
                  if (lastUser) void sendMessage(lastUser.content, true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-rose-200 font-bold text-rose-700 hover:bg-rose-100 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* LARGE ROUNDED MESSAGE COMPOSER */}
          <div className="shrink-0 border-t border-neutral-200 bg-[#FFFFFF] px-3 sm:px-6 py-3 sm:py-4">
            <div className={`mx-auto ${activeProject ? 'max-w-2xl' : 'max-w-3xl'}`}>
              <div className="rounded-2xl border border-neutral-300 focus-within:border-[#F28C28] focus-within:ring-2 focus-within:ring-[#F28C28]/15 bg-[#FFFFFF] p-2 sm:p-2.5 transition-all">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    activeProject
                      ? 'Ask for changes (e.g., "Change the primary color to navy, add a testimonials section, or update the hero headline")...'
                      : activeTypeConfig.placeholder
                  }
                  disabled={isGenerating}
                  className="w-full px-2.5 py-1.5 text-sm sm:text-[15px] text-[#222222] placeholder:text-neutral-400 bg-transparent focus:outline-none resize-none max-h-40"
                />

                <div className="flex items-center justify-between gap-2 pt-2 px-1">
                  <div className="flex items-center gap-2 text-[11px] text-neutral-500 min-w-0">
                    <span className="truncate">
                      {activeProject
                        ? `Editing ${activeProject.projectTitle} (v${activeProject.version})`
                        : 'Press Enter to send · Shift+Enter for new line'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!activeProject && hasUserMessages && (
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => void sendMessage(input || undefined, true)}
                        className="px-3 py-2 rounded-xl border border-neutral-200 hover:border-[#F28C28] text-xs font-bold text-[#222222] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        Build Preview
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isGenerating || !input.trim()}
                      onClick={() => void sendMessage()}
                      aria-label="Send message"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#F28C28] hover:bg-[#D97716] disabled:bg-neutral-200 disabled:text-neutral-400 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer min-h-[38px]"
                    >
                      {isGenerating ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          <span>Send</span>
                          <ArrowUp className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ISOLATED SANDBOXED LIVE PREVIEW & CODE WORKBENCH */}
        {activeProject && (
          <section
            aria-label="Sandboxed live preview and generated code"
            className={`flex-1 min-w-0 min-h-0 flex-col bg-[#F5F5F7] ${
              isFullscreenPreview
                ? 'flex w-full'
                : mobilePane === 'workspace'
                  ? 'flex w-full'
                  : 'hidden lg:flex'
            }`}
          >
            {/* Workbench Toolbar */}
            <div className="shrink-0 bg-[#FFFFFF] border-b border-neutral-200 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {/* View Tabs */}
                <div
                  role="tablist"
                  aria-label="Preview and source files"
                  className="inline-flex items-center p-0.5 rounded-lg bg-neutral-100 border border-neutral-200"
                >
                  {(
                    [
                      { id: 'preview', label: 'Preview', icon: Eye },
                      { id: 'html', label: 'HTML', icon: Code2 },
                      { id: 'css', label: 'CSS', icon: Code2 },
                      { id: 'js', label: 'JS', icon: Code2 },
                      ...(activeProject.projectType === 'android_app'
                        ? [{ id: 'android' as const, label: 'Kotlin', icon: Smartphone }]
                        : []),
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={codeTab === tab.id}
                      onClick={() => setCodeTab(tab.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        codeTab === tab.id
                          ? 'bg-[#FFFFFF] text-[#222222] shadow-xs'
                          : 'text-neutral-600 hover:text-[#222222]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Responsive Viewport Controls (Preview Mode) */}
                {codeTab === 'preview' && (
                  <div className="hidden sm:inline-flex items-center p-0.5 rounded-lg bg-neutral-100 border border-neutral-200">
                    {(
                      [
                        { id: 'desktop', label: 'Desktop view', icon: Monitor },
                        { id: 'tablet', label: 'Tablet view', icon: Tablet },
                        { id: 'mobile', label: 'Mobile view', icon: Smartphone },
                      ] as const
                    ).map((vp) => {
                      const Icon = vp.icon;
                      return (
                        <button
                          key={vp.id}
                          type="button"
                          onClick={() => setViewport(vp.id)}
                          aria-label={vp.label}
                          title={vp.label}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            viewport === vp.id
                              ? 'bg-[#FFFFFF] text-[#F28C28] shadow-xs'
                              : 'text-neutral-500 hover:text-[#222222]'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Export, Version Undo/Redo & Fullscreen Actions */}
              <div className="flex items-center gap-1.5 shrink-0">
                {versionHistory.length > 1 && (
                  <div className="hidden sm:inline-flex items-center rounded-lg border border-neutral-200 bg-white overflow-hidden">
                    <button
                      type="button"
                      disabled={versionIndex <= 0}
                      onClick={() => handleStepVersion(-1)}
                      aria-label="Previous version"
                      title="Previous version"
                      className="p-1.5 text-neutral-600 hover:text-[#222222] disabled:opacity-35 cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={versionIndex >= versionHistory.length - 1}
                      onClick={() => handleStepVersion(1)}
                      aria-label="Next version"
                      title="Next version"
                      className="p-1.5 text-neutral-600 hover:text-[#222222] disabled:opacity-35 border-l border-neutral-200 cursor-pointer"
                    >
                      <Redo2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopyActiveCode}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-[#FFFFFF] hover:bg-neutral-50 text-xs font-bold text-[#222222] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Copy Code</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    try {
                      downloadStandaloneHtml(activeProject);
                      showToast('Downloaded standalone HTML file.', 'success');
                    } catch {
                      showToast('Could not download HTML file.', 'error');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-[#FFFFFF] hover:bg-neutral-50 text-xs font-bold text-[#222222] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#F28C28]" />
                  <span>HTML</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    try {
                      downloadProjectAsZip(activeProject);
                      showToast('Downloaded complete project ZIP bundle.', 'success');
                    } catch {
                      showToast('Could not export project ZIP.', 'error');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#222222] hover:bg-[#F28C28] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileArchive className="w-3.5 h-3.5" />
                  <span>Export ZIP</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsFullscreenPreview((v) => !v)}
                  aria-label={isFullscreenPreview ? 'Exit fullscreen preview' : 'Fullscreen preview'}
                  title={isFullscreenPreview ? 'Exit fullscreen preview' : 'Fullscreen preview'}
                  className="hidden lg:inline-flex p-1.5 rounded-lg border border-neutral-200 bg-[#FFFFFF] hover:bg-neutral-50 text-neutral-600 hover:text-[#222222] cursor-pointer"
                >
                  {isFullscreenPreview ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Honest Status Strip (Never claims live deployment or APK compilation) */}
            <div className="shrink-0 px-4 py-1.5 bg-[#FAFAFB] border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold text-[#222222] truncate">
                  {activeProject.projectTitle}
                </span>
                <span aria-hidden="true">·</span>
                <span>Version {activeProject.version}</span>
                <span aria-hidden="true">·</span>
                <span>Sandboxed Preview (Not Deployed)</span>
              </div>
              {activeProject.pages.length > 0 && (
                <span className="truncate max-w-xs hidden xl:inline">
                  Sections: {activeProject.pages.join(' / ')}
                </span>
              )}
            </div>

            {/* Android Honest Build Workflow Notice */}
            {activeProject.projectType === 'android_app' && activeProject.androidBuildNote && (
              <div className="shrink-0 mx-3 sm:mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
                <Info className="w-4 h-4 text-[#F28C28] shrink-0 mt-0.5" />
                <span>{activeProject.androidBuildNote}</span>
              </div>
            )}

            {/* Quick-Edit Enhancement Chips */}
            <div className="shrink-0 px-3 sm:px-4 py-2 bg-[#FFFFFF] border-b border-neutral-200 flex items-center gap-1.5 overflow-x-auto">
              <span className="text-[11px] font-semibold text-neutral-400 shrink-0 mr-1">
                Quick edits:
              </span>
              {QUICK_EDIT_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void sendMessage(chip.prompt, true)}
                  className="px-2.5 py-1 rounded-md border border-neutral-200 hover:border-[#F28C28] bg-[#FAFAFB] hover:bg-[#FFF8F1] text-[11px] font-semibold text-neutral-700 hover:text-[#222222] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Preview Canvas or Code Inspector */}
            <div className="flex-1 min-h-0 p-3 sm:p-4 flex items-center justify-center overflow-hidden">
              {codeTab === 'preview' ? (
                viewport === 'mobile' ? (
                  <div className="h-full max-h-[760px] w-[360px] max-w-full rounded-[2.6rem] bg-[#141416] p-2.5 shadow-2xl border border-neutral-700 flex flex-col">
                    <div className="shrink-0 h-7 px-5 flex items-center justify-between text-[10px] font-semibold text-neutral-300">
                      <span>9:41</span>
                      <div className="w-16 h-3.5 rounded-full bg-black border border-neutral-800" />
                      <span>5G</span>
                    </div>
                    <div className="flex-1 min-h-0 rounded-[1.85rem] overflow-hidden bg-[#FFFFFF]">
                      <iframe
                        key={`${activeProject.projectTitle}-${activeProject.version}`}
                        title={`${activeProject.projectTitle} mobile sandboxed preview`}
                        srcDoc={sandboxedPreviewDoc}
                        sandbox="allow-scripts allow-forms"
                        referrerPolicy="no-referrer"
                        className="w-full h-full border-0 bg-[#FFFFFF]"
                      />
                    </div>
                    <div className="shrink-0 h-5 flex items-center justify-center">
                      <div className="w-24 h-1 rounded-full bg-neutral-600" />
                    </div>
                  </div>
                ) : (
                  <div
                    className={`h-full bg-[#FFFFFF] border border-neutral-200 rounded-xl overflow-hidden shadow-sm transition-all duration-200 ${
                      viewport === 'tablet' ? 'w-[768px] max-w-full' : 'w-full'
                    }`}
                  >
                    {/* Strictly Isolated Null-Origin Sandboxed Preview (NO allow-same-origin) */}
                    <iframe
                      key={`${activeProject.projectTitle}-${activeProject.version}`}
                      title={`${activeProject.projectTitle} sandboxed preview`}
                      srcDoc={sandboxedPreviewDoc}
                      sandbox="allow-scripts allow-forms"
                      referrerPolicy="no-referrer"
                      className="w-full h-full border-0 bg-[#FFFFFF]"
                    />
                  </div>
                )
              ) : (
                <div className="w-full h-full flex flex-col gap-3 min-h-0">
                  {codeTab === 'android' && (
                    <div className="shrink-0 rounded-xl bg-[#18181B] border border-neutral-700/80 px-4 py-3 text-xs text-neutral-300 space-y-1.5">
                      <p className="font-bold text-[#F28C28]">APK Build Guide (Android Studio / Capacitor)</p>
                      <p className="leading-relaxed">
                        1. Click <strong className="text-white">Export ZIP</strong> to download your web + Kotlin files.
                        2. Open in Android Studio (Compose) or run{' '}
                        <code className="text-amber-300">npm install @capacitor/core @capacitor/android && npx cap add android</code>{' '}
                        locally to compile a signed <code className="text-amber-300">.apk</code> or <code className="text-amber-300">.aab</code>.
                      </p>
                    </div>
                  )}
                  <div className="flex-1 min-h-0 bg-[#1C1D21] text-neutral-100 rounded-xl border border-neutral-800 overflow-auto p-4 font-mono text-xs leading-relaxed">
                    <pre className="whitespace-pre-wrap break-words">{activeCodeText}</pre>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Back-to-Chat Shortcut */}
            <div className="lg:hidden shrink-0 px-3 py-2 bg-[#FFFFFF] border-t border-neutral-200 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMobilePane('chat')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F28C28] cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Request edits in chat</span>
              </button>
              <button
                type="button"
                onClick={handleBuildWithTeam}
                className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-600 cursor-pointer"
              >
                <span>Need team build?</span>
              </button>
            </div>
          </section>
        )}
        {/* Saved Projects Drawer */}
        {showHistoryDrawer && (
          <aside
            aria-label="Saved AI Builder projects"
            className="absolute right-0 top-0 bottom-0 w-full sm:w-80 bg-[#FFFFFF] border-l border-neutral-200 shadow-2xl z-30 flex flex-col"
          >
            <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#F28C28]" />
                <span className="text-sm font-extrabold text-[#222222]">Saved Projects</span>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryDrawer(false)}
                aria-label="Close saved projects"
                className="p-1.5 rounded-lg text-neutral-500 hover:text-[#222222] hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {savedProjects.length === 0 ? (
                <p className="text-xs text-neutral-500 text-center py-8 leading-relaxed">
                  Generated websites and apps are saved automatically in this browser so you can reopen them anytime.
                </p>
              ) : (
                savedProjects.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      item.id === activeSessionId
                        ? 'border-[#F28C28] bg-[#FFF8F1]'
                        : 'border-neutral-200 bg-white hover:border-neutral-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenSavedProject(item)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <p className="text-xs font-extrabold text-[#222222] truncate">
                          {item.project.projectTitle}
                        </p>
                        <p className="text-[11px] text-neutral-500 mt-0.5 capitalize">
                          {item.project.projectType.replace('_', ' ')} · v{item.project.version}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedProject(item.id)}
                        aria-label={`Delete ${item.project.projectTitle}`}
                        className="p-1 text-neutral-400 hover:text-rose-600 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
