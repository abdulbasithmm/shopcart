import type {
  StudioAiBuilder,
  StudioProjectType,
  StudioService,
  StudioTemplate,
  StudioTemplateCategory,
} from '../types';

export const STUDIO_TEMPLATE_CATEGORIES: readonly StudioTemplateCategory[] = [
  'Website Templates',
  'E-commerce Templates',
  'Portfolio Templates',
  'App UI Templates',
  'Dashboard Templates',
  'AI Prompts',
  'Business Website Prompts',
] as const;

export const STUDIO_PROJECT_TYPES: readonly StudioProjectType[] = [
  'Website Development',
  'App Development',
  'E-commerce Website',
  'Custom AI Project',
] as const;

/**
 * Core Website Development & App Development service listings.
 * Pricing is intentionally never fabricated — customers contact Shopcart Studio
 * on WhatsApp for tailored scope and pricing.
 */
export const DEFAULT_STUDIO_SERVICES: StudioService[] = [
  {
    id: 'svc-web-business',
    slug: 'business-websites',
    category: 'website',
    title: 'Business Websites',
    shortDescription:
      'Clean, mobile-first company websites designed to showcase services, build credibility, and convert leads via WhatsApp and contact forms.',
    deliverables: [
      'Responsive mobile-first design',
      'Service & company profile pages',
      'WhatsApp & lead capture forms',
      'On-page SEO structure',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build a Business Website. Please share the details and pricing.',
    isFeatured: true,
    isActive: true,
    displayOrder: 1,
  },
  {
    id: 'svc-web-ecommerce',
    slug: 'ecommerce-websites',
    category: 'website',
    title: 'E-commerce Websites',
    shortDescription:
      'Complete online storefronts with product catalogs, category filters, cart workflows, admin management, and direct checkout or WhatsApp ordering.',
    deliverables: [
      'Product catalog & category filtering',
      'Shopping cart & order workflow',
      'Admin inventory management',
      'Fast mobile shopping experience',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build an E-commerce Website. Please share the details and pricing.',
    isFeatured: true,
    isActive: true,
    displayOrder: 2,
  },
  {
    id: 'svc-web-portfolio',
    slug: 'portfolio-websites',
    category: 'website',
    title: 'Portfolio Websites',
    shortDescription:
      'Editorial showcase websites for designers, developers, photographers, and creators to present work clearly across desktop and mobile.',
    deliverables: [
      'Project gallery & case studies',
      'Custom brand typography & layout',
      'Direct inquiry & social links',
      'Fast image loading',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build a Portfolio Website. Please share the details and pricing.',
    isFeatured: false,
    isActive: true,
    displayOrder: 3,
  },
  {
    id: 'svc-web-landing',
    slug: 'landing-pages',
    category: 'website',
    title: 'Landing Pages',
    shortDescription:
      'Focused single-page websites built for product launches, campaigns, events, and high-intent customer conversions.',
    deliverables: [
      'Clear offer & hero hierarchy',
      'Conversion-focused CTA sections',
      'Mobile-optimized speed',
      'Lead capture or WhatsApp handoff',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build a Landing Page. Please share the details and pricing.',
    isFeatured: false,
    isActive: true,
    displayOrder: 4,
  },
  {
    id: 'svc-web-agency',
    slug: 'agency-websites',
    category: 'website',
    title: 'Agency Websites',
    shortDescription:
      'Structured digital agency and studio websites highlighting capabilities, process, case studies, and direct consultation booking.',
    deliverables: [
      'Multi-section service architecture',
      'Work showcase & process layout',
      'Consultation & brief intake',
      'Modern studio visual identity',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build an Agency Website. Please share the details and pricing.',
    isFeatured: false,
    isActive: true,
    displayOrder: 5,
  },
  {
    id: 'svc-web-personal',
    slug: 'personal-websites',
    category: 'website',
    title: 'Personal Websites',
    shortDescription:
      'Clean personal brand hubs for founders, consultants, educators, and speakers with bio, links, writing, and contact options.',
    deliverables: [
      'Personal brand profile & bio',
      'Featured links & media hub',
      'Contact & booking links',
      'Easy future updates',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build a Personal Website. Please share the details and pricing.',
    isFeatured: false,
    isActive: true,
    displayOrder: 6,
  },
  {
    id: 'svc-app-android',
    slug: 'android-applications',
    category: 'app',
    title: 'Android Applications',
    shortDescription:
      'Dedicated Android mobile apps built for customer engagement, commerce, utilities, and streamlined mobile workflows.',
    deliverables: [
      'Android-first navigation & UI',
      'Account & notification readiness',
      'Backend & database integration',
      'Play Store preparation guidance',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build an Android Application. Please share the details and pricing.',
    isFeatured: true,
    isActive: true,
    displayOrder: 7,
  },
  {
    id: 'svc-app-web',
    slug: 'web-applications',
    category: 'app',
    title: 'Web Applications',
    shortDescription:
      'Interactive browser-based SaaS and utility apps that work smoothly on desktop and mobile with secure authentication and cloud databases.',
    deliverables: [
      'Modern React & TypeScript architecture',
      'User accounts & role permissions',
      'Cloud database & API backend',
      'Installable mobile web support',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build a Web Application. Please share the details and pricing.',
    isFeatured: true,
    isActive: true,
    displayOrder: 8,
  },
  {
    id: 'svc-app-business',
    slug: 'business-management-apps',
    category: 'app',
    title: 'Business Management Apps',
    shortDescription:
      'Internal dashboards and operations tools for managing inventory, staff tasks, orders, customers, and daily business workflows.',
    deliverables: [
      'Role-based staff & admin access',
      'Inventory, billing or task modules',
      'Searchable records & exports',
      'Real-time cloud sync',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build a Business Management App. Please share the details and pricing.',
    isFeatured: false,
    isActive: true,
    displayOrder: 9,
  },
  {
    id: 'svc-app-booking',
    slug: 'booking-applications',
    category: 'app',
    title: 'Booking Applications',
    shortDescription:
      'Appointment, slot, and reservation apps for clinics, salons, rentals, events, and local service providers.',
    deliverables: [
      'Service & time-slot selection',
      'Customer booking confirmations',
      'Admin schedule management',
      'WhatsApp reminder handoff',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build a Booking Application. Please share the details and pricing.',
    isFeatured: false,
    isActive: true,
    displayOrder: 10,
  },
  {
    id: 'svc-app-portal',
    slug: 'customer-portals',
    category: 'app',
    title: 'Customer Portals',
    shortDescription:
      'Authenticated client dashboards where customers can view orders, download files, submit requests, and track updates securely.',
    deliverables: [
      'Private customer login & profiles',
      'Order, file or ticket history',
      'Row-level data isolation',
      'Mobile-friendly account workspace',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build a Customer Portal. Please share the details and pricing.',
    isFeatured: false,
    isActive: true,
    displayOrder: 11,
  },
  {
    id: 'svc-app-ai',
    slug: 'ai-powered-applications',
    category: 'app',
    title: 'AI-powered Applications',
    shortDescription:
      'Custom applications integrating AI chat, document or image analysis, smart search, and automated customer workflows.',
    deliverables: [
      'Server-side AI API integration',
      'Grounded knowledge & catalog search',
      'Safe fallback & quota handling',
      'Custom prompt & workflow design',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build an AI-powered Application. Please share the details and pricing.',
    isFeatured: true,
    isActive: true,
    displayOrder: 12,
  },
];

/**
 * Templates Marketplace is strictly admin-managed — never pre-populated with
 * invented products or fabricated prices.
 */
export const DEFAULT_STUDIO_TEMPLATES: StudioTemplate[] = [];

/**
 * Default external AI builder launch cards (admin-editable).
 * Never claims unlimited free usage on external platforms.
 */
export const DEFAULT_STUDIO_AI_BUILDERS: StudioAiBuilder[] = [
  {
    id: 'builder-google-ai-studio',
    slug: 'google-ai-studio',
    name: 'Google AI Studio',
    tagline: 'Build web apps & prototypes with Gemini',
    description:
      'Paste your Shopcart Studio build prompt directly into Google AI Studio Build to generate interactive web apps and AI workflows.',
    launchUrl: 'https://aistudio.google.com/',
    usageNote:
      'External platform managed by Google. Account sign-in and platform usage/rate limits apply.',
    displayOrder: 1,
    isActive: true,
  },
  {
    id: 'builder-lovable',
    slug: 'lovable',
    name: 'Lovable',
    tagline: 'Prompt-to-full-stack web app builder',
    description:
      'Use your structured website or app prompt in Lovable to scaffold UI layouts, pages, and full-stack workflows visually.',
    launchUrl: 'https://lovable.dev/',
    usageNote:
      'Third-party platform. Check Lovable plans for current free allowances and paid tier limits.',
    displayOrder: 2,
    isActive: true,
  },
  {
    id: 'builder-replit',
    slug: 'replit',
    name: 'Replit',
    tagline: 'Cloud IDE & AI Agent workspace',
    description:
      'Bring your detailed Shopcart Studio specification into Replit Agent to build, edit code, and host web or backend projects.',
    launchUrl: 'https://replit.com/',
    usageNote:
      'Third-party platform. Usage quotas and hosting plans are governed by Replit.',
    displayOrder: 3,
    isActive: true,
  },
];
