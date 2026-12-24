import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_STUDIO_AI_BUILDERS,
  DEFAULT_STUDIO_SERVICES,
  DEFAULT_STUDIO_TEMPLATES,
  STUDIO_TEMPLATE_CATEGORIES,
} from '../../src/data/studioDefaults.js';
import type {
  GeneratedProjectBundle,
  StudioAiBuilder,
  StudioBuilderProjectType,
  StudioService,
  StudioServiceCategory,
  StudioTemplate,
  StudioTemplateCategory,
  StudioTemplateTier,
} from '../../src/types/index.js';
import { runRoutedAiChat, RoutedChatMessage } from '../lib/aiProviderRouter.js';

interface DiskStudioStore {
  services: StudioService[];
  templates: StudioTemplate[];
  builders: StudioAiBuilder[];
}

const STUDIO_DISK_FILE = path.join(process.cwd(), 'data', 'studio_store.json');
const STUDIO_UPLOADS_DIR = path.join(process.cwd(), 'public', 'uploads', 'studio');

const isServerlessRuntime = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION
);

let memoryStudioCache: DiskStudioStore | null = null;

const VALID_TEMPLATE_CATEGORIES = new Set<string>(STUDIO_TEMPLATE_CATEGORIES);

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('relation') ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

function slugify(value: string): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `studio-${Date.now()}`;
}

function validateHttpUrl(raw: unknown, allowEmpty = true): { valid: boolean; value: string } {
  if (raw === undefined || raw === null) return { valid: allowEmpty, value: '' };
  const trimmed = String(raw).trim();
  if (!trimmed) return { valid: allowEmpty, value: '' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { valid: true, value: parsed.toString() };
    }
    return { valid: false, value: '' };
  } catch {
    return { valid: false, value: '' };
  }
}

function validateImageUrl(raw: unknown, allowEmpty = true): { valid: boolean; value: string } {
  if (raw === undefined || raw === null) return { valid: allowEmpty, value: '' };
  const trimmed = String(raw).trim();
  if (!trimmed) return { valid: allowEmpty, value: '' };
  if (trimmed.startsWith('/')) {
    if (!trimmed.startsWith('//') && !trimmed.includes('..')) {
      return { valid: true, value: trimmed };
    }
    return { valid: false, value: '' };
  }
  return validateHttpUrl(trimmed, allowEmpty);
}

function normalizeStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 12);
  }
  if (typeof raw === 'string') {
    return raw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 12);
  }
  return [];
}

function sortByOrder<T extends { displayOrder: number; title?: string; name?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const orderDiff = (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0);
    if (orderDiff !== 0) return orderDiff;
    return String(a.title || a.name || '').localeCompare(String(b.title || b.name || ''));
  });
}

