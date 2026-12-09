import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Info,
  Loader2,
  RotateCcw,
  Send,
  Smartphone,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  StudioAiBuilder as StudioAiBuilderItem,
  StudioPromptMessage,
} from '../../types';
import { sendStudioPromptChat } from '../../services/studioService';
import { useToast } from '../../context/ToastContext';

interface StudioAiBuilderProps {
  builders: StudioAiBuilderItem[];
  initialIdea?: string;
}

const STARTER_IDEAS: Record<'website' | 'app', string[]> = {
  website: [
    'A modern business website for a boutique architecture firm with project showcase and WhatsApp consultation booking',
    'A high-converting landing page for an online fitness coaching program with plan comparison and inquiry form',
    'An e-commerce website for handmade Kerala spices and organic snacks with category filters',
  ],
  app: [
    'A salon appointment booking web app where customers pick services, time slots, and receive WhatsApp confirmation',
    'A small business inventory and billing management app with low-stock alerts and daily summary',
    'A customer support portal where clients can track project milestones and download invoices',
  ],
};

function createWelcomeMessage(mode: 'website' | 'app'): StudioPromptMessage {
  return {
    id: `welcome-${mode}`,
    role: 'assistant',
    content:
      mode === 'website'
        ? 'Welcome to Shopcart AI Creation Studio. Describe the website you want to build — I will ask a few focused follow-up questions and craft a structured, copy-ready prompt you can paste into Google AI Studio, Lovable, or Replit.'
        : 'Welcome to Shopcart AI Creation Studio. Describe the app you want to create — I will ask relevant follow-up questions about users and workflows, then generate a detailed, copy-ready prompt for your preferred AI builder.',
  };
}

