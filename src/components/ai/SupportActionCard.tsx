import React from 'react';
import {
  ExternalLink,
  Headphones,
  MessageCircle,
  ShieldAlert,
} from 'lucide-react';
import type { PageView } from '../../types';
import type { SupportPayload } from '../../services/aiService';
import {
  openWhatsAppUrl,
  SHOPCART_WHATSAPP_BASE_URL,
  SHOPCART_WHATSAPP_NUMBER_DISPLAY,
} from '../../utils/whatsapp';

interface SupportActionCardProps {
  supportData: SupportPayload;
  isDark: boolean;
  onNavigate: (page: PageView) => void;
}

function getSafeShopcartWhatsAppUrl(rawUrl?: string): string {
  if (rawUrl && rawUrl.startsWith(`${SHOPCART_WHATSAPP_BASE_URL}`)) {
    return rawUrl;
  }
  return SHOPCART_WHATSAPP_BASE_URL;
}

export const SupportActionCard: React.FC<SupportActionCardProps> = ({
  supportData,
  isDark,
  onNavigate,
}) => {
  const { topicLabel, escalation, actions, privacyWarning } = supportData;
  const safeWhatsAppUrl = getSafeShopcartWhatsAppUrl(escalation?.whatsappUrl);
  const isEscalationRecommended = Boolean(escalation?.recommended);

  return (
    <div className="space-y-2.5 pt-0.5">
      {privacyWarning && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${
            isDark
              ? 'bg-rose-950/35 border-rose-800/70 text-rose-200'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
          <p className="leading-snug font-medium">{privacyWarning}</p>
        </div>
      )}

      {isEscalationRecommended ? (
        <div
          className={`rounded-2xl border p-3.5 space-y-3 ${
            isDark
              ? 'bg-neutral-900/80 border-neutral-800'
              : 'bg-neutral-50/90 border-neutral-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                isDark
                  ? 'bg-emerald-950/70 text-emerald-400 border border-emerald-800/60'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              <Headphones className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span
                  className={`text-xs font-semibold ${
                    isDark ? 'text-white' : 'text-neutral-900'
                  }`}
                >
                  {topicLabel} · Human Support
                </span>
                <span
                  className={`text-[11px] font-mono ${
                    isDark ? 'text-neutral-400' : 'text-neutral-500'
                  }`}
                >
                  {escalation.phoneDisplay || SHOPCART_WHATSAPP_NUMBER_DISPLAY}
                </span>
              </div>
              <p
                className={`text-[11.5px] mt-0.5 leading-relaxed ${
                  isDark ? 'text-neutral-300' : 'text-neutral-600'
                }`}
              >
                {escalation.reason}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openWhatsAppUrl(safeWhatsAppUrl)}
              className="px-3.5 py-2 rounded-xl bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{escalation.label || 'Contact Shopcart Support'}</span>
              <ExternalLink className="w-3 h-3 opacity-85 shrink-0" />
            </button>

            {actions.map((act) => (
              <button
                key={`${act.page}-${act.label}`}
                type="button"
                onClick={() => onNavigate(act.page as PageView)}
                className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-neutral-900 hover:bg-neutral-800 border-neutral-700 text-neutral-200'
                    : 'bg-white hover:bg-neutral-100 border-neutral-200 text-neutral-800'
                }`}
              >
                <ExternalLink className="w-3 h-3 shrink-0" />
                <span>{act.label}</span>
              </button>
            ))}
          </div>

          <p
            className={`text-[10.5px] leading-snug ${
              isDark ? 'text-neutral-500' : 'text-neutral-500'
            }`}
          >
            Opens WhatsApp ({SHOPCART_WHATSAPP_NUMBER_DISPLAY}) with your enquiry prefilled so the Shopcart team can reply directly.
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {actions.map((act) => (
            <button
              key={`${act.page}-${act.label}`}
              type="button"
              onClick={() => onNavigate(act.page as PageView)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isDark
                  ? 'bg-neutral-900 hover:bg-neutral-800 border-neutral-800 text-neutral-200'
                  : 'bg-neutral-50 hover:bg-neutral-100 border-neutral-200 text-neutral-800'
              }`}
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span>{act.label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => openWhatsAppUrl(safeWhatsAppUrl)}
            className="px-3 py-1.5 rounded-xl bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{escalation?.label || 'Contact Shopcart Support'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
