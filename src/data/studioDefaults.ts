import type {
  StudioAiBuilder,
  StudioProjectType,
  StudioService,
  StudioTemplate,
  StudioTemplateCategory,
} from '../types';

export const STUDIO_TEMPLATE_CATEGORIES: readonly StudioTemplateCategory[] = [
  'E-commerce Website',
  'Business Website',
  'Portfolio Website',
  'Personal Website',
  'Landing Page',
  'Agency Website',
  'SaaS Website',
  'Restaurant Website',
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
      'Clean, mobile-first company websites designed to present services, build trust, and convert inquiries via WhatsApp and contact forms.',
    deliverables: [
      'Responsive mobile-first design',
      'Service & company profile pages',
      'WhatsApp & lead capture forms',
      'Search-friendly page structure',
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
      'Complete online storefronts with product catalogs, category filters, cart workflows, admin management, and checkout or WhatsApp ordering.',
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
      'Custom typography & layout',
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
    id: 'svc-web-personal',
    slug: 'personal-websites',
    category: 'website',
    title: 'Personal Websites',
    shortDescription:
      'Clean personal brand hubs for founders, consultants, educators, and speakers with bio, links, writing, and booking options.',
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
    displayOrder: 4,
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
    displayOrder: 5,
  },
  {
    id: 'svc-web-agency',
    slug: 'agency-websites',
    category: 'website',
    title: 'Agency Websites',
    shortDescription:
      'Structured digital agency and studio websites highlighting capabilities, process, showcase work, and consultation booking.',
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
    slug: 'business-management-applications',
    category: 'app',
    title: 'Business Management Applications',
    shortDescription:
      'Internal dashboards and operations tools for managing inventory, staff tasks, orders, customers, and daily business workflows.',
    deliverables: [
      'Role-based staff & admin access',
      'Inventory, billing or task modules',
      'Searchable records & exports',
      'Real-time cloud sync',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build a Business Management Application. Please share the details and pricing.',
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
    slug: 'custom-customer-portals',
    category: 'app',
    title: 'Custom Customer Portals',
    shortDescription:
      'Authenticated client dashboards where customers can view orders, download files, submit requests, and track updates securely.',
    deliverables: [
      'Private customer login & profiles',
      'Order, file or ticket history',
      'Row-level data isolation',
      'Mobile-friendly account workspace',
    ],
    whatsappMessage:
      'Hello Shopcart Studio, I want to build a Custom Customer Portal. Please share the details and pricing.',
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
 * 8 Ready-Made Website Starter Templates covering every initial category.
 * These are real interactive HTML/CSS/JS starter templates (never claims of completed client work).
 * Fully admin-manageable through StudioManager & Supabase studio_templates table.
 */
export const DEFAULT_STUDIO_TEMPLATES: StudioTemplate[] = [
  {
    id: 'tpl-ecommerce-arthaus',
    slug: 'modern-minimal-storefront',
    title: 'Arthaus Minimal Storefront',
    category: 'E-commerce Website',
    shortDescription:
      'Clean product-first online store template with category tabs, interactive shopping bag counter, and mobile-first checkout layout.',
    previewImage: '/studio-assets/tpl-ecommerce.jpg',
    previewUrl: '',
    pricingTier: 'free',
    promptContent:
      'Create a modern minimalist e-commerce website for a homeware and furniture brand. Include a sticky top navigation bar with category links and a live cart counter, a clean editorial hero banner with a Shop Collection CTA, a filterable 6-product catalog grid with prices and working Add to Cart buttons, a slide-over cart summary panel, and a clean minimal footer. Use white background, charcoal typography (#222222), and warm orange (#F28C28) accent buttons.',
    previewHtml: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Arthaus Minimal Storefront</title>
<style>
  *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#222;background:#fff}
  header{position:sticky;top:0;background:rgba(255,255,255,.95);backdrop-filter:blur(8px);border-bottom:1px solid #ececec;padding:14px 24px;display:flex;align-items:center;justify-content:space-between;z-index:10}
  .brand{font-weight:800;letter-spacing:.12em;font-size:15px}.nav{display:flex;gap:20px;font-size:13px;color:#555}
  .cart-btn{background:#222;color:#fff;border:none;padding:8px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer}
  .hero{max-width:1100px;margin:28px auto;padding:48px 28px;background:#f7f6f4;border-radius:18px;display:grid;grid-template-columns:1.2fr .8fr;gap:24px;align-items:center}
  .hero h1{font-size:40px;line-height:1.08;margin:0 0 12px;letter-spacing:-.02em}.hero p{color:#555;margin:0 0 22px;line-height:1.6}
  .cta{background:#F28C28;color:#fff;border:none;padding:12px 22px;border-radius:10px;font-weight:700;cursor:pointer}
  .visual{height:220px;border-radius:14px;background:linear-gradient(135deg,#e7e2da,#d5cdc1);display:flex;align-items:flex-end;padding:18px;font-size:12px;font-weight:700;color:#444}
  .section{max-width:1100px;margin:0 auto;padding:24px 24px 56px}.bar{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px}
  .tabs{display:flex;gap:8px}.tab{border:1px solid #e5e5e5;background:#fff;padding:7px 14px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer}
  .tab.active{background:#222;color:#fff;border-color:#222}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:18px}
  .card{border:1px solid #eee;border-radius:14px;overflow:hidden;background:#fff;display:flex;flex-direction:column}
  .thumb{height:160px;background:#f4f4f2;display:flex;align-items:center;justify-content:center;font-weight:700;color:#666;font-size:13px}
  .body{padding:14px;flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:10px}
  .row{display:flex;justify-content:space-between;align-items:center}.price{font-weight:800;font-size:14px}
  .add{background:#F28C28;color:#fff;border:none;padding:8px 12px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer}
  footer{border-top:1px solid #eee;padding:24px;text-align:center;font-size:12px;color:#777}
  @media(max-width:720px){.hero{grid-template-columns:1fr}.nav{display:none}.hero h1{font-size:28px}}
</style>
</head>
<body>
<header>
  <div class="brand">ARTHAUS</div>
  <nav class="nav"><span>Furniture</span><span>Lighting</span><span>Decor</span><span>Journal</span></nav>
  <button class="cart-btn" id="cartBtn">Bag (0)</button>
</header>
<section class="hero">
  <div>
    <h1>Modern Living, Thoughtfully Refined.</h1>
    <p>Explore handcrafted timber seating, ambient pendant lighting, and calm everyday objects built for warm minimalist interiors.</p>
    <button class="cta" onclick="document.getElementById('catalog').scrollIntoView({behavior:'smooth'})">Shop New Arrivals</button>
  </div>
  <div class="visual">Autumn Timber &amp; Linen Collection</div>
</section>
<section class="section" id="catalog">
  <div class="bar">
    <h2 style="margin:0;font-size:22px">Featured Collection</h2>
    <div class="tabs">
      <button class="tab active" onclick="filterCat('all',this)">All</button>
      <button class="tab" onclick="filterCat('Seating',this)">Seating</button>
      <button class="tab" onclick="filterCat('Lighting',this)">Lighting</button>
      <button class="tab" onclick="filterCat('Decor',this)">Decor</button>
    </div>
  </div>
  <div class="grid" id="grid"></div>
</section>
<footer>Arthaus Starter Template · Preview powered by Shopcart Studio</footer>
<script>
const items=[
  {name:'Solstice Lounge Chair',cat:'Seating',price:'₹18,500',tone:'#ece7df'},
  {name:'Kona Solid Oak Table',cat:'Seating',price:'₹34,900',tone:'#e3ddd4'},
  {name:'Orion Pendant Light',cat:'Lighting',price:'₹6,400',tone:'#ebe8e2'},
  {name:'Mara Ceramic Vase Set',cat:'Decor',price:'₹2,850',tone:'#f1ede7'},
  {name:'Atlas Walnut Shelf',cat:'Decor',price:'₹5,200',tone:'#e6e0d8'},
  {name:'Lumen Desk Lamp',cat:'Lighting',price:'₹4,900',tone:'#efebe4'}
];
let bag=0,active='all';
function render(){
  const g=document.getElementById('grid');
  g.innerHTML=items.filter(i=>active==='all'||i.cat===active).map(i=>
    '<div class="card"><div class="thumb" style="background:'+i.tone+'">'+i.cat+'</div><div class="body"><div><div style="font-size:11px;color:#777;margin-bottom:4px">'+i.cat+'</div><div style="font-weight:700;font-size:14px">'+i.name+'</div></div><div class="row"><span class="price">'+i.price+'</span><button class="add" onclick="addBag()">Add</button></div></div></div>'
  ).join('');
}
function filterCat(c,el){active=c;document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));el.classList.add('active');render();}
function addBag(){bag++;document.getElementById('cartBtn').textContent='Bag ('+bag+')';}
render();
</script>
</body>
</html>`,
    downloadUrl: '',
    digitalProductId: '',
    isFeatured: true,
    isActive: true,
    displayOrder: 1,
  },
  {
    id: 'tpl-business-nexus',
    slug: 'corporate-advisory-business',
    title: 'Nexus Corporate Business',
    category: 'Business Website',
    shortDescription:
      'Structured B2B company website with clear service pillars, approach overview, interactive consultation form, and responsive navigation.',
    previewImage: '/studio-assets/tpl-business.jpg',
    previewUrl: '',
    pricingTier: 'free',
    promptContent:
      'Create a clean corporate business website for a consulting and operations firm. Include a crisp single-row navigation bar, an authoritative hero banner with a primary Request Consultation button, a 4-column core services section (Strategy, Digital Transformation, Financial Advisory, Operations), a structured 3-step working process, an interactive consultation request form with validation feedback, and a clean multi-column footer. Use crisp white backgrounds, slate-charcoal typography, and #F28C28 orange highlights.',
    previewHtml: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nexus Corporate Business</title>
<style>
  *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#222;background:#fff}
  header{border-bottom:1px solid #e8e8e8;padding:16px 24px;display:flex;justify-content:space-between;align-items:center}
  .logo{font-weight:800;font-size:15px;letter-spacing:.04em}.links{display:flex;gap:22px;font-size:13px;color:#555}
  .btn{background:#F28C28;color:#fff;border:none;padding:10px 18px;border-radius:8px;font-weight:700;font-size:13px;cursor:pointer}
  .hero{background:#1f242c;color:#fff;padding:64px 24px}.hero-in{max-width:1040px;margin:0 auto}
  .hero h1{font-size:38px;line-height:1.1;margin:0 0 14px;max-width:650px}.hero p{color:#cfd6e0;max-width:560px;line-height:1.6;margin:0 0 24px}
  .wrap{max-width:1040px;margin:0 auto;padding:48px 24px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px;margin-top:20px}
  .card{border:1px solid #e7e7e7;border-radius:12px;padding:20px;background:#fff}
  .num{font-size:12px;font-weight:800;color:#F28C28;margin-bottom:8px}.card h3{margin:0 0 8px;font-size:16px}.card p{margin:0;font-size:13px;color:#555;line-height:1.55}
  .form-box{background:#f7f7f8;border:1px solid #e8e8e8;border-radius:16px;padding:28px;margin-top:32px}
  .fields{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0}
  input,textarea{width:100%;padding:11px 12px;border:1px solid #d8d8d8;border-radius:8px;font-family:inherit;font-size:13px}
  .msg{color:#0f766e;font-size:13px;font-weight:600;margin-top:10px;display:none}
  @media(max-width:680px){.links{display:none}.fields{grid-template-columns:1fr}.hero h1{font-size:28px}}
</style>
</head>
<body>
<header>
  <div class="logo">NEXUS STRATEGY</div>
  <nav class="links"><span>Expertise</span><span>Services</span><span>Approach</span><span>Contact</span></nav>
  <button class="btn" onclick="document.getElementById('consult').scrollIntoView({behavior:'smooth'})">Book Consultation</button>
</header>
<section class="hero">
  <div class="hero-in">
    <h1>Practical Business Strategy for Modern Growth.</h1>
    <p>We partner with growing enterprises to streamline operations, modernize digital systems, and plan sustainable expansion.</p>
    <button class="btn" onclick="document.getElementById('services').scrollIntoView({behavior:'smooth'})">Explore Services</button>
  </div>
</section>
<section class="wrap" id="services">
  <h2 style="margin:0;font-size:24px">Core Advisory Services</h2>
  <div class="grid">
    <div class="card"><div class="num">01</div><h3>Strategic Planning</h3><p>Market positioning, quarterly roadmaps, and measurable operational milestones.</p></div>
    <div class="card"><div class="num">02</div><h3>Digital Modernization</h3><p>Cloud migration, workflow automation, and reliable internal software systems.</p></div>
    <div class="card"><div class="num">03</div><h3>Financial Operations</h3><p>Margin analysis, cash-flow forecasting, and transparent reporting frameworks.</p></div>
    <div class="card"><div class="num">04</div><h3>Process Excellence</h3><p>Supply chain clarity, team onboarding systems, and customer delivery standards.</p></div>
  </div>
  <div class="form-box" id="consult">
    <h3 style="margin:0 0 6px;font-size:20px">Request a Discovery Call</h3>
    <p style="margin:0;font-size:13px;color:#555">Share your company goals and our advisory team will respond within one business day.</p>
    <form onsubmit="event.preventDefault();document.getElementById('ok').style.display='block';this.reset();">
      <div class="fields">
        <input required placeholder="Full Name" />
        <input required type="email" placeholder="Work Email" />
      </div>
      <textarea rows="3" required placeholder="Briefly describe your goals or challenge..."></textarea>
      <div style="margin-top:12px"><button class="btn" type="submit">Send Inquiry</button></div>
      <div id="ok" class="msg">Thank you! Your sample inquiry was captured in this template preview.</div>
    </form>
  </div>
</section>
</body>
</html>`,
    downloadUrl: '',
    digitalProductId: '',
    isFeatured: true,
    isActive: true,
    displayOrder: 2,
  },
  {
    id: 'tpl-portfolio-editorial',
    slug: 'creative-director-portfolio',
    title: 'Editorial Creator Portfolio',
    category: 'Portfolio Website',
    shortDescription:
      'Minimalist gallery-first portfolio template for designers, developers, and photographers with filterable case studies and contact modal.',
    previewImage: '/studio-assets/tpl-portfolio.jpg',
    previewUrl: '',
    pricingTier: 'free',
    promptContent:
      'Create a minimalist editorial portfolio website for a digital product designer and developer. Include a clean header with name wordmark and navigation links (Work, About, Contact), a bold typographic intro statement, filterable project cards (All, Web Design, Mobile Apps, Branding) with clean image containers and concise descriptions, an About & Capabilities two-column section, and a direct email/WhatsApp contact footer. Use white background, charcoal text, and warm orange accents.',
    previewHtml: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Editorial Creator Portfolio</title>
<style>
  *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1d1d1f;background:#fff}
  header{max-width:1040px;margin:0 auto;padding:24px;display:flex;justify-content:space-between;align-items:center}
  .name{font-weight:800;font-size:15px;letter-spacing:.08em}.nav{display:flex;gap:20px;font-size:13px;color:#555}
  .intro{max-width:1040px;margin:20px auto 36px;padding:0 24px}
  .intro h1{font-size:44px;line-height:1.06;margin:0 0 12px;letter-spacing:-.03em;max-width:720px}
  .intro p{color:#555;max-width:540px;line-height:1.6}
  .filters{display:flex;gap:8px;margin-top:20px;flex-wrap:wrap}
  .fbtn{border:1px solid #e5e5e5;background:#fff;padding:7px 14px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer}
  .fbtn.active{background:#222;color:#fff;border-color:#222}
  .works{max-width:1040px;margin:0 auto;padding:0 24px 60px;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px}
  .item{border:1px solid #ececec;border-radius:14px;overflow:hidden;background:#fff}
  .shot{height:190px;display:flex;align-items:flex-end;padding:16px;font-size:12px;font-weight:700;color:#222}
  .meta{padding:16px}.meta h3{margin:0 0 6px;font-size:16px}.meta p{margin:0;font-size:13px;color:#666;line-height:1.5}
  .tag{font-size:11px;color:#F28C28;font-weight:700;margin-bottom:4px}
  @media(max-width:640px){.intro h1{font-size:30px}.nav{display:none}}
</style>
</head>
<body>
<header>
  <div class="name">ELIZA REED</div>
  <nav class="nav"><span>Selected Works</span><span>Capabilities</span><span>Contact</span></nav>
</header>
<section class="intro">
  <h1>Selected Works in Product Design &amp; Web Systems.</h1>
  <p>Independent designer crafting clear digital interfaces, design systems, and responsive storefronts.</p>
  <div class="filters">
    <button class="fbtn active" onclick="setF('all',this)">All</button>
    <button class="fbtn" onclick="setF('Web',this)">Web Design</button>
    <button class="fbtn" onclick="setF('App',this)">Mobile Apps</button>
    <button class="fbtn" onclick="setF('Brand',this)">Brand Systems</button>
  </div>
</section>
<section class="works" id="works"></section>
<script>
const projects=[
  {title:'Frame Commerce System',cat:'Web',desc:'Modular storefront architecture and responsive typography guidelines.',bg:'linear-gradient(135deg,#f5efe6,#e9dfd1)'},
  {title:'Aura Daily Planner',cat:'App',desc:'Calm mobile scheduling interface focused on low-friction daily routines.',bg:'linear-gradient(135deg,#e7eef2,#d6e2ea)'},
  {title:'Linearity Type Foundry',cat:'Brand',desc:'Editorial specimen microsite and interactive font preview tool.',bg:'linear-gradient(135deg,#f2f2f2,#e2e2e2)'},
  {title:'Metropolis Transit Map',cat:'App',desc:'Commuter wayfinding companion designed for one-handed mobile clarity.',bg:'linear-gradient(135deg,#f7ece1,#f2d8bf)'}
];
let cur='all';
function draw(){
  document.getElementById('works').innerHTML=projects.filter(p=>cur==='all'||p.cat===cur).map(p=>
    '<article class="item"><div class="shot" style="background:'+p.bg+'">'+p.cat+' Showcase</div><div class="meta"><div class="tag">'+p.cat+'</div><h3>'+p.title+'</h3><p>'+p.desc+'</p></div></article>'
  ).join('');
}
function setF(f,btn){cur=f;document.querySelectorAll('.fbtn').forEach(b=>b.classList.remove('active'));btn.classList.add('active');draw();}
draw();
</script>
</body>
</html>`,
    downloadUrl: '',
    digitalProductId: '',
    isFeatured: true,
    isActive: true,
    displayOrder: 3,
  },
  {
    id: 'tpl-saas-strata',
    slug: 'saas-analytics-platform',
    title: 'Strata Cloud SaaS',
    category: 'SaaS Website',
    shortDescription:
      'Modern SaaS product website featuring an interactive dashboard preview, monthly/annual pricing toggle, and clean feature breakdown.',
    previewImage: '/studio-assets/tpl-saas.jpg',
    previewUrl: '',
    pricingTier: 'free',
    promptContent:
      'Create a modern SaaS website for a cloud workflow and analytics platform. Include a crisp white header with Product, Features, Pricing links and a Start Free Trial button, a centered hero section with an interactive metric preview widget, a 3-column capability grid, an interactive Monthly/Annual pricing toggle with 3 transparent plan cards, and a clean FAQ accordion. Use white background, charcoal text (#222222), and orange (#F28C28) primary accents.',
    previewHtml: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Strata Cloud SaaS</title>
<style>
  *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#222;background:#fff}
  header{border-bottom:1px solid #eee;padding:14px 24px;display:flex;justify-content:space-between;align-items:center}
  .logo{font-weight:800;font-size:16px}.btn{background:#F28C28;color:#fff;border:none;padding:9px 16px;border-radius:8px;font-weight:700;font-size:13px;cursor:pointer}
  .hero{max-width:980px;margin:0 auto;padding:52px 24px 36px;text-align:center}
  .hero h1{font-size:40px;line-height:1.1;margin:0 0 12px;letter-spacing:-.02em}.hero p{color:#555;max-width:560px;margin:0 auto 22px;line-height:1.6}
  .dash{max-width:920px;margin:28px auto 0;border:1px solid #e5e5e5;border-radius:16px;padding:20px;background:#fafafa;text-align:left}
  .kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:16px}
  .kpi{background:#fff;border:1px solid #eaeaea;border-radius:10px;padding:14px}.kpi small{color:#777;font-size:11px;display:block}.kpi strong{font-size:22px;display:block;margin-top:4px}
  .bars{display:flex;align-items:flex-end;gap:10px;height:110px;padding:12px;background:#fff;border:1px solid #eaeaea;border-radius:10px}
  .bar{flex:1;background:#F28C28;border-radius:6px 6px 0 0;transition:height .25s}
  .pricing{max-width:980px;margin:20px auto 56px;padding:0 24px;text-align:center}
  .toggle{display:inline-flex;background:#f3f3f4;padding:4px;border-radius:10px;margin:16px 0 24px}
  .tbtn{border:none;background:transparent;padding:7px 16px;border-radius:7px;font-size:12px;font-weight:700;cursor:pointer}
  .tbtn.active{background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.08)}
  .plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;text-align:left}
  .plan{border:1px solid #e6e6e6;border-radius:14px;padding:22px}.plan.hot{border-color:#F28C28}
  .amt{font-size:28px;font-weight:800;margin:8px 0}
  @media(max-width:640px){.kpis{grid-template-columns:1fr}.hero h1{font-size:28px}}
</style>
</head>
<body>
<header><div class="logo">STRATA</div><button class="btn" onclick="document.getElementById('plans').scrollIntoView({behavior:'smooth'})">View Plans</button></header>
<section class="hero">
  <h1>Clear Cloud Visibility for Fast-Moving Teams.</h1>
  <p>Monitor projects, track resource usage, and share weekly reports from one straightforward workspace.</p>
  <div class="dash">
    <div class="kpis">
      <div class="kpi"><small>Active Workspaces</small><strong>24</strong></div>
      <div class="kpi"><small>Connected Sources</small><strong>12</strong></div>
      <div class="kpi"><small>Weekly Reports</small><strong>Automated</strong></div>
    </div>
    <div class="bars">
      <div class="bar" style="height:45%;background:#222"></div>
      <div class="bar" style="height:68%"></div>
      <div class="bar" style="height:56%;background:#222"></div>
      <div class="bar" style="height:82%"></div>
      <div class="bar" style="height:74%;background:#222"></div>
      <div class="bar" style="height:95%"></div>
    </div>
  </div>
</section>
<section class="pricing" id="plans">
  <h2 style="margin:0;font-size:24px">Simple Pricing</h2>
  <div class="toggle">
    <button class="tbtn active" id="mBtn" onclick="setBilling('m')">Monthly</button>
    <button class="tbtn" id="yBtn" onclick="setBilling('y')">Annual (Save 20%)</button>
  </div>
  <div class="plans">
    <div class="plan"><strong>Starter</strong><div class="amt" data-m="₹999" data-y="₹799">₹999</div><p style="font-size:13px;color:#555">For solo makers and early projects.</p></div>
    <div class="plan hot"><strong>Growth</strong><div class="amt" data-m="₹2,999" data-y="₹2,399">₹2,999</div><p style="font-size:13px;color:#555">Team workspaces, alerts, and CSV exports.</p></div>
    <div class="plan"><strong>Scale</strong><div class="amt" data-m="₹6,999" data-y="₹5,599">₹6,999</div><p style="font-size:13px;color:#555">Custom roles, audit logs, and priority onboarding.</p></div>
  </div>
</section>
<script>
function setBilling(mode){
  document.getElementById('mBtn').classList.toggle('active',mode==='m');
  document.getElementById('yBtn').classList.toggle('active',mode==='y');
  document.querySelectorAll('.amt').forEach(el=>el.textContent=el.getAttribute(mode==='m'?'data-m':'data-y')+'/mo');
}
</script>
</body>
</html>`,
    downloadUrl: '',
    digitalProductId: '',
    isFeatured: true,
    isActive: true,
    displayOrder: 4,
  },
  {
    id: 'tpl-restaurant-hearth',
    slug: 'artisan-restaurant-bistro',
    title: 'Hearth & Vine Restaurant',
    category: 'Restaurant Website',
    shortDescription:
      'Warm hospitality website with filterable dish categories, dining hours, and an interactive table reservation request form.',
    previewImage: '/studio-assets/tpl-restaurant.jpg',
    previewUrl: '',
    pricingTier: 'free',
    promptContent:
      'Create a warm, contemporary restaurant and cafe website. Include a clean header with Our Story, Menu, Hours, and Book a Table links, an appetizing hero banner, an interactive menu section with category filter tabs (Starters, Mains, Desserts, Coffee) showing dish names, descriptions, and prices, a table reservation form with date, time, and guest count selector, and a footer with opening hours and address.',
    previewHtml: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hearth &amp; Vine Bistro</title>
<style>
  *{box-sizing:border-box}body{margin:0;font-family:Georgia,'Times New Roman',serif;color:#231f1d;background:#fcfbf9}
  header{background:#fff;border-bottom:1px solid #ece7df;padding:16px 24px;display:flex;justify-content:space-between;align-items:center;font-family:-apple-system,sans-serif}
  .logo{font-weight:800;font-size:16px}.btn{background:#F28C28;color:#fff;border:none;padding:10px 18px;border-radius:8px;font-weight:700;font-size:12px;cursor:pointer;font-family:-apple-system,sans-serif}
  .hero{background:#261f1b;color:#fff;padding:64px 24px;text-align:center}.hero h1{font-size:40px;margin:0 0 10px;font-weight:600}.hero p{font-family:-apple-system,sans-serif;color:#e5ddd4;max-width:520px;margin:0 auto 22px;font-size:14px;line-height:1.6}
  .wrap{max-width:960px;margin:0 auto;padding:44px 24px}
  .tabs{display:flex;gap:8px;justify-content:center;margin:16px 0 28px;flex-wrap:wrap;font-family:-apple-system,sans-serif}
  .tab{border:1px solid #ded7cd;background:#fff;padding:8px 16px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer}
  .tab.active{background:#231f1d;color:#fff;border-color:#231f1d}
  .menu{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;font-family:-apple-system,sans-serif}
  .dish{background:#fff;border:1px solid #ece7df;border-radius:12px;padding:18px}.top{display:flex;justify-content:space-between;font-weight:700;font-size:15px}.desc{font-size:12px;color:#666;margin-top:6px;line-height:1.5}
  .reserve{margin-top:44px;background:#fff;border:1px solid #ece7df;border-radius:16px;padding:28px;font-family:-apple-system,sans-serif}
  .row{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:14px 0}
  input,select{padding:10px;border:1px solid #d9d2c7;border-radius:8px;font-size:13px;width:100%}
  @media(max-width:640px){.row{grid-template-columns:1fr}.hero h1{font-size:30px}}
</style>
</head>
<body>
<header><div class="logo">The Hearth &amp; Vine</div><button class="btn" onclick="document.getElementById('book').scrollIntoView({behavior:'smooth'})">Book a Table</button></header>
<section class="hero">
  <h1>Crafted Wood-Fired Dining</h1>
  <p>Seasonal local ingredients, handmade sourdough, and specialty roast coffee served daily from 8 AM to 11 PM.</p>
  <button class="btn" onclick="document.getElementById('menu').scrollIntoView({behavior:'smooth'})">Explore Menu</button>
</section>
<section class="wrap" id="menu">
  <h2 style="text-align:center;margin:0;font-size:28px">Our Menu</h2>
  <div class="tabs">
    <button class="tab active" onclick="showMenu('Starters',this)">Starters</button>
    <button class="tab" onclick="showMenu('Mains',this)">Mains</button>
    <button class="tab" onclick="showMenu('Cafe',this)">Cafe &amp; Desserts</button>
  </div>
  <div class="menu" id="menuGrid"></div>
  <div class="reserve" id="book">
    <h3 style="margin:0 0 6px;font-size:20px;font-family:Georgia,serif">Reserve a Table</h3>
    <form onsubmit="event.preventDefault();document.getElementById('resMsg').style.display='block';">
      <div class="row">
        <input required placeholder="Guest Name" />
        <input required type="date" />
        <select><option>2 Guests</option><option>4 Guests</option><option>6 Guests</option></select>
      </div>
      <button class="btn" type="submit">Confirm Table Request</button>
      <p id="resMsg" style="display:none;color:#0f766e;font-size:13px;font-weight:700;margin-top:10px">Table request preview submitted successfully.</p>
    </form>
  </div>
</section>
<script>
const data={
  Starters:[{n:'Wood-Fired Sourdough',p:'₹280',d:'Served warm with herb butter and roasted garlic.'},{n:'Heirloom Tomato Salad',p:'₹340',d:'Fresh basil, toasted pine nuts, aged balsamic.'}],
  Mains:[{n:'Herb Roasted Chicken',p:'₹680',d:'Crispy skin, charred baby carrots, rosemary jus.'},{n:'Wild Mushroom Pasta',p:'₹560',d:'Hand-cut tagliatelle with thyme and aged cheese.'}],
  Cafe:[{n:'Cardamom Cinnamon Roll',p:'₹220',d:'Baked fresh every morning with vanilla glaze.'},{n:'Single-Origin Pour Over',p:'₹190',d:'Medium roast notes of cocoa and orange peel.'}]
};
function showMenu(cat,el){
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  if(el) el.classList.add('active');
  document.getElementById('menuGrid').innerHTML=data[cat].map(i=>'<div class="dish"><div class="top"><span>'+i.n+'</span><span style="color:#F28C28">'+i.p+'</span></div><div class="desc">'+i.d+'</div></div>').join('');
}
showMenu('Starters');
</script>
</body>
</html>`,
    downloadUrl: '',
    digitalProductId: '',
    isFeatured: true,
    isActive: true,
    displayOrder: 5,
  },
  {
    id: 'tpl-personal-founder',
    slug: 'founder-personal-hub',
    title: 'Founder Personal Website',
    category: 'Personal Website',
    shortDescription:
      'Clean personal brand hub with bio, writing notes, speaking topics, and direct contact links tailored for consultants and creators.',
    previewImage: '',
    previewUrl: '',
    pricingTier: 'free',
    promptContent:
      'Create a clean personal website for a founder, consultant, or creator. Include a minimal header, an approachable personal hero introduction with bio and availability note, a Selected Notes / Articles list, a Projects & Links grid, and a simple Contact section with email and social links. Keep the layout airy with white background, charcoal text, and warm orange (#F28C28) links.',
    previewHtml: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Personal Brand Hub</title>
<style>
  *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#222;background:#fff}
  .wrap{max-width:740px;margin:0 auto;padding:44px 24px 64px}
  .top{display:flex;justify-content:space-between;align-items:center;padding-bottom:32px;border-bottom:1px solid #eee}
  h1{font-size:36px;line-height:1.15;margin:32px 0 12px;letter-spacing:-.02em}
  p.lead{font-size:16px;color:#555;line-height:1.7;margin:0 0 28px}
  .btn{background:#F28C28;color:#fff;border:none;padding:11px 20px;border-radius:9px;font-weight:700;font-size:13px;cursor:pointer}
  .sec{margin-top:44px}.sec h2{font-size:14px;text-transform:uppercase;letter-spacing:.12em;color:#888;margin:0 0 14px}
  .note{padding:14px 0;border-bottom:1px solid #f0f0f0;display:flex;justify-content:space-between;gap:12px}
  .note strong{font-size:15px}.note span{font-size:12px;color:#777;white-space:nowrap}
</style>
</head>
<body>
<div class="wrap">
  <div class="top"><strong>Aarav Menon</strong><span style="font-size:13px;color:#666">Product Builder · Kochi</span></div>
  <h1>Designing straightforward digital tools &amp; writing about small business tech.</h1>
  <p class="lead">I help independent founders launch clear web products, automate daily workflows, and build software customers actually enjoy using.</p>
  <button class="btn" onclick="alert('Preview contact action triggered!')">Get in Touch</button>
  <div class="sec">
    <h2>Recent Writing</h2>
    <div class="note"><strong>Why Simple Checkout Flows Convert Better on Mobile</strong><span>4 min read</span></div>
    <div class="note"><strong>Structuring a Business Website That Answers Customer Questions Fast</strong><span>5 min read</span></div>
    <div class="note"><strong>Practical AI Tools for Local Retail Teams</strong><span>6 min read</span></div>
  </div>
</div>
</body>
</html>`,
    downloadUrl: '',
    digitalProductId: '',
    isFeatured: false,
    isActive: true,
    displayOrder: 6,
  },
  {
    id: 'tpl-landing-launch',
    slug: 'product-launch-landing',
    title: 'Pulse Product Landing Page',
    category: 'Landing Page',
    shortDescription:
      'High-conversion single-page product launch template with clear headline hierarchy, key benefits, FAQ accordion, and waitlist signup.',
    previewImage: '',
    previewUrl: '',
    pricingTier: 'free',
    promptContent:
      'Create a conversion-focused single-page product launch landing page. Include a focused top bar with one primary CTA, a bold hero section with email waitlist capture form, a 3-step How It Works breakdown, interactive FAQ accordion items, and a final conversion banner. Use crisp white canvas, charcoal typography (#222222), and vibrant orange (#F28C28) buttons.',
    previewHtml: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pulse Launch Landing Page</title>
<style>
  *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#222;background:#fff}
  header{max-width:1000px;margin:0 auto;padding:18px 24px;display:flex;justify-content:space-between;align-items:center}
  .btn{background:#F28C28;color:#fff;border:none;padding:11px 20px;border-radius:10px;font-weight:700;font-size:13px;cursor:pointer}
  .hero{max-width:780px;margin:32px auto;padding:0 24px;text-align:center}
  .hero h1{font-size:42px;line-height:1.08;margin:0 0 14px;letter-spacing:-.025em}.hero p{color:#555;font-size:16px;line-height:1.6;margin:0 0 24px}
  .signup{display:flex;gap:10px;max-width:440px;margin:0 auto}.signup input{flex:1;padding:12px 14px;border:1px solid #d4d4d4;border-radius:10px;font-size:14px}
  .steps{max-width:960px;margin:48px auto;padding:0 24px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px}
  .step{border:1px solid #eee;border-radius:14px;padding:22px;background:#fafafa}.step span{font-size:12px;font-weight:800;color:#F28C28}
  @media(max-width:600px){.signup{flex-direction:column}.hero h1{font-size:30px}}
</style>
</head>
<body>
<header><strong style="font-size:16px">PULSE</strong><button class="btn" onclick="document.getElementById('em').focus()">Join Early Access</button></header>
<section class="hero">
  <h1>Launch Your Next Product Without the Complexity.</h1>
  <p>Collect signups, share clear updates, and convert early visitors with one focused landing page built for speed.</p>
  <form class="signup" onsubmit="event.preventDefault();document.getElementById('joined').style.display='block';this.reset();">
    <input id="em" type="email" required placeholder="Enter your email address" />
    <button class="btn" type="submit">Join Waitlist</button>
  </form>
  <p id="joined" style="display:none;color:#0f766e;font-weight:700;font-size:13px;margin-top:12px">You are on the preview waitlist!</p>
</section>
<section class="steps">
  <div class="step"><span>01. Define</span><h3>Clarify Your Offer</h3><p style="font-size:13px;color:#555">Lead with one unmistakable headline and a clear outcome.</p></div>
  <div class="step"><span>02. Capture</span><h3>Collect Real Leads</h3><p style="font-size:13px;color:#555">Validated signup form ready for email or WhatsApp handoff.</p></div>
  <div class="step"><span>03. Ship</span><h3>Fast on Every Screen</h3><p style="font-size:13px;color:#555">Responsive mobile-first structure with zero layout clutter.</p></div>
</section>
</body>
</html>`,
    downloadUrl: '',
    digitalProductId: '',
    isFeatured: false,
    isActive: true,
    displayOrder: 7,
  },
  {
    id: 'tpl-agency-studio',
    slug: 'digital-agency-website',
    title: 'Kinetix Digital Agency',
    category: 'Agency Website',
    shortDescription:
      'Bold agency showcase layout with numbered capabilities, structured sprint workflow, and interactive project brief handoff.',
    previewImage: '',
    previewUrl: '',
    pricingTier: 'free',
    promptContent:
      'Create a modern digital agency website for a design and engineering studio. Include a sharp single-row navigation bar, an asymmetric typographic hero section, a numbered capabilities list (01 Brand Systems, 02 Web Engineering, 03 Mobile Apps, 04 AI Integrations), a 4-stage delivery workflow, and a dark charcoal contact section with a project inquiry CTA. Use white, charcoal (#222222), and orange (#F28C28).',
    previewHtml: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kinetix Digital Agency</title>
<style>
  *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#222;background:#fff}
  header{border-bottom:1px solid #ececec;padding:16px 24px;display:flex;justify-content:space-between;align-items:center}
  .btn{background:#222;color:#fff;border:none;padding:10px 18px;border-radius:9px;font-weight:700;font-size:13px;cursor:pointer}
  .btn.ora{background:#F28C28}
  .hero{max-width:1040px;margin:0 auto;padding:56px 24px 40px}.hero h1{font-size:44px;line-height:1.06;margin:0 0 14px;max-width:700px;letter-spacing:-.03em}
  .hero p{color:#555;max-width:540px;line-height:1.65;margin:0 0 24px}
  .caps{max-width:1040px;margin:0 auto;padding:16px 24px 56px;display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px}
  .cap{border:1px solid #e7e7e7;border-radius:14px;padding:22px}.cap b{color:#F28C28;font-size:12px;display:block;margin-bottom:8px}
  .cta-bar{background:#222;color:#fff;padding:44px 24px;text-align:center}.cta-bar h2{margin:0 0 10px;font-size:28px}
  @media(max-width:640px){.hero h1{font-size:30px}}
</style>
</head>
<body>
<header><strong>KINETIX STUDIO</strong><button class="btn ora" onclick="document.getElementById('go').scrollIntoView({behavior:'smooth'})">Start a Project</button></header>
<section class="hero">
  <h1>Websites &amp; Software Built With Craft and Clarity.</h1>
  <p>A focused digital product agency partnering with ambitious businesses from discovery and interface design through full-stack launch.</p>
  <button class="btn" onclick="document.getElementById('caps').scrollIntoView({behavior:'smooth'})">Explore Capabilities</button>
</section>
<section class="caps" id="caps">
  <div class="cap"><b>01. Brand &amp; UI</b><h3 style="margin:0 0 6px">Design Systems</h3><p style="margin:0;font-size:13px;color:#555">Cohesive typography, color scales, and reusable UI libraries.</p></div>
  <div class="cap"><b>02. Web Platforms</b><h3 style="margin:0 0 6px">Custom Websites</h3><p style="margin:0;font-size:13px;color:#555">Fast, mobile-first marketing and e-commerce builds.</p></div>
  <div class="cap"><b>03. Applications</b><h3 style="margin:0 0 6px">Web &amp; Mobile Apps</h3><p style="margin:0;font-size:13px;color:#555">Authenticated portals, dashboards, and booking tools.</p></div>
  <div class="cap"><b>04. Automation</b><h3 style="margin:0 0 6px">AI Workflows</h3><p style="margin:0;font-size:13px;color:#555">Practical AI integrations grounded in your real data.</p></div>
</section>
<section class="cta-bar" id="go">
  <h2>Ready to scope your next build?</h2>
  <p style="color:#bbb;font-size:14px;margin:0 0 20px">Share your timeline and goals for a clear project proposal.</p>
  <button class="btn ora" onclick="alert('Agency inquiry preview triggered!')">Schedule a Consultation</button>
</section>
</body>
</html>`,
    downloadUrl: '',
    digitalProductId: '',
    isFeatured: false,
    isActive: true,
    displayOrder: 8,
  },
];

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