export const StudioAiBuilder: React.FC<StudioAiBuilderProps> = ({
  builders,
  initialIdea = '',
}) => {
  const { showToast } = useToast();
  const [projectMode, setProjectMode] = useState<'website' | 'app'>('website');
  const [messages, setMessages] = useState<StudioPromptMessage[]>([
    createWelcomeMessage('website'),
  ]);
  const [inputText, setInputText] = useState(initialIdea);
  const [isLoading, setIsLoading] = useState(false);
  const [latestPrompt, setLatestPrompt] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialIdea && initialIdea.trim()) {
      setInputText(initialIdea.trim());
    }
  }, [initialIdea]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, isLoading]);

  const handleSwitchMode = (nextMode: 'website' | 'app') => {
    if (nextMode === projectMode) return;
    setProjectMode(nextMode);
    setMessages([createWelcomeMessage(nextMode)]);
    setLatestPrompt(null);
    setCopiedPrompt(false);
  };

  const handleResetChat = () => {
    setMessages([createWelcomeMessage(projectMode)]);
    setInputText('');
    setLatestPrompt(null);
    setCopiedPrompt(false);
  };

  const submitConversation = async (customUserText?: string, generateNow = false) => {
    const trimmed = (customUserText !== undefined ? customUserText : inputText).trim();
    if (!generateNow && !trimmed) return;
    if (isLoading) return;

    const updatedMessages: StudioPromptMessage[] = trimmed
      ? [
          ...messages,
          {
            id: `user-${Date.now()}`,
            role: 'user',
            content: trimmed,
          },
        ]
      : messages;

    const hasUserMessage = updatedMessages.some((m) => m.role === 'user');
    if (!hasUserMessage) {
      showToast('Describe your website or app idea first so AI can draft your prompt.', 'info');
      return;
    }

    setMessages(updatedMessages);
    if (customUserText === undefined) {
      setInputText('');
    }
    setIsLoading(true);

    try {
      const apiMessages = updatedMessages
        .filter((m) => !m.id.startsWith('welcome-'))
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await sendStudioPromptChat({
        projectMode,
        messages: apiMessages,
        generateNow,
      });

      const assistantMsg: StudioPromptMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        generatedPrompt: res.generatedPrompt,
        suggestedQuestions: res.suggestedQuestions,
        provider: res.provider,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      if (res.generatedPrompt) {
        setLatestPrompt(res.generatedPrompt);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyPrompt = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrompt(true);
      showToast('Build prompt copied! Paste it into your chosen AI builder.', 'success');
      window.setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      showToast('Could not copy automatically. Please select and copy the prompt text.', 'error');
    }
  };

  const hasUserMessages = messages.some((m) => m.role === 'user');

  return (
    <section id="studio-ai-builder" className="bg-[#FFFFFF] py-12 sm:py-16 border-b border-neutral-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F28C28]">
              AI Creation Studio
            </p>
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-[#222222]">
              Turn Your Idea Into a Build-Ready Prompt
            </h2>
            <p className="text-sm sm:text-base text-neutral-600">
              Choose Website or App, describe what you want to create, answer quick clarifying
              questions, copy your structured prompt, and launch it in a supported AI builder.
            </p>
          </div>

          {/* Workflow Steps Indicator (unboxed architectural numerals) */}
          <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
            <span>
              <strong className="text-[#222222]">01</strong> Choose Type
            </span>
            <span className="text-neutral-300">·</span>
            <span>
              <strong className="text-[#222222]">02</strong> Describe Idea
            </span>
            <span className="text-neutral-300">·</span>
            <span>
              <strong className="text-[#222222]">03</strong> Refine with AI
            </span>
            <span className="text-neutral-300">·</span>
            <span>
              <strong className="text-[#F28C28]">04</strong> Copy &amp; Build
            </span>
          </div>
        </div>

        {/* Main Workspace Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Interactive Prompt Architect Chat */}
          <div className="lg:col-span-7 bg-[#F5F5F7] rounded-2xl border border-neutral-200 overflow-hidden flex flex-col">
            {/* Top Mode Selector Bar */}
            <div className="bg-[#222222] text-white px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#F28C28] shrink-0" />
                <span className="text-xs sm:text-sm font-bold">Studio AI Prompt Architect</span>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex p-0.5 rounded-lg bg-white/10 border border-white/10">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('website')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                      projectMode === 'website'
                        ? 'bg-[#F28C28] text-white'
                        : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Website</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('app')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                      projectMode === 'app'
                        ? 'bg-[#F28C28] text-white'
                        : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>App</span>
                  </button>
                </div>

                {hasUserMessages && (
                  <button
                    type="button"
                    onClick={handleResetChat}
                    title="Start a new idea"
                    className="p-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Starter Suggestions (shown before first user turn) */}
            {!hasUserMessages && (
              <div className="px-4 sm:px-5 pt-4 pb-1 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-neutral-500">
                  Quick {projectMode === 'website' ? 'Website' : 'App'} Starters
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {STARTER_IDEAS[projectMode].map((idea, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => submitConversation(idea, false)}
                      className="text-left px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] hover:border-[#F28C28] border border-neutral-200 text-xs text-neutral-700 hover:text-[#222222] transition-colors cursor-pointer"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Chat Transcript */}
            <div className="p-4 sm:p-5 space-y-4 max-h-[430px] overflow-y-auto">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#222222] text-white'
                        : 'bg-[#FFFFFF] text-[#222222] border border-neutral-200'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}

              {isLoading && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-[#FFFFFF] border border-neutral-200 text-xs font-semibold text-neutral-600">
                    <Loader2 className="w-4 h-4 animate-spin text-[#F28C28]" />
                    <span>Crafting your {projectMode} specification...</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Composer */}
            <div className="p-4 bg-[#FFFFFF] border-t border-neutral-200 space-y-2.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitConversation();
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={
                    hasUserMessages
                      ? 'Reply with your target audience, pages, features, or colors...'
                      : `Describe the ${projectMode} you want to create...`
                  }
                  disabled={isLoading}
                  className="flex-1 px-4 py-3 rounded-xl bg-[#F5F5F7] focus:bg-white border border-neutral-200 focus:border-[#F28C28] focus:outline-none text-sm text-[#222222] placeholder:text-neutral-400 min-h-[46px]"
                />
                <button
                  type="submit"
                  disabled={isLoading || !inputText.trim()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#F28C28] hover:bg-[#D97716] disabled:opacity-50 text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer min-h-[46px]"
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </button>
              </form>

              {hasUserMessages && !isLoading && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-neutral-500">
                    Ready for the full specification?
                  </span>
                  <button
                    type="button"
                    onClick={() => submitConversation('', true)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F28C28] hover:text-[#D97716] cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Generate Build Prompt Now</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right: Copyable Structured Prompt Output + External AI Builders */}
          <div className="lg:col-span-5 space-y-5">
            {/* Generated Prompt Card */}
            <div className="rounded-2xl border border-neutral-200 bg-[#FFFFFF] overflow-hidden">
              <div className="px-5 py-3.5 bg-[#F5F5F7] border-b border-neutral-200 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-[#222222]">
                    Generated Build Prompt
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Copy &amp; paste into an external AI builder below
                  </p>
                </div>
                {latestPrompt && (
                  <button
                    type="button"
                    onClick={() => handleCopyPrompt(latestPrompt)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#222222] hover:bg-[#F28C28] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {copiedPrompt ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Prompt</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="p-5">
                {latestPrompt ? (
                  <pre className="text-xs text-[#222222] bg-[#F5F5F7] border border-neutral-200 rounded-xl p-4 whitespace-pre-wrap font-mono leading-relaxed max-h-[260px] overflow-y-auto">
                    {latestPrompt}
                  </pre>
                ) : (
                  <div className="rounded-xl bg-[#F5F5F7] border border-dashed border-neutral-300 p-6 text-center space-y-2">
                    <Wand2 className="w-6 h-6 text-[#F28C28] mx-auto" />
                    <p className="text-xs font-bold text-[#222222]">
                      Your copy-ready prompt will appear here
                    </p>
                    <p className="text-xs text-neutral-500 leading-relaxed">
                      Share your {projectMode} idea in the chat on the left. Once refined, copy the
                      generated prompt and open one of the external AI builders below.
                    </p>
                  </div>
                )}

                <div className="mt-3 flex items-start gap-2 text-[11px] text-neutral-500 leading-relaxed">
                  <Info className="w-3.5 h-3.5 text-[#F28C28] shrink-0 mt-0.5" />
                  <span>
                    Shopcart Studio drafts detailed build prompts to accelerate your creation — it
                    does not automatically host or deploy external apps.
                  </span>
                </div>
              </div>
            </div>

            {/* Supported External AI Builders */}
            <div className="rounded-2xl border border-neutral-200 bg-[#FFFFFF] p-5 space-y-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#F28C28]">
                  Supported External AI Builders
                </p>
                <h3 className="text-base font-extrabold text-[#222222] mt-1">
                  Open &amp; Paste Your Prompt
                </h3>
              </div>

              <div className="space-y-3">
                {builders.map((builder) => (
                  <div
                    key={builder.id}
                    className="p-3.5 rounded-xl bg-[#F5F5F7] border border-neutral-200/80 flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#222222]">{builder.name}</p>
                        {builder.tagline && (
                          <p className="text-xs font-medium text-neutral-600">{builder.tagline}</p>
                        )}
                      </div>
                      <a
                        href={builder.launchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FFFFFF] hover:bg-[#F28C28] text-[#222222] hover:text-white border border-neutral-300 hover:border-[#F28C28] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Open</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    {builder.usageNote && (
                      <p className="text-[11px] text-neutral-500 leading-snug">
                        {builder.usageNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
