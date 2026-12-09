import React, { useState } from 'react';
import {
  Sparkles,
  Loader2,
  Check,
  AlertCircle,
  Copy,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
} from 'lucide-react';
import {
  generateAdminProductDescription,
  GeneratedProductDescriptionDraft,
} from '../../services/aiService';

interface AdminAiDescriptionToolProps {
  productName: string;
  brand?: string;
  category?: string;
  price?: number;
  onApplyDraft: (
    draft: GeneratedProductDescriptionDraft,
    options: { replaceTitle: boolean; appendSpecs: boolean }
  ) => void;
}

export const AdminAiDescriptionTool: React.FC<AdminAiDescriptionToolProps> = ({
  productName,
  brand,
  category,
  price,
  onApplyDraft,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [rawNotes, setRawNotes] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [engine, setEngine] = useState<'gemini' | 'groq' | 'openai' | 'rule-based' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<GeneratedProductDescriptionDraft | null>(null);
  const [replaceTitle, setReplaceTitle] = useState(false);
  const [appendSpecs, setAppendSpecs] = useState(true);
  const [copiedSeo, setCopiedSeo] = useState(false);
  const [appliedToast, setAppliedToast] = useState(false);

  const handleGenerate = async () => {
    setError(null);
    setAppliedToast(false);
    const cleanName = productName.trim();
    if (!cleanName) {
      setError('Enter a Product Name above first so the generator has a grounded starting point.');
      return;
    }

    const features = rawNotes
      .split(/\n|[,;]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .slice(0, 12);

    setIsGenerating(true);
    try {
      const res = await generateAdminProductDescription({
        name: cleanName,
        brand: brand?.trim() || undefined,
        category: category?.trim() || undefined,
        price: Number.isFinite(Number(price)) && Number(price) > 0 ? Number(price) : undefined,
        notes: rawNotes.trim() || undefined,
        features: features.length > 0 ? features : undefined,
      });

      if (!res.success || !res.draft) {
        setError(res.error || 'Could not generate description draft.');
        return;
      }

      setDraft(res.draft);
      setEngine(res.engine || 'rule-based');
      setNotice(res.notice || null);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApply = () => {
    if (!draft) return;
    onApplyDraft(draft, { replaceTitle, appendSpecs });
    setAppliedToast(true);
    setTimeout(() => setAppliedToast(false), 3000);
  };

  const handleCopySeo = async () => {
    if (!draft) return;
    const seoBlock = `SEO Title: ${draft.seoTitle}\nSEO Meta Description: ${draft.seoMetaDescription}`;
    try {
      await navigator.clipboard.writeText(seoBlock);
      setCopiedSeo(true);
      setTimeout(() => setCopiedSeo(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="sm:col-span-2 rounded-2xl border border-amber-200 bg-amber-50/50 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-amber-50 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#e58400] text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-900">
              AI Product Copy &amp; SEO Generator
            </p>
            <p className="text-[11px] text-slate-600">
              Draft title, descriptions, highlights, specs &amp; SEO copy from your verified facts (review before saving)
            </p>
          </div>
        </div>
        {isExpanded ? (
          <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
        )}
      </button>

      {isExpanded && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-amber-200/80 space-y-3 bg-white/80">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Verified Product Facts / Key Points (used strictly — no claims will be invented)
            </label>
            <textarea
              rows={2}
              value={rawNotes}
              onChange={(e) => setRawNotes(e.target.value)}
              placeholder="e.g. Bluetooth 5.3, 40-hour battery, USB-C charging, lightweight foldable design, includes carrying pouch"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#e58400]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating}
              className="px-3.5 py-2 rounded-xl bg-[#e58400] hover:bg-[#c76f00] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating Draft...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate Draft Copy</span>
                </>
              )}
            </button>

            <span className="text-[10px] text-slate-500 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              Drafts are never saved until you apply &amp; submit the form
            </span>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {draft && (
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-[11px] font-bold text-slate-900">
                  Review Generated Draft
                </span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700">
                  {engine === 'gemini'
                    ? 'Gemini AI Draft'
                    : engine === 'groq'
                      ? 'Groq AI Draft'
                      : engine === 'openai'
                        ? 'OpenAI AI Draft'
                        : 'Structured Template (Free Mode)'}
                </span>
              </div>

              {notice && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  {notice}
                </p>
              )}

              <div className="space-y-2 text-[11px]">
                <div>
                  <span className="font-bold text-slate-600">Suggested Title: </span>
                  <span className="text-slate-900">{draft.suggestedTitle}</span>
                </div>
                <div>
                  <span className="font-bold text-slate-600">Short Description: </span>
                  <span className="text-slate-900">{draft.shortDescription}</span>
                </div>
                <div>
                  <span className="font-bold text-slate-600 block mb-0.5">Full Description:</span>
                  <p className="text-slate-800 whitespace-pre-line bg-slate-50 p-2 rounded-lg border border-slate-100">
                    {draft.fullDescription}
                  </p>
                </div>

                {draft.highlights.length > 0 && (
                  <div>
                    <span className="font-bold text-slate-600 block mb-0.5">Key Highlights:</span>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-800">
                      {draft.highlights.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {Object.keys(draft.specifications || {}).length > 0 && (
                  <div>
                    <span className="font-bold text-slate-600 block mb-0.5">Structured Specs:</span>
                    <div className="bg-slate-50 p-2 rounded-lg border border-slate-100 font-mono text-[10px] text-slate-700 space-y-0.5">
                      {Object.entries(draft.specifications).map(([k, v]) => (
                        <div key={k}>
                          {k}: {v}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700">SEO Metadata Preview</span>
                    <button
                      type="button"
                      onClick={handleCopySeo}
                      className="text-[10px] font-bold text-[#e58400] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedSeo ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedSeo ? 'Copied' : 'Copy SEO'}</span>
                    </button>
                  </div>
                  <p className="text-slate-900">
                    <strong className="text-slate-600">Title:</strong> {draft.seoTitle}
                  </p>
                  <p className="text-slate-700">
                    <strong className="text-slate-600">Meta:</strong> {draft.seoMetaDescription}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-700">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={replaceTitle}
                      onChange={(e) => setReplaceTitle(e.target.checked)}
                      className="accent-[#e58400] cursor-pointer"
                    />
                    <span>Also update Title</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={appendSpecs}
                      onChange={(e) => setAppendSpecs(e.target.checked)}
                      className="accent-[#e58400] cursor-pointer"
                    />
                    <span>Fill Specifications</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleApply}
                  className="px-3.5 py-1.5 rounded-lg bg-[#2e3338] hover:bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 text-amber-400" />
                  <span>{appliedToast ? 'Applied to Form!' : 'Apply Approved Copy'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