function mapDbService(row: any): StudioService {
  const cat: StudioServiceCategory = row.category === 'app' ? 'app' : 'website';
  return {
    id: String(row.id),
    slug: String(row.slug || slugify(String(row.title || ''))),
    category: cat,
    title: String(row.title || ''),
    shortDescription: String(row.short_description || ''),
    deliverables: normalizeStringList(row.deliverables),
    whatsappMessage: String(row.whatsapp_message || ''),
    isFeatured: Boolean(row.is_featured),
    isActive: row.is_active !== false,
    displayOrder: Number.isFinite(Number(row.display_order)) ? Number(row.display_order) : 0,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

const LEGACY_CATEGORY_MAP: Record<string, StudioTemplateCategory> = {
  'Website Templates': 'Business Website',
  'E-commerce Templates': 'E-commerce Website',
  'Portfolio Templates': 'Portfolio Website',
  'App UI Templates': 'SaaS Website',
  'Dashboard Templates': 'SaaS Website',
  'AI Prompts': 'Landing Page',
  'Business Website Prompts': 'Business Website',
};

function normalizeTemplateCategory(raw: unknown): StudioTemplateCategory {
  const clean = String(raw || '').trim();
  if (VALID_TEMPLATE_CATEGORIES.has(clean)) {
    return clean as StudioTemplateCategory;
  }
  if (LEGACY_CATEGORY_MAP[clean]) {
    return LEGACY_CATEGORY_MAP[clean];
  }
  return 'Business Website';
}

function sanitizeServerGeneratedCode(raw: unknown, maxLen: number): string {
  const str = String(raw ?? '').trim().slice(0, maxLen);
  if (!str) return '';
  return str
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
    .replace(/<script\b[^>]*\bsrc\s*=\s*["'][^"']+["'][^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\b(window\.top|window\.parent|top\.location|parent\.location)\b/gi, 'undefined');
}

function mapDbTemplate(row: any): StudioTemplate {
  const category = normalizeTemplateCategory(row.category);
  const pricingTier: StudioTemplateTier = row.pricing_tier === 'premium' ? 'premium' : 'free';
  return {
    id: String(row.id),
    slug: String(row.slug || slugify(String(row.title || ''))),
    title: String(row.title || ''),
    category,
    shortDescription: String(row.short_description || ''),
    previewImage: validateImageUrl(row.preview_image, true).value,
    previewUrl: validateHttpUrl(row.preview_url, true).value,
    previewHtml: sanitizeServerGeneratedCode(row.preview_html || '', 60000),
    pricingTier,
    promptContent: String(row.prompt_content || ''),
    downloadUrl: validateHttpUrl(row.download_url, true).value,
    digitalProductId: String(row.digital_product_id || '').trim(),
    isFeatured: Boolean(row.is_featured),
    isActive: row.is_active !== false,
    displayOrder: Number.isFinite(Number(row.display_order)) ? Number(row.display_order) : 0,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function mapDbBuilder(row: any): StudioAiBuilder {
  return {
    id: String(row.id),
    slug: String(row.slug || slugify(String(row.name || ''))),
    name: String(row.name || ''),
    tagline: String(row.tagline || ''),
    description: String(row.description || ''),
    launchUrl: validateHttpUrl(row.launch_url, true).value,
    usageNote: String(row.usage_note || ''),
    displayOrder: Number.isFinite(Number(row.display_order)) ? Number(row.display_order) : 0,
    isActive: row.is_active !== false,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function readDiskStudioStore(): DiskStudioStore {
  if (memoryStudioCache) {
    return {
      services: sortByOrder(memoryStudioCache.services),
      templates: sortByOrder(memoryStudioCache.templates),
      builders: sortByOrder(memoryStudioCache.builders),
    };
  }

  try {
    if (fs.existsSync(STUDIO_DISK_FILE)) {
      const raw = fs.readFileSync(STUDIO_DISK_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        Array.isArray(parsed.services) &&
        Array.isArray(parsed.templates) &&
        Array.isArray(parsed.builders)
      ) {
        const templatesList: StudioTemplate[] =
          parsed.templates.length > 0
            ? parsed.templates.map((t: any) => ({
                ...t,
                category: normalizeTemplateCategory(t.category),
              }))
            : DEFAULT_STUDIO_TEMPLATES.map((t) => ({ ...t }));
        memoryStudioCache = {
          services: sortByOrder(parsed.services),
          templates: sortByOrder(templatesList),
          builders: sortByOrder(parsed.builders),
        };
        if (parsed.templates.length === 0 && templatesList.length > 0) {
          writeDiskStudioStore(memoryStudioCache);
        }
        return memoryStudioCache;
      }
    }
  } catch (err) {
    console.warn('[studio] Could not read local studio store, initializing defaults:', err);
  }

  const seeded: DiskStudioStore = {
    services: DEFAULT_STUDIO_SERVICES.map((s) => ({ ...s, deliverables: [...s.deliverables] })),
    templates: DEFAULT_STUDIO_TEMPLATES.map((t) => ({ ...t })),
    builders: DEFAULT_STUDIO_AI_BUILDERS.map((b) => ({ ...b })),
  };
  memoryStudioCache = seeded;
  writeDiskStudioStore(seeded);
  return {
    services: sortByOrder(seeded.services),
    templates: sortByOrder(seeded.templates),
    builders: sortByOrder(seeded.builders),
  };
}

function writeDiskStudioStore(store: DiskStudioStore): void {
  memoryStudioCache = {
    services: sortByOrder(store.services),
    templates: sortByOrder(store.templates),
    builders: sortByOrder(store.builders),
  };
  if (isServerlessRuntime) return;
  try {
    const dir = path.dirname(STUDIO_DISK_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STUDIO_DISK_FILE, JSON.stringify(memoryStudioCache, null, 2), 'utf8');
  } catch (err) {
    console.warn('[studio] Could not write local studio store:', err);
  }
}

function buildFallbackStudioPrompt(params: {
  projectMode: 'website' | 'app';
  conversation: Array<{ role: 'user' | 'assistant'; content: string }>;
  generateNow: boolean;
}): {
  stage: 'clarifying' | 'prompt_ready';
  reply: string;
  suggestedQuestions: string[];
  generatedPrompt: string | null;
} {
  const userMessages = params.conversation
    .filter((m) => m.role === 'user')
    .map((m) => m.content.trim())
    .filter(Boolean);
  const combinedBrief = userMessages.join('\n- ');
  const modeLabel = params.projectMode === 'app' ? 'application' : 'website';

  // If this is the very first short message and user didn't click "Generate Build Prompt" yet, ask sharp clarifying questions
  if (!params.generateNow && userMessages.length <= 1 && combinedBrief.length < 180) {
    const questions =
      params.projectMode === 'app'
        ? [
            'Who are the main users (customers, staff, or admins) and do they need login accounts?',
            'What are the top 3 actions a user should complete inside the app?',
            'Do you prefer a web app, Android-style mobile layout, or both, and what brand colors do you like?',
          ]
        : [
            'Who is your target audience and what is the main goal (leads, bookings, portfolio, or online sales)?',
            'Which pages or sections do you need (for example: Hero, Services, Gallery, Pricing, Contact/WhatsApp)?',
            'What visual style or brand colors should the website follow?',
          ];

    return {
      stage: 'clarifying',
      reply: `Great starting point for your ${modeLabel}. To craft a detailed, copy-ready build prompt you can paste into Google AI Studio, Lovable, or Replit, tell me a bit more:\n\n1. ${questions[0]}\n2. ${questions[1]}\n3. ${questions[2]}\n\nAnswer whichever details you have, or click "Generate Build Prompt Now" whenever you are ready.`,
      suggestedQuestions: questions,
      generatedPrompt: null,
    };
  }

  const structuredPrompt = [
    `Build a modern, production-ready, mobile-first ${
      params.projectMode === 'app' ? 'web/mobile application' : 'website'
    } based on the specification below.`,
    '',
    '1. PROJECT OVERVIEW',
    `- Type: ${params.projectMode === 'app' ? 'Application' : 'Website'}`,
    `- Concept & Requirements:\n- ${combinedBrief || `Custom ${modeLabel}`}`,
    '',
    '2. TARGET USERS & CORE GOALS',
    '- Primary audience: Clearly address the target users described above with fast onboarding and intuitive navigation.',
    '- Core conversion / workflow goal: Make the primary user action obvious above the fold on both mobile and desktop.',
    '',
    '3. INFORMATION ARCHITECTURE & SCREENS',
    params.projectMode === 'app'
      ? '- Onboarding / Home Dashboard with clear primary workflow\n- Core interactive module(s) for creating, viewing, and managing records\n- Search, filtering, and clean empty/loading states\n- User profile / settings & responsive bottom navigation on mobile'
      : '- Hero section with clear headline, concise value proposition, and primary CTA\n- Features / Services overview with clean card hierarchy\n- Showcase / Gallery or Case Study section\n- Contact / Inquiry section with direct form or WhatsApp handoff and clean footer',
    '',
    '4. VISUAL DESIGN & RESPONSIVENESS',
    '- Clean, contemporary typography with clear heading-to-body hierarchy and high contrast.',
    '- Mobile-first responsive layout (375px mobile up to 1440px desktop) with accessible 44px touch targets.',
    '- Zero broken images, zero placeholder lorem ipsum, and clean spacing.',
    '',
    '5. TECHNICAL & QUALITY STANDARDS',
    '- Build with React, TypeScript, and Tailwind CSS using clean modular components.',
    '- Validate all user inputs, keep navigation accessible via keyboard, and persist user data safely if accounts/storage are needed.',
    '- Do not hardcode secrets or fake customer reviews/testimonials.',
  ].join('\n');

  return {
    stage: 'prompt_ready',
    reply: `Here is your structured ${modeLabel} build prompt. Copy it below and paste it into Google AI Studio, Lovable, or Replit to start building — or share your project with the Shopcart Studio team on WhatsApp if you want us to build it for you. (Note: Shopcart Studio generates your build prompt; it does not automatically deploy the application.)`,
    suggestedQuestions: [],
    generatedPrompt: structuredPrompt,
  };
}

export function registerStudioRoutes(
  app: express.Express,
  deps: {
    supabaseAnon: SupabaseClient<any> | null;
    supabaseAdmin: SupabaseClient<any> | null;
    requireAdmin: express.RequestHandler;
  }
) {
  const { supabaseAnon, supabaseAdmin, requireAdmin } = deps;

  async function enrichTemplatesWithDigitalProducts(
    db: SupabaseClient<any> | null,
    templates: StudioTemplate[]
  ): Promise<StudioTemplate[]> {
    const linkedIds = Array.from(
      new Set(templates.map((t) => t.digitalProductId?.trim()).filter(Boolean))
    ) as string[];
    if (linkedIds.length === 0 || !db) return templates;

    try {
      const { data, error } = await db
        .from('digital_products')
        .select('id, title, price, original_price, cover_image, purchase_url, is_active')
        .in('id', linkedIds);

      if (error || !Array.isArray(data)) return templates;
      const byId = new Map<string, any>();
      for (const row of data) {
        if (row && row.id) byId.set(String(row.id), row);
      }

      return templates.map((tpl) => {
        const linked = tpl.digitalProductId ? byId.get(tpl.digitalProductId) : null;
        if (!linked) return tpl;
        return {
          ...tpl,
          linkedDigitalProduct: {
            id: String(linked.id),
            title: String(linked.title || ''),
            price: Number(linked.price || 0),
            originalPrice: Number(linked.original_price || linked.price || 0),
            coverImage: String(linked.cover_image || ''),
            purchaseUrl: validateHttpUrl(linked.purchase_url, true).value,
            isActive: linked.is_active !== false,
          },
        };
      });
    } catch {
      return templates;
    }
  }

  async function loadStudioData(db: SupabaseClient<any> | null): Promise<{
    services: StudioService[];
    templates: StudioTemplate[];
    builders: StudioAiBuilder[];
    storageSource: 'supabase' | 'local';
  }> {
    if (db) {
      const [svcRes, tplRes, bldRes] = await Promise.all([
        db.from('studio_services').select('*').order('display_order', { ascending: true }),
        db.from('studio_templates').select('*').order('display_order', { ascending: true }),
        db.from('studio_ai_builders').select('*').order('display_order', { ascending: true }),
      ]);

      if (
        !svcRes.error &&
        !tplRes.error &&
        !bldRes.error &&
        Array.isArray(svcRes.data) &&
        Array.isArray(tplRes.data) &&
        Array.isArray(bldRes.data)
      ) {
        const services = sortByOrder(svcRes.data.map(mapDbService));
        const rawTemplates = sortByOrder(tplRes.data.map(mapDbTemplate));
        const templates = await enrichTemplatesWithDigitalProducts(db, rawTemplates);
        const builders = sortByOrder(bldRes.data.map(mapDbBuilder));
        return { services, templates, builders, storageSource: 'supabase' };
      }

      if (
        (svcRes.error && !isMissingTableError(svcRes.error)) ||
        (tplRes.error && !isMissingTableError(tplRes.error)) ||
        (bldRes.error && !isMissingTableError(bldRes.error))
      ) {
        console.warn(
          '[studio] Supabase query error, falling back to local studio store:',
          svcRes.error?.message || tplRes.error?.message || bldRes.error?.message
        );
      }
    }

    const disk = readDiskStudioStore();
    const enrichedTemplates = await enrichTemplatesWithDigitalProducts(db, disk.templates);
    return {
      services: disk.services,
      templates: enrichedTemplates,
      builders: disk.builders,
      storageSource: 'local',
    };
  }

  // ---------------------------------------------------------------------------
  // PUBLIC: GET /api/studio (active services, templates, AI builders)
  // ---------------------------------------------------------------------------
  app.get('/api/studio', async (_req: Request, res: Response) => {
    try {
      const db = supabaseAdmin || supabaseAnon;
      const data = await loadStudioData(db);
      const activeServices = data.services.filter((s) => s.isActive);
      const activeTemplates = data.templates.filter((t) => t.isActive);
      return res.json({
        success: true,
        services: activeServices.length > 0 ? activeServices : DEFAULT_STUDIO_SERVICES,
        templates: activeTemplates.length > 0 ? activeTemplates : DEFAULT_STUDIO_TEMPLATES,
        builders: data.builders.filter((b) => b.isActive),
        storageSource: data.storageSource,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to load Shopcart Studio catalog.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: POST /api/studio/builder-chat (REAL AI Website & App Code Generation)
  // Pipeline: User idea -> Server Gemini (primary) / Groq (backup) -> Validated
  // responsive HTML/CSS/JS bundle -> Client null-origin sandboxed preview -> Edit -> Export
  // ---------------------------------------------------------------------------
  app.post('/api/studio/builder-chat', async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const rawType = String(body.projectType || 'website').trim();
      const projectType: StudioBuilderProjectType =
        rawType === 'web_app' || rawType === 'android_app' ? rawType : 'website';
      const forceGenerate = Boolean(body.forceGenerate);
      const rawMessages = Array.isArray(body.messages) ? body.messages : [];
      const currentProject =
        body.currentProject && typeof body.currentProject === 'object' ? body.currentProject : null;

      const sanitizedMessages: Array<{ role: 'user' | 'assistant'; content: string }> = rawMessages
        .slice(-14)
        .map((m: any) => ({
          role: m?.role === 'assistant' ? ('assistant' as const) : ('user' as const),
          content: String(m?.content || '').trim().slice(0, 3000),
        }))
        .filter((m) => m.content.length > 0);

      if (sanitizedMessages.length === 0 || !sanitizedMessages.some((m) => m.role === 'user')) {
        return res.status(400).json({
          success: false,
          error: 'Please describe the website or app you want to create.',
        });
      }

      const lastUserText = [...sanitizedMessages]
        .reverse()
        .find((m) => m.role === 'user')?.content || '';
      const userTurnCount = sanitizedMessages.filter((m) => m.role === 'user').length;
      const hasExistingCode = Boolean(
        currentProject &&
          typeof currentProject.html === 'string' &&
          currentProject.html.trim().length > 20
      );

      const looksLikeBuildRequest =
        forceGenerate ||
        hasExistingCode ||
        userTurnCount >= 2 ||
        lastUserText.length >= 75 ||
        /\b(create|build|generate|make|design|code|website|landing|store|shop|portfolio|restaurant|saas|app|dashboard|booking|calculator|tracker|edit|change|update|add|color|theme)\b/i.test(
          lastUserText
        );

      const typeLabel =
        projectType === 'android_app'
          ? 'Android App (interactive mobile-first UI prototype + Kotlin/Jetpack Compose starter code)'
          : projectType === 'web_app'
            ? 'Interactive Web Application (responsive HTML, CSS, and client-side JavaScript app)'
            : 'Responsive Website (clean modern HTML, CSS, and interactive JavaScript)';

      const systemPrompt = [
        'You are Shopcart AI Builder inside Shopcart Studio, a senior full-stack web and app engineer.',
        `Target build type: ${typeLabel}.`,
        '',
        'WORKFLOW RULES:',
        '1. If the user sent only a short greeting (e.g. "hi", "hello") or vague 1-3 word message with no project details AND no existing code exists AND forceGenerate is false:',
        '   - Output ONLY the <<<META>>>...<<<END_META>>> block with stage="clarifying" and a warm, concise reply asking 2-3 practical questions (target audience, key pages/features, preferred style).',
        '2. Whenever the user describes a website/app idea, pastes a template prompt, requests edits to existing code, or asks you to build/generate (or forceGenerate is true):',
        '   - Output <<<META>>> with stage="generated", PLUS <<<HTML>>>, <<<CSS>>>, and <<<JS>>> blocks containing COMPLETE, WORKING, SELF-CONTAINED code.',
        '   - <<<HTML>>> MUST contain clean semantic HTML body markup (NO <!DOCTYPE>, NO <html>, NO <head>, NO external <script src=...>, NO <link rel="stylesheet" href=...>). Keep HTML concise (~60-110 lines) with rich realistic content.',
        '   - <<<CSS>>> MUST contain complete, polished, responsive CSS (~70-120 lines) with mobile-first media queries, clean spacing, WCAG AA contrast, system sans-serif stack, and crisp visual hierarchy.',
        '   - <<<JS>>> MUST contain working vanilla JavaScript (~20-50 lines) for interactive controls (mobile menu toggle, filters/tabs, calculators, cart/form confirmation — never use alert()).',
        '   - Never use broken external image URLs (no unsplash/picsum/placeholder URLs). Use lightweight inline SVG icons or CSS gradients/cards so zero images ever fail to load.',
        '   - When editing existing code, preserve all working sections the user did not ask to remove and apply the exact requested changes cleanly.',
        projectType === 'android_app'
          ? '   - For Android App mode: build <<<HTML>>>/<<<CSS>>>/<<<JS>>> as a compact realistic mobile-screen app (top bar, bottom tabs, interactive list/actions) AND output a concise <<<KOTLIN>>>...<<<END_KOTLIN>>> block (~40-60 lines of Jetpack Compose starter code) plus an honest androidBuildNote in <<<META>>> explaining that native .apk/.aab compilation requires Android Studio / Gradle or Capacitor.'
          : '   - Do not include a <<<KOTLIN>>> block for website/web_app modes.',
        '3. STRICT HONESTY & SECURITY RULES:',
        '   - NEVER claim the website or app has been deployed to a live domain or published to Google Play.',
        '   - Clearly note in your reply that the generated result is live in the sandboxed preview and can be edited or exported as source code.',
        '   - NEVER include external script tags, iframe tags, fetch() calls to private APIs, window.top, or window.parent.',
        '4. LANGUAGE SUPPORT:',
        '   - Automatically detect the user language (English, Malayalam, or Manglish). Write your <<<META>>> "reply", "suggestedQuestions", and visible UI labels in the same language the user prefers while keeping code syntax valid HTML/CSS/JS/Kotlin.',
        '',
        'REQUIRED OUTPUT FORMAT (follow exact delimiters, NO markdown code fences around delimiters):',
        '<<<META>>>',
        '{"stage":"generated","reply":"Brief explanation of what you built and how to customize it.","projectTitle":"Short Project Name","summary":"1-2 sentence overview","pages":["Hero","Features"],"designNotes":"Brief palette & layout note","suggestedQuestions":["Add a dark mode toggle","Change primary color to orange","Add a WhatsApp order button"],"androidBuildNote":""}',
        '<<<END_META>>>',
        '<<<HTML>>>',
        '<!-- complete semantic body HTML here -->',
        '<<<END_HTML>>>',
        '<<<CSS>>>',
        '/* complete responsive CSS here */',
        '<<<END_CSS>>>',
        '<<<JS>>>',
        '// interactive vanilla JS here',
        '<<<END_JS>>>',
        ...(projectType === 'android_app'
          ? ['<<<KOTLIN>>>', '// Kotlin Jetpack Compose starter code here', '<<<END_KOTLIN>>>']
          : []),
      ].join('\n');

      const existingProjectContext = hasExistingCode
        ? [
            'CURRENT GENERATED PROJECT STATE (apply the user’s latest edit instructions to this code and return the complete updated files):',
            `Title: ${String(currentProject.projectTitle || 'Untitled Project').slice(0, 120)}`,
            '--- HTML ---',
            String(currentProject.html || '').slice(0, 18000),
            '--- CSS ---',
            String(currentProject.css || '').slice(0, 14000),
            '--- JS ---',
            String(currentProject.js || '').slice(0, 10000),
          ].join('\n')
        : '';

      const routedMessages: RoutedChatMessage[] = [
        { role: 'system', content: systemPrompt },
        ...(existingProjectContext
          ? [{ role: 'system' as const, content: existingProjectContext }]
          : []),
        ...sanitizedMessages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        ...(looksLikeBuildRequest
          ? [
              {
                role: 'user' as const,
                content: hasExistingCode
                  ? 'Apply my requested changes to the current project and return the updated <<<META>>>, <<<HTML>>>, <<<CSS>>>, and <<<JS>>> blocks now.'
                  : 'Generate the complete responsive code now using the exact <<<META>>>, <<<HTML>>>, <<<CSS>>>, and <<<JS>>> delimiter blocks.',
              },
            ]
          : []),
      ];

      let aiResult;
      try {
        try {
          aiResult = await runRoutedAiChat({
            endpointTag: 'studio-builder-chat',
            messages: routedMessages,
            jsonMode: false,
            maxTokens: 4500,
            timeoutMs: 26000,
          });
        } catch (firstErr: any) {
          // Retry once on transient 5xx / timeout before returning an error
          if (
            firstErr?.primaryReason === 'server_error' ||
            firstErr?.primaryReason === 'timeout' ||
            firstErr?.status >= 500 ||
            firstErr?.status === 408
          ) {
            await new Promise((resolve) => setTimeout(resolve, 400));
            aiResult = await runRoutedAiChat({
              endpointTag: 'studio-builder-chat',
              messages: routedMessages,
              jsonMode: false,
              maxTokens: 4000,
              timeoutMs: 22000,
            });
          } else {
            throw firstErr;
          }
        }
      } catch (aiErr: any) {
        const isMissingKey =
          aiErr?.primaryReason === 'not_configured' ||
          aiErr?.primaryReason === 'invalid_key';
        const safeMsg = isMissingKey
          ? 'AI Builder requires a valid server-side GEMINI_API_KEY environment variable in your deployment settings (Vercel / hosting dashboard). Add GEMINI_API_KEY and redeploy.'
          : aiErr?.safeMessage ||
            aiErr?.message ||
            'AI code generator is temporarily busy. Please try again in a moment.';
        return res.status(isMissingKey ? 503 : 502).json({
          success: false,
          error: safeMsg,
          reason: aiErr?.primaryReason || 'provider_unavailable',
        });
      }

      const rawText = String(aiResult.text || '').trim();

      const extractDelimited = (source: string, tag: string): string => {
        const startToken = `<<<${tag}>>>`;
        const endToken = `<<<END_${tag}>>>`;
        const startIdx = source.indexOf(startToken);
        if (startIdx === -1) return '';
        const contentStart = startIdx + startToken.length;
        const endIdx = source.indexOf(endToken, contentStart);
        const extracted = endIdx === -1 ? source.slice(contentStart) : source.slice(contentStart, endIdx);
        return extracted
          .replace(/^```(?:[a-zA-Z0-9_-]+)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
      };

      const extractCodeFence = (source: string, langs: string[]): string => {
        for (const lang of langs) {
          const re = new RegExp(`\\\`\\\`\\\`${lang}\\s*([\\s\\S]*?)\\\`\\\`\\\``, 'i');
          const m = source.match(re);
          if (m && m[1]?.trim()) return m[1].trim();
        }
        return '';
      };

      let parsed: any = null;
      let rawHtml = extractDelimited(rawText, 'HTML');
      let rawCss = extractDelimited(rawText, 'CSS');
      let rawJs = extractDelimited(rawText, 'JS');
      let rawKotlin = extractDelimited(rawText, 'KOTLIN');

      const rawMetaBlock = extractDelimited(rawText, 'META');
      if (rawMetaBlock) {
        try {
          parsed = JSON.parse(rawMetaBlock);
        } catch {
          const match = rawMetaBlock.match(/\{[\s\S]*\}/);
          if (match) {
            try {
              parsed = JSON.parse(match[0]);
            } catch {
              parsed = null;
            }
          }
        }
      }

      // Fallback 1: Full JSON response format
      if (!parsed && !rawHtml) {
        const cleanedJson = rawText
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        try {
          parsed = JSON.parse(cleanedJson);
        } catch {
          const match = cleanedJson.match(/\{[\s\S]*\}/);
          if (match) {
            try {
              parsed = JSON.parse(match[0]);
            } catch {
              parsed = null;
            }
          }
        }
      }

      // Fallback 2: Standard markdown code fences (```html, ```css, ```js, ```kotlin)
      if (!rawHtml) {
        rawHtml =
          typeof parsed?.project?.html === 'string'
            ? parsed.project.html
            : extractCodeFence(rawText, ['html', 'htm']);
      }
      if (!rawCss) {
        rawCss =
          typeof parsed?.project?.css === 'string'
            ? parsed.project.css
            : extractCodeFence(rawText, ['css']);
      }
      if (!rawJs) {
        rawJs =
          typeof parsed?.project?.js === 'string'
            ? parsed.project.js
            : extractCodeFence(rawText, ['javascript', 'js']);
      }
      if (!rawKotlin && projectType === 'android_app') {
        rawKotlin =
          typeof parsed?.project?.androidStarterCode === 'string'
            ? parsed.project.androidStarterCode
            : extractCodeFence(rawText, ['kotlin', 'kt']);
      }

      // If AI returned a plain clarifying conversational reply with no code blocks
      if (!parsed && !rawHtml) {
        parsed = {
          stage: 'clarifying',
          reply: rawText.slice(0, 2000),
          suggestedQuestions: [],
        };
      }

      const metaSource =
        parsed?.project && typeof parsed.project === 'object' ? parsed.project : parsed || {};

      // If the model embedded <style> or <script> inside <<<HTML>>>, split them cleanly
      if (rawCss.length < 30) {
        const styleMatches = Array.from(rawHtml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi));
        if (styleMatches.length > 0) {
          rawCss = styleMatches.map((m) => m[1].trim()).filter(Boolean).join('\n\n');
          rawHtml = rawHtml.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').trim();
        }
      }
      if (rawJs.length < 10) {
        const scriptMatches = Array.from(rawHtml.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi));
        if (scriptMatches.length > 0) {
          rawJs = scriptMatches.map((m) => m[1].trim()).filter(Boolean).join('\n\n');
          rawHtml = rawHtml.replace(/<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/gi, '').trim();
        }
      }

      const htmlCode = sanitizeServerGeneratedCode(rawHtml, 60000);
      const cssCode = sanitizeServerGeneratedCode(rawCss, 40000);
      const jsCode = sanitizeServerGeneratedCode(rawJs, 30000);

      let validatedProject: GeneratedProjectBundle | null = null;
      if (htmlCode.length > 15) {
        const prevVersion = Number(currentProject?.version || 0);
        const pages = Array.isArray(metaSource.pages)
          ? metaSource.pages
              .map((p: any) => String(p || '').trim())
              .filter(Boolean)
              .slice(0, 12)
          : [];

        const resolvedTitle = String(
          metaSource.projectTitle || currentProject?.projectTitle || 'Custom Studio Project'
        )
          .trim()
          .slice(0, 120);
        const safeComposeClass = resolvedTitle.replace(/[^a-zA-Z0-9]/g, '').slice(0, 28) || 'ShopcartApp';
        const fallbackKotlin = [
          'package com.shopcart.studio.app',
          '',
          'import android.os.Bundle',
          'import androidx.activity.ComponentActivity',
          'import androidx.activity.compose.setContent',
          'import androidx.compose.foundation.layout.*',
          'import androidx.compose.material3.*',
          'import androidx.compose.runtime.*',
          'import androidx.compose.ui.Modifier',
          'import androidx.compose.ui.graphics.Color',
          'import androidx.compose.ui.unit.dp',
          '',
          `class MainActivity : ComponentActivity() {`,
          '    override fun onCreate(savedInstanceState: Bundle?) {',
          '        super.onCreate(savedInstanceState)',
          `        setContent { ${safeComposeClass}Screen() }`,
          '    }',
          '}',
          '',
          '@OptIn(ExperimentalMaterial3Api::class)',
          '@Composable',
          `fun ${safeComposeClass}Screen() {`,
          `    val tabs = listOf(${(pages.length > 0 ? pages.slice(0, 4) : ['Home', 'Explore', 'Saved', 'Profile']).map((p) => `"${p.replace(/"/g, '')}"`).join(', ')})`,
          '    var selectedTab by remember { mutableIntStateOf(0) }',
          '    Scaffold(',
          '        topBar = {',
          `            TopAppBar(title = { Text("${resolvedTitle.replace(/"/g, '')}") })`,
          '        },',
          '        bottomBar = {',
          '            NavigationBar {',
          '                tabs.forEachIndexed { index, label ->',
          '                    NavigationBarItem(',
          '                        selected = selectedTab == index,',
          '                        onClick = { selectedTab = index },',
          '                        icon = { Text(label.take(1)) },',
          '                        label = { Text(label) }',
          '                    )',
          '                }',
          '            }',
          '        }',
          '    ) { padding ->',
          '        Column(modifier = Modifier.padding(padding).padding(16.dp)) {',
          `            Text(tabs[selectedTab], style = MaterialTheme.typography.headlineSmall, color = Color(0xFFF28C28))`,
          '            Spacer(modifier = Modifier.height(8.dp))',
          `            Text("${String(metaSource.summary || 'Starter Jetpack Compose layout generated by Shopcart Studio.').replace(/"/g, '').slice(0, 180)}")`,
          '        }',
          '    }',
          '}',
        ].join('\n');

        validatedProject = {
          projectTitle: resolvedTitle,
          projectType,
          summary: String(metaSource.summary || '').trim().slice(0, 500),
          pages,
          designNotes: String(metaSource.designNotes || '').trim().slice(0, 600),
          html: htmlCode,
          css: cssCode,
          js: jsCode,
          androidStarterCode:
            projectType === 'android_app'
              ? (String(rawKotlin || '').trim() || fallbackKotlin).slice(0, 20000)
              : '',
          androidBuildNote:
            projectType === 'android_app'
              ? String(
                  metaSource.androidBuildNote ||
                    parsed?.androidBuildNote ||
                    'Shopcart Studio generates an interactive mobile preview and exportable Kotlin/web source code. Native APK/AAB compilation requires Android Studio, Gradle, or Capacitor on a local/CI build machine.'
                )
                  .trim()
                  .slice(0, 600)
              : '',
          generatedAt: new Date().toISOString(),
          version: prevVersion + 1,
        };
      }

      const stage = validatedProject ? 'generated' : 'clarifying';
      const reply =
        typeof parsed?.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : validatedProject
            ? `I have generated "${validatedProject.projectTitle}" in the sandboxed live preview. Review it on Desktop or Mobile, request any design or feature changes in chat, or export the source code when ready.`
            : 'Tell me a bit more about what you want to create — who it is for, the main pages or features you need, and your preferred style.';

      const suggestedQuestions = Array.isArray(parsed?.suggestedQuestions)
        ? parsed.suggestedQuestions
            .map((q: any) => String(q || '').trim())
            .filter(Boolean)
            .slice(0, 4)
        : [];

      return res.json({
        success: true,
        stage,
        reply,
        suggestedQuestions,
        project: validatedProject,
        provider: aiResult.provider,
        model: aiResult.model,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Unable to process AI Builder request.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PUBLIC: POST /api/studio/prompt-chat (AI Creation Studio Prompt Architect)
  // Uses existing server-side Gemini (primary) -> Groq (backup) -> structured fallback
  // ---------------------------------------------------------------------------
  app.post('/api/studio/prompt-chat', async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const projectMode: 'website' | 'app' = body.projectMode === 'app' ? 'app' : 'website';
      const generateNow = Boolean(body.generateNow);
      const rawMessages = Array.isArray(body.messages) ? body.messages : [];

      const sanitizedMessages: Array<{ role: 'user' | 'assistant'; content: string }> = rawMessages
        .slice(-14)
        .map((m: any) => ({
          role: m?.role === 'assistant' ? ('assistant' as const) : ('user' as const),
          content: String(m?.content || '').trim().slice(0, 2000),
        }))
        .filter((m) => m.content.length > 0);

      if (sanitizedMessages.length === 0 || !sanitizedMessages.some((m) => m.role === 'user')) {
        return res.status(400).json({
          success: false,
          error: 'Please describe your website or app idea first.',
        });
      }

      const userTurnCount = sanitizedMessages.filter((m) => m.role === 'user').length;
      const shouldForcePrompt = generateNow || userTurnCount >= 2;

      const systemPrompt = [
        'You are the Shopcart Studio AI Prompt Architect inside Shopcart Studio.',
        `The user wants to create a ${projectMode === 'app' ? 'software/mobile/web application' : 'website'}.`,
        'Your job is to:',
        '1. If this is the first user turn and key details are still missing (and generateNow is false), ask 2 to 4 concise, practical follow-up questions about target audience, core pages/features, visual style, or user accounts so you can write a far stronger build prompt.',
        '2. Once the user answers or asks to generate the prompt (or generateNow is true), generate a thorough, well-structured, copy-ready building prompt that the user can paste into external AI builders such as Google AI Studio, Lovable, or Replit.',
        '3. Strict honesty rules:',
        '   - NEVER pretend you have already created, hosted, or deployed a live website or app.',
        '   - NEVER claim external AI builders offer unlimited free usage.',
        '   - NEVER invent fake prices, fake client testimonials, or fake guarantees.',
        '   - Keep tone crisp, helpful, and professional.',
        '',
        'Return ONLY a valid JSON object matching this exact schema:',
        '{',
        '  "stage": "clarifying" | "prompt_ready",',
        '  "reply": "Concise conversational message to the user",',
        '  "suggestedQuestions": ["optional short follow-up questions when clarifying"],',
        '  "generatedPrompt": "Complete structured prompt text when stage is prompt_ready, otherwise null"',
        '}',
      ].join('\n');

      const routedMessages: RoutedChatMessage[] = [
        { role: 'system', content: systemPrompt },
        ...sanitizedMessages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        ...(shouldForcePrompt
          ? [
              {
                role: 'user' as const,
                content:
                  'Please generate the final, comprehensive, structured build prompt now based on everything discussed above. Return stage "prompt_ready" with the full copyable prompt in generatedPrompt.',
              },
            ]
          : []),
      ];

      try {
        const aiResult = await runRoutedAiChat({
          endpointTag: 'studio-prompt-chat',
          messages: routedMessages,
          jsonMode: true,
          maxTokens: 1600,
          temperature: 0.4,
          timeoutMs: 22000,
        });

        let parsed: any = null;
        try {
          parsed = JSON.parse(aiResult.text.trim());
        } catch {
          const match = aiResult.text.match(/\{[\s\S]*\}/);
          if (match) {
            parsed = JSON.parse(match[0]);
          }
        }

        if (parsed && typeof parsed === 'object') {
          const stage = parsed.stage === 'prompt_ready' ? 'prompt_ready' : 'clarifying';
          const generatedPrompt =
            typeof parsed.generatedPrompt === 'string' && parsed.generatedPrompt.trim()
              ? parsed.generatedPrompt.trim()
              : null;
          const reply =
            typeof parsed.reply === 'string' && parsed.reply.trim()
              ? parsed.reply.trim()
              : stage === 'prompt_ready'
                ? 'Your build-ready prompt is ready to copy and use in your preferred AI builder.'
                : 'Tell me a little more about your audience, must-have features, and preferred style.';
          const suggestedQuestions = Array.isArray(parsed.suggestedQuestions)
            ? parsed.suggestedQuestions
                .map((q: any) => String(q || '').trim())
                .filter(Boolean)
                .slice(0, 4)
            : [];

          return res.json({
            success: true,
            stage: generatedPrompt ? 'prompt_ready' : stage,
            reply,
            suggestedQuestions,
            generatedPrompt,
            provider: aiResult.provider,
            model: aiResult.model,
          });
        }
      } catch (aiErr: any) {
        console.warn('[studio/prompt-chat] Routed AI unavailable, using structured prompt fallback:', aiErr?.message);
      }

      const fallback = buildFallbackStudioPrompt({
        projectMode,
        conversation: sanitizedMessages,
        generateNow: shouldForcePrompt,
      });

      return res.json({
        success: true,
        ...fallback,
        provider: 'studio-structured-fallback',
        model: null,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Unable to process Studio AI prompt request.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: GET /api/admin/studio (all services, templates, builders including inactive)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/studio', requireAdmin, async (req: Request, res: Response) => {
    try {
      const db = (req as any).adminSupabase || supabaseAdmin || supabaseAnon;
      const data = await loadStudioData(db);
      return res.json({
        success: true,
        ...data,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to load admin Studio data.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: SERVICES CRUD (/api/admin/studio/services)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/studio/services', requireAdmin, async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const title = String(body.title || '').trim();
      if (!title || title.length > 120) {
        return res.status(400).json({ error: 'Service title is required (max 120 characters).' });
      }
      const category: StudioServiceCategory = body.category === 'app' ? 'app' : 'website';
      const now = new Date().toISOString();
      const id = `svc-${category}-${crypto.randomBytes(4).toString('hex')}`;
      const slug = `${slugify(title)}-${crypto.randomBytes(2).toString('hex')}`;
      const deliverables = normalizeStringList(body.deliverables);
      const shortDescription = String(body.shortDescription || '').trim().slice(0, 600);
      const whatsappMessage =
        String(body.whatsappMessage || '').trim().slice(0, 400) ||
        `Hello Shopcart Studio, I want to build a ${title}. Please share the details and pricing.`;
      const displayOrder = Number.isFinite(Number(body.displayOrder)) ? Number(body.displayOrder) : 0;
      const isFeatured = Boolean(body.isFeatured);
      const isActive = body.isActive !== false;

      const db = (req as any).adminSupabase || supabaseAdmin;
      if (db) {
        const { data, error } = await db
          .from('studio_services')
          .insert({
            id,
            slug,
            category,
            title,
            short_description: shortDescription,
            deliverables,
            whatsapp_message: whatsappMessage,
            is_featured: isFeatured,
            is_active: isActive,
            display_order: displayOrder,
            created_at: now,
            updated_at: now,
          })
          .select('*')
          .single();

        if (!error && data) {
          return res.status(201).json({ success: true, service: mapDbService(data), storageSource: 'supabase' });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const store = readDiskStudioStore();
      const created: StudioService = {
        id,
        slug,
        category,
        title,
        shortDescription,
        deliverables,
        whatsappMessage,
        isFeatured,
        isActive,
        displayOrder,
        createdAt: now,
        updatedAt: now,
      };
      store.services.push(created);
      writeDiskStudioStore(store);
      return res.status(201).json({ success: true, service: created, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to create Studio service.' });
    }
  });

  app.patch('/api/admin/studio/services/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) return res.status(400).json({ error: 'Service ID is required.' });
      const body = req.body || {};
      const now = new Date().toISOString();

      const dbUpdates: Record<string, any> = { updated_at: now };
      if (body.title !== undefined) {
        const cleanTitle = String(body.title).trim();
        if (!cleanTitle || cleanTitle.length > 120) {
          return res.status(400).json({ error: 'Service title must be 1–120 characters.' });
        }
        dbUpdates.title = cleanTitle;
      }
      if (body.category !== undefined) {
        dbUpdates.category = body.category === 'app' ? 'app' : 'website';
      }
      if (body.shortDescription !== undefined) {
        dbUpdates.short_description = String(body.shortDescription).trim().slice(0, 600);
      }
      if (body.deliverables !== undefined) {
        dbUpdates.deliverables = normalizeStringList(body.deliverables);
      }
      if (body.whatsappMessage !== undefined) {
        dbUpdates.whatsapp_message = String(body.whatsappMessage).trim().slice(0, 400);
      }
      if (body.isFeatured !== undefined) dbUpdates.is_featured = Boolean(body.isFeatured);
      if (body.isActive !== undefined) dbUpdates.is_active = Boolean(body.isActive);
      if (body.displayOrder !== undefined && Number.isFinite(Number(body.displayOrder))) {
        dbUpdates.display_order = Number(body.displayOrder);
      }

      const db = (req as any).adminSupabase || supabaseAdmin;
      if (db) {
        const { data, error } = await db
          .from('studio_services')
          .update(dbUpdates)
          .eq('id', id)
          .select('*')
          .maybeSingle();

        if (!error && data) {
          return res.json({ success: true, service: mapDbService(data), storageSource: 'supabase' });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const store = readDiskStudioStore();
      const idx = store.services.findIndex((s) => s.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Service not found.' });
      const prev = store.services[idx];
      const updated: StudioService = {
        ...prev,
        title: dbUpdates.title ?? prev.title,
        category: dbUpdates.category ?? prev.category,
        shortDescription: dbUpdates.short_description ?? prev.shortDescription,
        deliverables: dbUpdates.deliverables ?? prev.deliverables,
        whatsappMessage: dbUpdates.whatsapp_message ?? prev.whatsappMessage,
        isFeatured: dbUpdates.is_featured ?? prev.isFeatured,
        isActive: dbUpdates.is_active ?? prev.isActive,
        displayOrder: dbUpdates.display_order ?? prev.displayOrder,
        updatedAt: now,
      };
      store.services[idx] = updated;
      writeDiskStudioStore(store);
      return res.json({ success: true, service: updated, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update Studio service.' });
    }
  });

  app.delete('/api/admin/studio/services/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) return res.status(400).json({ error: 'Service ID is required.' });

      const db = (req as any).adminSupabase || supabaseAdmin;
      if (db) {
        const { error } = await db.from('studio_services').delete().eq('id', id);
        if (!error) return res.json({ success: true, id, storageSource: 'supabase' });
        if (!isMissingTableError(error)) return res.status(400).json({ error: error.message });
      }

      const store = readDiskStudioStore();
      store.services = store.services.filter((s) => s.id !== id);
      writeDiskStudioStore(store);
      return res.json({ success: true, id, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete Studio service.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: TEMPLATES & PROMPTS CRUD (/api/admin/studio/templates)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/studio/templates', requireAdmin, async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const title = String(body.title || '').trim();
      if (!title || title.length > 140) {
        return res.status(400).json({ error: 'Template title is required (max 140 characters).' });
      }
      const rawCat = String(body.category || 'Business Website').trim();
      if (!VALID_TEMPLATE_CATEGORIES.has(rawCat)) {
        return res.status(400).json({ error: 'Invalid Studio template category.' });
      }
      const pricingTier: StudioTemplateTier = body.pricingTier === 'premium' ? 'premium' : 'free';

      const previewImageCheck = validateImageUrl(body.previewImage, true);
      if (!previewImageCheck.valid) {
        return res.status(400).json({ error: 'Preview image must be a valid http(s) or relative image URL.' });
      }
      const previewUrlCheck = validateHttpUrl(body.previewUrl, true);
      if (!previewUrlCheck.valid) {
        return res.status(400).json({ error: 'Preview URL must start with http:// or https://.' });
      }
      const downloadUrlCheck = validateHttpUrl(body.downloadUrl, true);
      if (!downloadUrlCheck.valid) {
        return res.status(400).json({ error: 'Download URL must start with http:// or https://.' });
      }

      const now = new Date().toISOString();
      const id = `tpl-${crypto.randomBytes(5).toString('hex')}`;
      const slug = `${slugify(title)}-${crypto.randomBytes(2).toString('hex')}`;
      const shortDescription = String(body.shortDescription || '').trim().slice(0, 600);
      const promptContent = String(body.promptContent || '').trim().slice(0, 8000);
      const previewHtml = sanitizeServerGeneratedCode(body.previewHtml || '', 60000);
      const digitalProductId = String(body.digitalProductId || '').trim().slice(0, 120);
      const displayOrder = Number.isFinite(Number(body.displayOrder)) ? Number(body.displayOrder) : 0;
      const isFeatured = Boolean(body.isFeatured);
      const isActive = body.isActive !== false;

      const db = (req as any).adminSupabase || supabaseAdmin;
      if (db) {
        const insertPayload: Record<string, any> = {
          id,
          slug,
          title,
          category: rawCat,
          short_description: shortDescription,
          preview_image: previewImageCheck.value,
          preview_url: previewUrlCheck.value,
          preview_html: previewHtml,
          pricing_tier: pricingTier,
          prompt_content: promptContent,
          download_url: downloadUrlCheck.value,
          digital_product_id: digitalProductId,
          is_featured: isFeatured,
          is_active: isActive,
          display_order: displayOrder,
          created_at: now,
          updated_at: now,
        };
        let { data, error } = await db
          .from('studio_templates')
          .insert(insertPayload)
          .select('*')
          .single();

        // Graceful compatibility if older Supabase schema does not yet have preview_html column
        if (error && String(error.message || '').toLowerCase().includes('preview_html')) {
          delete insertPayload.preview_html;
          const retry = await db.from('studio_templates').insert(insertPayload).select('*').single();
          data = retry.data;
          error = retry.error;
        }

        if (!error && data) {
          const [enriched] = await enrichTemplatesWithDigitalProducts(db, [mapDbTemplate(data)]);
          return res.status(201).json({ success: true, template: enriched, storageSource: 'supabase' });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const store = readDiskStudioStore();
      const created: StudioTemplate = {
        id,
        slug,
        title,
        category: rawCat as StudioTemplateCategory,
        shortDescription,
        previewImage: previewImageCheck.value,
        previewUrl: previewUrlCheck.value,
        previewHtml,
        pricingTier,
        promptContent,
        downloadUrl: downloadUrlCheck.value,
        digitalProductId,
        isFeatured,
        isActive,
        displayOrder,
        createdAt: now,
        updatedAt: now,
      };
      store.templates.push(created);
      writeDiskStudioStore(store);
      const [enriched] = await enrichTemplatesWithDigitalProducts(supabaseAdmin || supabaseAnon, [created]);
      return res.status(201).json({ success: true, template: enriched, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to create Studio template.' });
    }
  });

  app.patch('/api/admin/studio/templates/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) return res.status(400).json({ error: 'Template ID is required.' });
      const body = req.body || {};
      const now = new Date().toISOString();

      const dbUpdates: Record<string, any> = { updated_at: now };
      if (body.title !== undefined) {
        const cleanTitle = String(body.title).trim();
        if (!cleanTitle || cleanTitle.length > 140) {
          return res.status(400).json({ error: 'Template title must be 1–140 characters.' });
        }
        dbUpdates.title = cleanTitle;
      }
      if (body.category !== undefined) {
        const rawCat = String(body.category).trim();
        if (!VALID_TEMPLATE_CATEGORIES.has(rawCat)) {
          return res.status(400).json({ error: 'Invalid Studio template category.' });
        }
        dbUpdates.category = rawCat;
      }
      if (body.shortDescription !== undefined) {
        dbUpdates.short_description = String(body.shortDescription).trim().slice(0, 600);
      }
      if (body.previewImage !== undefined) {
        const check = validateImageUrl(body.previewImage, true);
        if (!check.valid) return res.status(400).json({ error: 'Invalid preview image URL.' });
        dbUpdates.preview_image = check.value;
      }
      if (body.previewUrl !== undefined) {
        const check = validateHttpUrl(body.previewUrl, true);
        if (!check.valid) return res.status(400).json({ error: 'Preview URL must start with http:// or https://.' });
        dbUpdates.preview_url = check.value;
      }
      if (body.previewHtml !== undefined) {
        dbUpdates.preview_html = sanitizeServerGeneratedCode(body.previewHtml, 60000);
      }
      if (body.pricingTier !== undefined) {
        dbUpdates.pricing_tier = body.pricingTier === 'premium' ? 'premium' : 'free';
      }
      if (body.promptContent !== undefined) {
        dbUpdates.prompt_content = String(body.promptContent).trim().slice(0, 8000);
      }
      if (body.downloadUrl !== undefined) {
        const check = validateHttpUrl(body.downloadUrl, true);
        if (!check.valid) return res.status(400).json({ error: 'Download URL must start with http:// or https://.' });
        dbUpdates.download_url = check.value;
      }
      if (body.digitalProductId !== undefined) {
        dbUpdates.digital_product_id = String(body.digitalProductId).trim().slice(0, 120);
      }
      if (body.isFeatured !== undefined) dbUpdates.is_featured = Boolean(body.isFeatured);
      if (body.isActive !== undefined) dbUpdates.is_active = Boolean(body.isActive);
      if (body.displayOrder !== undefined && Number.isFinite(Number(body.displayOrder))) {
        dbUpdates.display_order = Number(body.displayOrder);
      }

      const db = (req as any).adminSupabase || supabaseAdmin;
      if (db) {
        let { data, error } = await db
          .from('studio_templates')
          .update(dbUpdates)
          .eq('id', id)
          .select('*')
          .maybeSingle();

        if (error && String(error.message || '').toLowerCase().includes('preview_html')) {
          const fallbackUpdates = { ...dbUpdates };
          delete fallbackUpdates.preview_html;
          const retry = await db
            .from('studio_templates')
            .update(fallbackUpdates)
            .eq('id', id)
            .select('*')
            .maybeSingle();
          data = retry.data;
          error = retry.error;
        }

        if (!error && data) {
          const [enriched] = await enrichTemplatesWithDigitalProducts(db, [mapDbTemplate(data)]);
          return res.json({ success: true, template: enriched, storageSource: 'supabase' });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const store = readDiskStudioStore();
      const idx = store.templates.findIndex((t) => t.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Template not found.' });
      const prev = store.templates[idx];
      const updated: StudioTemplate = {
        ...prev,
        title: dbUpdates.title ?? prev.title,
        category: (dbUpdates.category as StudioTemplateCategory) ?? prev.category,
        shortDescription: dbUpdates.short_description ?? prev.shortDescription,
        previewImage: dbUpdates.preview_image ?? prev.previewImage,
        previewUrl: dbUpdates.preview_url ?? prev.previewUrl,
        previewHtml: dbUpdates.preview_html ?? prev.previewHtml,
        pricingTier: (dbUpdates.pricing_tier as StudioTemplateTier) ?? prev.pricingTier,
        promptContent: dbUpdates.prompt_content ?? prev.promptContent,
        downloadUrl: dbUpdates.download_url ?? prev.downloadUrl,
        digitalProductId: dbUpdates.digital_product_id ?? prev.digitalProductId,
        isFeatured: dbUpdates.is_featured ?? prev.isFeatured,
        isActive: dbUpdates.is_active ?? prev.isActive,
        displayOrder: dbUpdates.display_order ?? prev.displayOrder,
        updatedAt: now,
      };
      store.templates[idx] = updated;
      writeDiskStudioStore(store);
      const [enriched] = await enrichTemplatesWithDigitalProducts(supabaseAdmin || supabaseAnon, [updated]);
      return res.json({ success: true, template: enriched, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update Studio template.' });
    }
  });

  app.delete('/api/admin/studio/templates/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) return res.status(400).json({ error: 'Template ID is required.' });

      const db = (req as any).adminSupabase || supabaseAdmin;
      if (db) {
        const { error } = await db.from('studio_templates').delete().eq('id', id);
        if (!error) return res.json({ success: true, id, storageSource: 'supabase' });
        if (!isMissingTableError(error)) return res.status(400).json({ error: error.message });
      }

      const store = readDiskStudioStore();
      store.templates = store.templates.filter((t) => t.id !== id);
      writeDiskStudioStore(store);
      return res.json({ success: true, id, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete Studio template.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: EXTERNAL AI BUILDERS CRUD (/api/admin/studio/builders)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/studio/builders', requireAdmin, async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const name = String(body.name || '').trim();
      if (!name || name.length > 80) {
        return res.status(400).json({ error: 'AI Builder name is required (max 80 characters).' });
      }
      const launchUrlCheck = validateHttpUrl(body.launchUrl, false);
      if (!launchUrlCheck.valid) {
        return res.status(400).json({ error: 'A valid http:// or https:// launch URL is required.' });
      }

      const now = new Date().toISOString();
      const id = `builder-${crypto.randomBytes(4).toString('hex')}`;
      const slug = `${slugify(name)}-${crypto.randomBytes(2).toString('hex')}`;
      const tagline = String(body.tagline || '').trim().slice(0, 140);
      const description = String(body.description || '').trim().slice(0, 400);
      const usageNote =
        String(body.usageNote || '').trim().slice(0, 260) ||
        'Third-party platform. Check the provider for current account requirements and usage limits.';
      const displayOrder = Number.isFinite(Number(body.displayOrder)) ? Number(body.displayOrder) : 0;
      const isActive = body.isActive !== false;

      const db = (req as any).adminSupabase || supabaseAdmin;
      if (db) {
        const { data, error } = await db
          .from('studio_ai_builders')
          .insert({
            id,
            slug,
            name,
            tagline,
            description,
            launch_url: launchUrlCheck.value,
            usage_note: usageNote,
            display_order: displayOrder,
            is_active: isActive,
            created_at: now,
            updated_at: now,
          })
          .select('*')
          .single();

        if (!error && data) {
          return res.status(201).json({ success: true, builder: mapDbBuilder(data), storageSource: 'supabase' });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const store = readDiskStudioStore();
      const created: StudioAiBuilder = {
        id,
        slug,
        name,
        tagline,
        description,
        launchUrl: launchUrlCheck.value,
        usageNote,
        displayOrder,
        isActive,
        createdAt: now,
        updatedAt: now,
      };
      store.builders.push(created);
      writeDiskStudioStore(store);
      return res.status(201).json({ success: true, builder: created, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to add external AI builder.' });
    }
  });

  app.patch('/api/admin/studio/builders/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) return res.status(400).json({ error: 'Builder ID is required.' });
      const body = req.body || {};
      const now = new Date().toISOString();

      const dbUpdates: Record<string, any> = { updated_at: now };
      if (body.name !== undefined) {
        const cleanName = String(body.name).trim();
        if (!cleanName || cleanName.length > 80) {
          return res.status(400).json({ error: 'Builder name must be 1–80 characters.' });
        }
        dbUpdates.name = cleanName;
      }
      if (body.tagline !== undefined) dbUpdates.tagline = String(body.tagline).trim().slice(0, 140);
      if (body.description !== undefined) dbUpdates.description = String(body.description).trim().slice(0, 400);
      if (body.launchUrl !== undefined) {
        const check = validateHttpUrl(body.launchUrl, false);
        if (!check.valid) return res.status(400).json({ error: 'Launch URL must start with http:// or https://.' });
        dbUpdates.launch_url = check.value;
      }
      if (body.usageNote !== undefined) dbUpdates.usage_note = String(body.usageNote).trim().slice(0, 260);
      if (body.isActive !== undefined) dbUpdates.is_active = Boolean(body.isActive);
      if (body.displayOrder !== undefined && Number.isFinite(Number(body.displayOrder))) {
        dbUpdates.display_order = Number(body.displayOrder);
      }

      const db = (req as any).adminSupabase || supabaseAdmin;
      if (db) {
        const { data, error } = await db
          .from('studio_ai_builders')
          .update(dbUpdates)
          .eq('id', id)
          .select('*')
          .maybeSingle();

        if (!error && data) {
          return res.json({ success: true, builder: mapDbBuilder(data), storageSource: 'supabase' });
        }
        if (error && !isMissingTableError(error)) {
          return res.status(400).json({ error: error.message });
        }
      }

      const store = readDiskStudioStore();
      const idx = store.builders.findIndex((b) => b.id === id);
      if (idx === -1) return res.status(404).json({ error: 'AI Builder not found.' });
      const prev = store.builders[idx];
      const updated: StudioAiBuilder = {
        ...prev,
        name: dbUpdates.name ?? prev.name,
        tagline: dbUpdates.tagline ?? prev.tagline,
        description: dbUpdates.description ?? prev.description,
        launchUrl: dbUpdates.launch_url ?? prev.launchUrl,
        usageNote: dbUpdates.usage_note ?? prev.usageNote,
        isActive: dbUpdates.is_active ?? prev.isActive,
        displayOrder: dbUpdates.display_order ?? prev.displayOrder,
        updatedAt: now,
      };
      store.builders[idx] = updated;
      writeDiskStudioStore(store);
      return res.json({ success: true, builder: updated, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update external AI builder.' });
    }
  });

  app.delete('/api/admin/studio/builders/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) return res.status(400).json({ error: 'Builder ID is required.' });

      const db = (req as any).adminSupabase || supabaseAdmin;
      if (db) {
        const { error } = await db.from('studio_ai_builders').delete().eq('id', id);
        if (!error) return res.json({ success: true, id, storageSource: 'supabase' });
        if (!isMissingTableError(error)) return res.status(400).json({ error: error.message });
      }

      const store = readDiskStudioStore();
      store.builders = store.builders.filter((b) => b.id !== id);
      writeDiskStudioStore(store);
      return res.json({ success: true, id, storageSource: 'local' });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete external AI builder.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADMIN: POST /api/admin/studio/upload-image (Template preview image upload)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/studio/upload-image', requireAdmin, async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, fileName } = req.body || {};
      const raw = String(imageBase64 || '').trim();
      const match = raw.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
      const effectiveMime = (match?.[1] || String(mimeType || '')).toLowerCase();
      const base64Data = match?.[2] || raw;

      const allowedMimes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
      if (!allowedMimes.has(effectiveMime) || !base64Data) {
        return res.status(400).json({ error: 'Only JPG, PNG, and WEBP image uploads are supported.' });
      }

      const buffer = Buffer.from(base64Data, 'base64');
      if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
        return res.status(400).json({ error: 'Image must be between 1 byte and 8MB.' });
      }

      const ext = effectiveMime.includes('png') ? 'png' : effectiveMime.includes('webp') ? 'webp' : 'jpg';
      const safeStem = slugify(String(fileName || 'studio-preview').replace(/\.[^/.]+$/, '')).slice(0, 40);
      const storageFile = `studio/templates/${Date.now()}-${safeStem}-${crypto.randomBytes(3).toString('hex')}.${ext}`;

      const db = (req as any).adminSupabase || supabaseAdmin;
      if (db) {
        const { error: uploadErr } = await db.storage
          .from('product-images')
          .upload(storageFile, buffer, { contentType: effectiveMime, upsert: false });

        if (!uploadErr) {
          const { data: pubData } = db.storage.from('product-images').getPublicUrl(storageFile);
          if (pubData?.publicUrl) {
            return res.json({ success: true, url: pubData.publicUrl, storageSource: 'supabase' });
          }
        }
      }

      if (!isServerlessRuntime) {
        fs.mkdirSync(STUDIO_UPLOADS_DIR, { recursive: true });
        const localName = `${Date.now()}-${safeStem}.${ext}`;
        fs.writeFileSync(path.join(STUDIO_UPLOADS_DIR, localName), buffer);
        return res.json({
          success: true,
          url: `/uploads/studio/${localName}`,
          storageSource: 'local',
        });
      }

      return res.status(503).json({
        error: 'Storage upload unavailable in serverless mode without Supabase Storage access.',
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to upload template preview image.' });
    }
  });
}
