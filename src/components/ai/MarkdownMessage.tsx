import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface MarkdownMessageProps {
  content: string;
  isDark?: boolean;
}

function sanitizeSafeLink(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function renderInline(text: string, isDark: boolean): React.ReactNode[] {
  // Tokenize inline markdown safely: code, links, bold, italic
  const pattern =
    /(`[^`\n]+`)|(\[[^\]]+\]\((https?:\/\/[^\s)]+)\))|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)/g;

  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }

    const full = match[0];
    if (match[1]) {
      const code = full.slice(1, -1);
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className={`px-1.5 py-0.5 rounded font-mono text-[0.88em] break-words ${
            isDark ? 'bg-neutral-800 text-neutral-100' : 'bg-neutral-100 text-neutral-900'
          }`}
        >
          {code}
        </code>
      );
    } else if (match[2] && match[3]) {
      const labelMatch = full.match(/^\[([^\]]+)\]/);
      const label = labelMatch ? labelMatch[1] : match[3];
      const safeHref = sanitizeSafeLink(match[3]);
      if (safeHref) {
        nodes.push(
          <a
            key={`a-${keyIdx++}`}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 font-medium break-all ${
              isDark
                ? 'text-amber-400 hover:text-amber-300'
                : 'text-[#c76800] hover:text-[#a65500]'
            }`}
          >
            {label}
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else if (match[4]) {
      nodes.push(
        <strong
          key={`b-${keyIdx++}`}
          className={`font-semibold ${isDark ? 'text-white' : 'text-neutral-950'}`}
        >
          {full.slice(2, -2)}
        </strong>
      );
    } else if (match[5]) {
      nodes.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {full.slice(1, -1)}
        </em>
      );
    }

    lastIdx = match.index + full.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }

  return nodes;
}

const CodeBlock: React.FC<{ language: string; code: string; isDark: boolean }> = ({
  language,
  code,
  isDark,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div
      className={`my-2.5 rounded-xl overflow-hidden border ${
        isDark ? 'border-neutral-800 bg-neutral-950' : 'border-neutral-200 bg-neutral-950'
      }`}
    >
      <div className="flex items-center justify-between px-3.5 py-1.5 bg-neutral-900 text-[11px] text-neutral-400 border-b border-neutral-800">
        <span className="font-mono lowercase">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-neutral-300 hover:text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs sm:text-[13px] leading-relaxed font-mono text-neutral-100">
        <code>{code}</code>
      </pre>
    </div>
  );
};

export const MarkdownMessage: React.FC<MarkdownMessageProps> = ({ content, isDark = false }) => {
  const normalized = String(content || '').replace(/\r\n/g, '\n');

  // Split out fenced code blocks first
  const segments: Array<{ type: 'text' | 'code'; content: string; language?: string }> = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: normalized.slice(lastIndex, match.index) });
    }
    segments.push({
      type: 'code',
      language: match[1] || '',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < normalized.length) {
    segments.push({ type: 'text', content: normalized.slice(lastIndex) });
  }

  return (
    <div className="space-y-2.5 text-[14.5px] sm:text-[15px] leading-[1.68] break-words min-w-0">
      {segments.map((seg, segIdx) => {
        if (seg.type === 'code') {
          return (
            <CodeBlock
              key={`code-${segIdx}`}
              language={seg.language || ''}
              code={seg.content}
              isDark={isDark}
            />
          );
        }

        const lines = seg.content.split('\n');
        const elements: React.ReactNode[] = [];
        let i = 0;

        while (i < lines.length) {
          const line = lines[i];
          const trimmed = line.trim();

          if (!trimmed) {
            i += 1;
            continue;
          }

          // Horizontal rule
          if (/^([-*_]){3,}$/.test(trimmed)) {
            elements.push(
              <hr
                key={`hr-${segIdx}-${i}`}
                className={isDark ? 'border-neutral-800 my-2' : 'border-neutral-200 my-2'}
              />
            );
            i += 1;
            continue;
          }

          // Headings
          const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
          if (headingMatch) {
            const level = headingMatch[1].length;
            const headingText = headingMatch[2];
            const cls =
              level === 1
                ? `text-base sm:text-lg font-bold tracking-tight mt-2 ${isDark ? 'text-white' : 'text-neutral-950'}`
                : level === 2
                  ? `text-[15px] sm:text-base font-semibold tracking-tight mt-1.5 ${isDark ? 'text-white' : 'text-neutral-950'}`
                  : `text-sm sm:text-[15px] font-semibold mt-1 ${isDark ? 'text-neutral-100' : 'text-neutral-900'}`;
            elements.push(
              <div key={`h-${segIdx}-${i}`} className={cls}>
                {renderInline(headingText, isDark)}
              </div>
            );
            i += 1;
            continue;
          }

          // Blockquote (subtle hairline surface, no thick left bar)
          if (trimmed.startsWith('>')) {
            const quoteLines: string[] = [];
            while (i < lines.length && lines[i].trim().startsWith('>')) {
              quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
              i += 1;
            }
            elements.push(
              <blockquote
                key={`q-${segIdx}-${i}`}
                className={`px-3.5 py-2.5 rounded-xl border text-[13.5px] ${
                  isDark
                    ? 'bg-neutral-900 border-neutral-800 text-neutral-300'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                }`}
              >
                {renderInline(quoteLines.join(' '), isDark)}
              </blockquote>
            );
            continue;
          }

          // Unordered list
          if (/^[-*•]\s+/.test(trimmed)) {
            const items: string[] = [];
            while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
              items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
              i += 1;
            }
            elements.push(
              <ul
                key={`ul-${segIdx}-${i}`}
                className="list-disc pl-5 space-y-1.5 marker:text-neutral-400"
              >
                {items.map((item, idx) => (
                  <li key={idx} className="pl-0.5">
                    {renderInline(item, isDark)}
                  </li>
                ))}
              </ul>
            );
            continue;
          }

          // Ordered list
          if (/^\d+\.\s+/.test(trimmed)) {
            const items: string[] = [];
            while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
              items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
              i += 1;
            }
            elements.push(
              <ol
                key={`ol-${segIdx}-${i}`}
                className="list-decimal pl-5 space-y-1.5 marker:text-neutral-400 marker:font-medium"
              >
                {items.map((item, idx) => (
                  <li key={idx} className="pl-0.5">
                    {renderInline(item, isDark)}
                  </li>
                ))}
              </ol>
            );
            continue;
          }

          // Paragraph (group contiguous regular lines)
          const paraLines: string[] = [trimmed];
          i += 1;
          while (
            i < lines.length &&
            lines[i].trim() !== '' &&
            !/^(#{1,3}\s+|[-*•]\s+|\d+\.\s+|>|([-*_]){3,}$)/.test(lines[i].trim())
          ) {
            paraLines.push(lines[i].trim());
            i += 1;
          }
          elements.push(
            <p key={`p-${segIdx}-${i}`} className="whitespace-pre-wrap break-words">
              {renderInline(paraLines.join('\n'), isDark)}
            </p>
          );
        }

        return <React.Fragment key={`seg-${segIdx}`}>{elements}</React.Fragment>;
      })}
    </div>
  );
};
