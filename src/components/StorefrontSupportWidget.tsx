import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Headphones,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { sendStorefrontSupportChat } from '../lib/api.ts';

interface StorefrontSupportWidgetProps {
  businessName: string;
  isOpen: boolean;
  onClose: () => void;
}

interface SupportMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolsUsed?: string[];
  createdAt: string;
}

const STARTER_QUESTIONS = [
  'What new arrivals, shoes, and handbags are in stock right now?',
  'How can I pay with Airtel Money, MTN MoMo, or Card?',
  'Do you have Curtains & Carpets available and what are the prices?',
];

function renderFormattedText(text: string): React.ReactNode[] {
  return text.split(/\r?\n/).map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-1.5" />;
    const parts = trimmed.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={i} className="text-xs text-zinc-200 leading-relaxed">
        {parts.map((part, idx) =>
          part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
            <strong key={idx} className="font-semibold text-zinc-50">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <React.Fragment key={idx}>{part}</React.Fragment>
          )
        )}
      </p>
    );
  });
}

export const StorefrontSupportWidget: React.FC<StorefrontSupportWidgetProps> = ({
  businessName,
  isOpen,
  onClose,
}) => {
  const [messages, setMessages] = useState<SupportMsg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [isOpen, messages.length, sending]);

  if (!isOpen) return null;

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    setError(null);
    if (!overrideText) setInput('');

    const userMsg: SupportMsg = {
      id: `su_${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const history = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await sendStorefrontSupportChat({
        message: text,
        history,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `sa_${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          toolsUsed: res.toolsUsed,
          createdAt: res.createdAt,
        },
      ]);
    } catch (err: any) {
      setError(
        err?.message ||
          'NTW Customer Support Assistant is unavailable right now. Please try again shortly.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="NTW AI Customer Support"
    >
      <div className="w-full sm:max-w-lg h-[85vh] sm:h-[620px] border border-[#D4AF37]/50 bg-[#111114] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 bg-[#0D0D10] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 shrink-0 flex items-center justify-center border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#D4AF37]">
              <Headphones className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-[#D4AF37] font-medium">
                <Sparkles className="h-3 w-3" />
                <span>NTW AI Chat Assistant</span>
              </div>
              <h2 className="font-display text-sm font-semibold text-zinc-50 truncate">
                {businessName} Customer Support Agent
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close customer support chat"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center border border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#09090B]">
          {messages.length === 0 ? (
            <div className="space-y-3 py-2">
              <div className="border border-zinc-800 bg-[#111114] p-3.5 space-y-1.5">
                <p className="text-xs font-semibold text-[#F3E5AB]">
                  Welcome to {businessName} Support
                </p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Ask about available clothes, shoes, handbags, curtains &amp; carpets, ZMW prices,
                  sizes, colours, delivery, or mobile money payments.
                </p>
              </div>
              <div className="space-y-1.5">
                <p className="text-[11px] text-zinc-500 font-medium">Quick Questions</p>
                {STARTER_QUESTIONS.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSend(q)}
                    className="w-full text-left border border-zinc-800 bg-[#111114] hover:border-[#D4AF37]/60 px-3 py-2 text-xs text-zinc-200 transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <span>{q}</span>
                    <Send className="h-3 w-3 text-[#D4AF37] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[88%] border p-3 space-y-1.5 ${
                    msg.role === 'user'
                      ? 'bg-[#D4AF37]/12 border-[#D4AF37]/40 text-zinc-100'
                      : 'bg-[#111114] border-zinc-800 text-zinc-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[10px] text-zinc-400">
                    <span className="font-medium text-[#F3E5AB] flex items-center gap-1">
                      {msg.role === 'assistant' && <Bot className="h-3 w-3 text-[#D4AF37]" />}
                      <span>{msg.role === 'user' ? 'You' : 'Customer Support Agent'}</span>
                    </span>
                    <span className="font-mono-tabular">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  {msg.role === 'user' ? (
                    <p className="text-xs text-zinc-100 whitespace-pre-wrap leading-relaxed">
                      {msg.content}
                    </p>
                  ) : (
                    <div className="space-y-1">{renderFormattedText(msg.content)}</div>
                  )}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-start">
              <div className="border border-zinc-800 bg-[#111114] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#F3E5AB]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4AF37]" />
                <span>Checking live store inventory...</span>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {error && (
          <div className="mx-4 my-2 border border-red-500/40 bg-red-950/30 px-3 py-2 flex items-start gap-2 text-xs text-red-200">
            <AlertCircle className="h-3.5 w-3.5 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-3 border-t border-zinc-800 bg-[#0D0D10] flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            placeholder="Ask about sizes, prices, stock, or payment..."
            className="flex-1 min-h-[40px] border border-zinc-800 bg-[#09090B] px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="min-h-[40px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>Ask</span>
          </button>
        </form>
      </div>
    </div>
  );
};
