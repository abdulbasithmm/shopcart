import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  Kanban,
  Monitor,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
} from 'lucide-react';
import { DEFAULT_STUDIO_TEMPLATES } from '../../data/studioDefaults';
import {
  AmbientEditorialGlow,
  CurvedSectionDivider,
  ScrollRevealBand,
  SectionHeaderReveal,
} from '../common/ScrollAnimations';
import type { StudioBuilderProjectType } from '../../types';

interface DigitalInteractiveDemosProps {
  onLaunchBuilder?: (prompt: string, projectType?: StudioBuilderProjectType) => void;
}

type DemoTab = 'website' | 'timer' | 'board' | 'reader';
type ViewportMode = 'desktop' | 'tablet' | 'mobile';

interface MiniTask {
  id: string;
  title: string;
  status: 'todo' | 'doing' | 'done';
}

const INITIAL_BOARD_TASKS: MiniTask[] = [
  { id: 't1', title: 'Customize hero banner & brand colors', status: 'done' },
  { id: 't2', title: 'Connect WhatsApp order button', status: 'doing' },
  { id: 't3', title: 'Publish live mobile preview link', status: 'todo' },
];

const PLAYBOOK_CHAPTERS = [
  {
    number: '01',
    title: 'Visual Hierarchy That Sells',
    excerpt:
      'Shoppers decide whether to trust a digital storefront within three seconds. Pair one bold editorial headline with high-contrast imagery, clear spacing, and a single unmistakable primary action button so visitors never hesitate about the next step.',
    takeaway: 'Limit every above-the-fold view to one headline, one short subtitle, and one orange focal CTA.',
  },
  {
    number: '02',
    title: 'Frictionless Mobile & UPI Flow',
    excerpt:
      'Over 80% of Indian online shoppers browse on phones. Keep navigation thumb-friendly, avoid cluttered popups, show verified pricing upfront, and offer direct WhatsApp inquiry beside instant checkout for high-value digital services.',
    takeaway: 'Every critical action button should be at least 44px tall and reachable with one thumb.',
  },
  {
    number: '03',
    title: 'Turning Demos Into Buyers',
    excerpt:
      'Static screenshots leave buyers guessing. Interactive live previews—letting visitors test a timer, click through a kanban board, or resize a website template—build immediate confidence and reduce pre-purchase support messages.',
    takeaway: 'Show the product working in real time right next to the Add to Cart button.',
  },
];

const DEMO_TABS: Array<{ id: DemoTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'website', label: 'Website Demo', icon: Globe },
  { id: 'timer', label: 'Focus Timer', icon: Clock },
  { id: 'board', label: 'Workspace Board', icon: Kanban },
  { id: 'reader', label: 'Playbook Sample', icon: BookOpen },
];

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const DigitalInteractiveDemos: React.FC<DigitalInteractiveDemosProps> = ({
  onLaunchBuilder,
}) => {
  const [activeTab, setActiveTab] = useState<DemoTab>('website');

  // 1. Live Website Template Demo state
  const demoTemplates = useMemo(
    () =>
      DEFAULT_STUDIO_TEMPLATES.filter(
        (t) => typeof t.previewHtml === 'string' && t.previewHtml.trim().length > 40
      ).slice(0, 4),
    []
  );
  const [selectedTemplateIdx, setSelectedTemplateIdx] = useState(0);
  const [viewportMode, setViewportMode] = useState<ViewportMode>('desktop');
  const activeTemplate = demoTemplates[selectedTemplateIdx] || demoTemplates[0];

  // 2. Focus Timer Demo state
  const [timerMode, setTimerMode] = useState<'focus' | 'break'>('focus');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [completedSessions, setCompletedSessions] = useState(0);

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          if (timerMode === 'focus') {
            setCompletedSessions((c) => c + 1);
          }
          return timerMode === 'focus' ? 5 * 60 : 25 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning, timerMode]);

  const switchTimerMode = (mode: 'focus' | 'break') => {
    setIsRunning(false);
    setTimerMode(mode);
    setSecondsLeft(mode === 'focus' ? 25 * 60 : 5 * 60);
  };

  // 3. Workspace OS Mini Board state
  const [tasks, setTasks] = useState<MiniTask[]>(INITIAL_BOARD_TASKS);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTaskTitle.trim();
    if (!clean) return;
    setTasks((prev) => [...prev, { id: `t-${Date.now()}`, title: clean, status: 'todo' }]);
    setNewTaskTitle('');
  };

  const cycleTaskStatus = (id: string) => {
    setTasks((prev) =>
      prev.map((task) => {
        if (task.id !== id) return task;
        const nextStatus =
          task.status === 'todo' ? 'doing' : task.status === 'doing' ? 'done' : 'todo';
        return { ...task, status: nextStatus };
      })
    );
  };

  const removeTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const progressPct = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  // 4. Playbook Reader state
  const [chapterIdx, setChapterIdx] = useState(0);
  const chapter = PLAYBOOK_CHAPTERS[chapterIdx];

  return (
    <section
      id="digital-live-demos"
      aria-label="Interactive Digital Product Demos"
      className="relative bg-[#0B0B0D] overflow-hidden"
    >
      <CurvedSectionDivider fill="#0B0B0D" flip className="bg-[#0A0A0C] -mt-px" />
      <AmbientEditorialGlow className="pointer-events-none absolute right-[-8%] top-28 w-[420px] h-[420px] rounded-full bg-[#F28C28]/[0.06] blur-[120px]" />
      <div className="relative z-10 py-14 sm:py-22 px-4 sm:px-8">
      <div className="max-w-6xl mx-auto">
        <SectionHeaderReveal className="text-center max-w-2xl mx-auto mb-10 sm:mb-12">
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-[#F28C28] mb-3">
            Try Before You Buy
          </p>
          <h2 className="text-3xl sm:text-5xl font-black uppercase tracking-[0.06em] text-white">
            Interactive Demos
          </h2>
          <p className="text-sm text-[#A6A6A6] mt-3 leading-relaxed">
            Test real working previews right here — switch responsive viewports on website templates,
            run the focus timer, organize the sprint board, or read a playbook chapter.
          </p>
        </SectionHeaderReveal>

        {/* Demo Selector Tabs */}
        <div
          role="tablist"
          aria-label="Choose interactive demo"
          className="flex flex-wrap items-center justify-center gap-2 mb-8"
        >
          {DEMO_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold uppercase tracking-[0.14em] transition-all cursor-pointer border ${
                  active
                    ? 'bg-[#F28C28] text-black border-[#F28C28]'
                    : 'bg-[#151518] text-neutral-300 border-white/10 hover:border-[#F28C28]/60 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Animated Demo Stage */}
        <ScrollRevealBand delay={0.08}>
        <div className="editorial-curved-surface border border-white/10 overflow-hidden shadow-2xl">
          <AnimatePresence mode="wait">
            {activeTab === 'website' && activeTemplate && (
              <motion.div
                key="demo-website"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col"
              >
                {/* Controls Bar */}
                <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#18181C] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {demoTemplates.map((tpl, idx) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setSelectedTemplateIdx(idx)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          selectedTemplateIdx === idx
                            ? 'bg-white text-black'
                            : 'bg-white/5 text-neutral-300 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {tpl.title}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="hidden sm:inline-flex items-center p-0.5 rounded-lg bg-black/50 border border-white/10">
                      {(
                        [
                          { id: 'desktop', icon: Monitor, label: 'Desktop preview' },
                          { id: 'tablet', icon: Tablet, label: 'Tablet preview' },
                          { id: 'mobile', icon: Smartphone, label: 'Mobile preview' },
                        ] as const
                      ).map((vp) => {
                        const VpIcon = vp.icon;
                        return (
                          <button
                            key={vp.id}
                            type="button"
                            onClick={() => setViewportMode(vp.id)}
                            aria-label={vp.label}
                            className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                              viewportMode === vp.id
                                ? 'bg-[#F28C28] text-black'
                                : 'text-neutral-400 hover:text-white'
                            }`}
                          >
                            <VpIcon className="w-3.5 h-3.5" />
                          </button>
                        );
                      })}
                    </div>

                    {onLaunchBuilder && (
                      <button
                        type="button"
                        onClick={() =>
                          onLaunchBuilder(
                            activeTemplate.promptContent ||
                              `Create a customized responsive website inspired by ${activeTemplate.title}.`,
                            'website'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F28C28] hover:bg-[#ff9f40] text-black text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Customize with AI</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Sandboxed Preview */}
                <div className="p-4 sm:p-6 bg-[#0B0B0D] flex justify-center">
                  <div
                    className={`h-[420px] sm:h-[480px] bg-white rounded-xl overflow-hidden border border-white/15 transition-all duration-300 ${
                      viewportMode === 'mobile'
                        ? 'w-[360px] max-w-full rounded-[2rem] border-4 border-neutral-800'
                        : viewportMode === 'tablet'
                          ? 'w-[720px] max-w-full'
                          : 'w-full'
                    }`}
                  >
                    <iframe
                      key={activeTemplate.id}
                      title={`${activeTemplate.title} interactive demo`}
                      srcDoc={activeTemplate.previewHtml}
                      sandbox="allow-scripts allow-forms"
                      referrerPolicy="no-referrer"
                      className="w-full h-full border-0 bg-white"
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'timer' && (
              <motion.div
                key="demo-timer"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="p-8 sm:p-14 flex flex-col items-center text-center"
              >
                <div className="inline-flex items-center p-1 rounded-full bg-black/60 border border-white/10 mb-8">
                  <button
                    type="button"
                    onClick={() => switchTimerMode('focus')}
                    className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer ${
                      timerMode === 'focus' ? 'bg-[#F28C28] text-black' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Focus · 25m
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTimerMode('break')}
                    className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer ${
                      timerMode === 'break' ? 'bg-[#F28C28] text-black' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Break · 5m
                  </button>
                </div>

                <div className="text-6xl sm:text-8xl font-black tracking-tight text-white tabular-nums mb-4">
                  {formatSeconds(secondsLeft)}
                </div>

                <p className="text-xs uppercase tracking-[0.22em] text-[#A6A6A6] mb-8">
                  {isRunning ? 'Session in progress' : 'Ready to focus'} · Completed today: {completedSessions}
                </p>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsRunning((r) => !r)}
                    className="inline-flex items-center gap-2 px-7 py-3 rounded-full bg-[#F28C28] hover:bg-[#ff9f40] text-black text-xs font-bold uppercase tracking-[0.16em] transition-colors cursor-pointer"
                  >
                    {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{isRunning ? 'Pause' : 'Start Timer'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTimerMode(timerMode)}
                    aria-label="Reset timer"
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-white text-xs font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Reset</span>
                  </button>
                </div>
              </motion.div>
            )}

            {activeTab === 'board' && (
              <motion.div
                key="demo-board"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="p-6 sm:p-10 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-extrabold text-white">Workspace OS · Mini Sprint Demo</h3>
                    <p className="text-xs text-[#A6A6A6] mt-1">
                      Add tasks and click any card to cycle status between To Do, Doing, and Done.
                    </p>
                  </div>
                  <div className="w-full sm:w-52">
                    <div className="flex justify-between text-[11px] font-semibold text-neutral-300 mb-1.5">
                      <span>Sprint Progress</span>
                      <span className="text-[#F28C28]">{progressPct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#F28C28] transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <form onSubmit={addTask} className="flex gap-2">
                  <input
                    type="text"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Add a new sprint task..."
                    className="flex-1 min-w-0 px-4 py-2.5 rounded-xl bg-black/50 border border-white/15 focus:border-[#F28C28] text-sm text-white placeholder:text-neutral-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#ff9f40] text-black text-xs font-bold uppercase tracking-[0.12em] cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add</span>
                  </button>
                </form>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {(['todo', 'doing', 'done'] as const).map((col) => {
                    const colTasks = tasks.filter((t) => t.status === col);
                    const label = col === 'todo' ? 'To Do' : col === 'doing' ? 'In Progress' : 'Done';
                    return (
                      <div
                        key={col}
                        className="rounded-xl bg-[#0B0B0D] border border-white/10 p-4 space-y-3 min-h-[190px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-neutral-300">
                            {label}
                          </span>
                          <span className="text-[11px] font-bold text-[#F28C28]">
                            {colTasks.length}
                          </span>
                        </div>
                        <div className="space-y-2">
                          {colTasks.map((task) => (
                            <div
                              key={task.id}
                              className="group rounded-lg bg-[#17171B] border border-white/10 hover:border-[#F28C28]/60 p-3 flex items-start justify-between gap-2 transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => cycleTaskStatus(task.id)}
                                className="text-left text-xs text-neutral-100 leading-relaxed flex-1 cursor-pointer flex items-start gap-2"
                              >
                                <CheckCircle2
                                  className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                    col === 'done'
                                      ? 'text-[#F28C28]'
                                      : col === 'doing'
                                        ? 'text-amber-300'
                                        : 'text-neutral-600'
                                  }`}
                                />
                                <span className={col === 'done' ? 'line-through text-neutral-400' : ''}>
                                  {task.title}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => removeTask(task.id)}
                                aria-label={`Delete ${task.title}`}
                                className="text-neutral-600 hover:text-rose-400 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {activeTab === 'reader' && (
              <motion.div
                key="demo-reader"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="p-6 sm:p-12 max-w-3xl mx-auto space-y-6"
              >
                <div className="flex items-center justify-between text-xs uppercase tracking-[0.22em] text-[#F28C28] font-bold">
                  <span>Sample Chapter {chapter.number}</span>
                  <span className="text-[#A6A6A6]">
                    {chapterIdx + 1} / {PLAYBOOK_CHAPTERS.length}
                  </span>
                </div>

                <h3 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  {chapter.title}
                </h3>

                <p className="text-sm sm:text-base text-neutral-300 leading-relaxed">
                  {chapter.excerpt}
                </p>

                <div className="rounded-xl bg-[#F28C28]/10 border border-[#F28C28]/30 px-4 py-3.5 text-xs sm:text-sm text-amber-100">
                  <strong className="text-[#F28C28] uppercase tracking-wider text-[11px] block mb-1">
                    Key Takeaway
                  </strong>
                  {chapter.takeaway}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    disabled={chapterIdx === 0}
                    onClick={() => setChapterIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-white/15 text-xs font-bold text-white hover:border-[#F28C28] disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    disabled={chapterIdx === PLAYBOOK_CHAPTERS.length - 1}
                    onClick={() =>
                      setChapterIdx((i) => Math.min(PLAYBOOK_CHAPTERS.length - 1, i + 1))
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F28C28] hover:bg-[#ff9f40] text-black text-xs font-bold disabled:opacity-35 cursor-pointer"
                  >
                    <span>Next Chapter</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        </ScrollRevealBand>
      </div>
      </div>
      <CurvedSectionDivider fill="#060608" className="relative z-10 -mb-px" />
    </section>
  );
};
