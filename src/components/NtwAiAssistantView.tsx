import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Check,
  Copy,
  Headphones,
  Loader2,
  Lock,
  Megaphone,
  MessageSquare,
  Package,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { firestoreDb } from '../lib/firebase.ts';
import {
  executeNtwNotificationDraft,
  fetchNtwAgents,
  sendNtwAgentChat,
} from '../lib/api.ts';
import type {
  BusinessSettings,
  DepartmentId,
  NtwAgentId,
  NtwAgentMeta,
  NtwChatMessage,
  NtwNotificationDraft,
  Profile,
} from '../types.ts';

interface NtwAiAssistantViewProps {
  profile: Profile;
  settings: BusinessSettings;
  isOnline: boolean;
  onNavigate?: (dept: DepartmentId) => void;
}

const STORAGE_KEY_PREFIX = 'innowear_ntw_ai_chat_v1';

const FALLBACK_AGENT_META: NtwAgentMeta[] = [
  {
    id: 'ceo_assistant',
    name: 'CEO Personal Assistant',
    shortLabel: 'CEO Assistant',
    roleTitle: 'Executive Strategy & All-Module Advisor',
    description:
      'Synthesizes cross-module performance, security/audit alerts, staff directory, supplier commitments, and priority decisions for the CEO.',
    allowedRoles: ['owner'],
    accessible: false,
    starterPrompts: [
      'Give me today’s CEO executive briefing across sales, profit, stock alerts, and pending orders.',
      'What are the top 3 operational risks or urgent actions I should handle right now?',
      'Review team access, recent audit events, notification reach, and supplier balances.',
    ],
  },
  {
    id: 'financial_analysis',
    name: 'Financial Analysis Agent',
    shortLabel: 'Finance',
    roleTitle: 'Profit, Expenses & Cashflow Analyst',
    description:
      'Analyzes ZMW revenue, operating expenses, net profit, refunds, supplier payables, and daily/weekly/monthly margins.',
    allowedRoles: ['owner', 'manager'],
    accessible: false,
    starterPrompts: [
      'Give me a complete financial health check: total revenue, expenses, net profit, and outstanding balances.',
      'Break down our expenses by category and compare daily vs weekly vs monthly performance.',
      'Which supplier balances are still unpaid and how do refunds affect net operating profit?',
    ],
  },
  {
    id: 'sales_orders',
    name: 'Sales & Orders Agent',
    shortLabel: 'Sales & Orders',
    roleTitle: 'POS & Online Order Specialist',
    description:
      'Tracks POS receipts, website & WhatsApp orders, best-selling products, and payment confirmation bottlenecks.',
    allowedRoles: ['owner', 'manager', 'stock_controller', 'cashier'],
    accessible: true,
    starterPrompts: [
      'What are today’s POS and online sales totals and our top best-selling items?',
      'List pending online orders that still need payment confirmation or follow-up.',
      'Compare Airtel Money, MTN MoMo, Card, and Cash sales performance.',
    ],
  },
  {
    id: 'inventory',
    name: 'Inventory Agent',
    shortLabel: 'Inventory',
    roleTitle: 'Stock, SKU & Restock Controller',
    description:
      'Monitors clothes, shoes, handbags, curtains & carpets across sizes and colours, flagging low-stock and out-of-stock variants.',
    allowedRoles: ['owner', 'manager', 'stock_controller', 'cashier'],
    accessible: true,
    starterPrompts: [
      'Which products or size/colour variants are low on stock or out of stock right now?',
      'Show our stock breakdown across Men’s Fashion, Women’s Fashion, Shoes, Handbags, and Curtains & Carpets.',
      'Summarize the latest stock movements and suggest immediate restock priorities.',
    ],
  },
  {
    id: 'customer_support',
    name: 'Customer Support Agent',
    shortLabel: 'Support',
    roleTitle: 'Customer Experience & Order Care',
    description:
      'Resolves sizing, colour, stock availability, payment link, return/exchange, and delivery questions using live inventory and order records.',
    allowedRoles: ['owner', 'manager', 'stock_controller', 'cashier'],
    accessible: true,
    starterPrompts: [
      'Which shoes and handbags are currently in stock with available sizes?',
      'Check recent online orders waiting for Airtel Money or MTN MoMo payment.',
      'Summarize recent returns and exchanges so we can prevent repeat sizing issues.',
    ],
  },
  {
    id: 'customer_reminder',
    name: 'Customer Reminder Agent',
    shortLabel: 'Reminders',
    roleTitle: 'Follow-Ups, Loyalty & Payment Nudges',
    description:
      'Identifies unpaid online orders, VIP loyalty balances, and repeat buyers, and drafts ready-to-send customer push or WhatsApp reminders.',
    allowedRoles: ['owner', 'manager'],
    accessible: false,
    starterPrompts: [
      'Find pending online orders and draft a polite payment reminder notification for customers.',
      'Which Gold and Black & Gold VIP customers have high loyalty points we should remind?',
      'Draft a new-arrivals and loyalty check-in reminder for our mobile app & website subscribers.',
    ],
  },
  {
    id: 'marketing',
    name: 'Marketing Agent',
    shortLabel: 'Marketing',
    roleTitle: 'Promotions, New Arrivals & Campaigns',
    description:
      'Crafts high-converting Zambia fashion campaigns, seasonal promos, New Arrivals launches, and Android/Web push broadcasts.',
    allowedRoles: ['owner', 'manager'],
    accessible: false,
    starterPrompts: [
      'Check our best-selling and high-stock items and create a weekend ZMW promotion campaign.',
      'Draft a New Arrivals push notification for our website and Android app customers.',
      'Suggest a bundle campaign pairing Shoes, Handbags, and Women’s Fashion.',
    ],
  },
];

const AGENT_ICONS: Record<NtwAgentId, React.FC<{ className?: string }>> = {
  ceo_assistant: Briefcase,
  financial_analysis: BarChart3,
  sales_orders: ShoppingBag,
  inventory: Package,
  customer_support: Headphones,
  customer_reminder: Bell,
  marketing: Megaphone,
};

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-50">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono-tabular bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-[11px] text-[#F3E5AB]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function FormattedAiReply({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: { ordered: boolean; items: string[] } | null = null;

  const flushList = (keyPrefix: string) => {
    if (!listItems) return;
    if (listItems.ordered) {
      blocks.push(
        <ol
          key={`${keyPrefix}-ol`}
          className="list-decimal pl-5 space-y-1.5 text-sm text-zinc-200 leading-relaxed"
        >
          {listItems.items.map((item, i) => (
            <li key={i}>{renderInlineFormatting(item)}</li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul
          key={`${keyPrefix}-ul`}
          className="list-disc pl-5 space-y-1.5 text-sm text-zinc-200 leading-relaxed"
        >
          {listItems.items.map((item, i) => (
            <li key={i}>{renderInlineFormatting(item)}</li>
          ))}
        </ul>
      );
    }
    listItems = null;
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`empty-${index}`);
      return;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushList(`h-${index}`);
      blocks.push(
        <h4
          key={`h-${index}`}
          className="font-display text-sm font-semibold text-[#F3E5AB] pt-1"
        >
          {renderInlineFormatting(headingMatch[1])}
        </h4>
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (listItems && listItems.ordered) {
        flushList(`sw-${index}`);
      }
      if (!listItems) {
        listItems = { ordered: false, items: [] };
      }
      listItems.items.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (listItems && !listItems.ordered) {
        flushList(`sw-${index}`);
      }
      if (!listItems) {
        listItems = { ordered: true, items: [] };
      }
      listItems.items.push(orderedMatch[1]);
      return;
    }

    flushList(`p-${index}`);
    blocks.push(
      <p key={`p-${index}`} className="text-sm text-zinc-200 leading-relaxed">
        {renderInlineFormatting(line)}
      </p>
    );
  });

  flushList('end');

  return <div className="space-y-2.5">{blocks}</div>;
}

export const NtwAiAssistantView: React.FC<NtwAiAssistantViewProps> = ({
  profile,
  settings,
  isOnline,
  onNavigate,
}) => {
  const [agents, setAgents] = useState<NtwAgentMeta[]>(() =>
    FALLBACK_AGENT_META.map((a) => ({
      ...a,
      accessible: a.allowedRoles.includes(profile.role),
    }))
  );
  const [modelName, setModelName] = useState<string>('gemini-4-hydrogen');

  const defaultAgentId = useMemo<NtwAgentId>(() => {
    if (profile.role === 'owner') return 'ceo_assistant';
    if (profile.role === 'manager') return 'financial_analysis';
    if (profile.role === 'stock_controller') return 'inventory';
    return 'customer_support';
  }, [profile.role]);

  const [selectedAgentId, setSelectedAgentId] = useState<NtwAgentId>(defaultAgentId);
  const [chatsByAgent, setChatsByAgent] = useState<
    Partial<Record<NtwAgentId, NtwChatMessage[]>>
  >(() => {
    try {
      const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}_${profile.uid}`);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [includeFeedbackContext, setIncludeFeedbackContext] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [dispatchingDraftId, setDispatchingDraftId] = useState<string | null>(null);
  const [dispatchedDraftIds, setDispatchedDraftIds] = useState<Record<string, string>>({});

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;
    fetchNtwAgents()
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res.agents) && res.agents.length > 0) {
          setAgents(res.agents);
        }
        if (res.model) {
          setModelName(res.model);
        }
      })
      .catch(() => {
        // Keep role-derived local metadata fallback if offline or transient error
      });
    return () => {
      cancelled = true;
    };
  }, [isOnline, profile.role]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        `${STORAGE_KEY_PREFIX}_${profile.uid}`,
        JSON.stringify(chatsByAgent)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [chatsByAgent, profile.uid]);

  const activeAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) || agents[0],
    [agents, selectedAgentId]
  );

  const activeMessages = useMemo(
    () => chatsByAgent[selectedAgentId] || [],
    [chatsByAgent, selectedAgentId]
  );

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeMessages.length, sending, selectedAgentId]);

  const loadOptionalFeedbackSummary = useCallback(async (): Promise<string | undefined> => {
    if (!includeFeedbackContext) return undefined;
    try {
      const snap = await getDocs(
        query(collection(firestoreDb, 'customer_feedback'), orderBy('createdAt', 'desc'), limit(8))
      );
      if (snap.empty) return undefined;
      const lines = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return `- ${d.customerName || 'Customer'} (${d.rating || 5}/5, status: ${d.status || 'new'}, order: ${d.orderRef || 'N/A'}): "${String(d.message || '').slice(0, 180)}"`;
      });
      return `Recent Customer Feedback from Storefront:\n${lines.join('\n')}`;
    } catch {
      return undefined;
    }
  }, [includeFeedbackContext]);

  const handleSendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;
    if (!isOnline) {
      setError('Internet connection is required to chat with NTW AI Chat Assistant.');
      return;
    }
    if (!activeAgent?.accessible) {
      setError(`Your role (${profile.role}) does not have access to ${activeAgent?.name}.`);
      return;
    }

    setError(null);
    if (!overrideText) {
      setInput('');
    }

    const userMsg: NtwChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const previousHistory = activeMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setChatsByAgent((prev) => ({
      ...prev,
      [selectedAgentId]: [...(prev[selectedAgentId] || []), userMsg],
    }));
    setSending(true);

    try {
      const extraContext = await loadOptionalFeedbackSummary();
      const response = await sendNtwAgentChat({
        agentId: selectedAgentId,
        message: text,
        history: previousHistory,
        extraContext,
      });

      const assistantMsg: NtwChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: response.reply,
        createdAt: response.createdAt,
        toolsUsed: response.toolsUsed,
        actionDraft: response.actionDraft,
      };

      setChatsByAgent((prev) => ({
        ...prev,
        [selectedAgentId]: [...(prev[selectedAgentId] || []), assistantMsg],
      }));
    } catch (err: any) {
      setError(
        err?.message ||
          'Unable to reach NTW AI Chat Assistant right now. Please try again.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleClearThread = () => {
    setError(null);
    setChatsByAgent((prev) => ({
      ...prev,
      [selectedAgentId]: [],
    }));
  };

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDispatchDraft = async (msgId: string, draft: NtwNotificationDraft) => {
    if (!isOnline || dispatchingDraftId) return;
    setDispatchingDraftId(msgId);
    setError(null);
    try {
      const res = await executeNtwNotificationDraft(draft);
      setDispatchedDraftIds((prev) => ({
        ...prev,
        [msgId]: `Sent notification "${res.notification.title}" (${res.eligibleDevices ?? 0} device endpoints · ${res.sseCount} live listeners).`,
      }));
    } catch (err: any) {
      setError(err?.message || 'Unable to dispatch notification draft.');
    } finally {
      setDispatchingDraftId(null);
    }
  };

  const ActiveIcon = AGENT_ICONS[selectedAgentId] || Bot;
  const canSendNotifications = profile.role === 'owner' || profile.role === 'manager';

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="border border-zinc-800 bg-[#111114] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-[#D4AF37] font-medium">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{settings.businessName} IEMS · {modelName}</span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-zinc-50">
            NTW AI Chat Assistant
          </h1>
          <p className="text-sm text-zinc-400 max-w-2xl">
            Seven specialized enterprise agents connected live to your ZMW sales, inventory,
            customers, suppliers, finances, and notification channels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {canSendNotifications && (
            <label className="min-h-[38px] inline-flex items-center gap-2 border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeFeedbackContext}
                onChange={(e) => setIncludeFeedbackContext(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              <span>Include Customer Feedback</span>
            </label>
          )}
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 transition-colors cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Notification Hub</span>
            </button>
          )}
        </div>
      </section>

      {!isOnline && (
        <div className="border border-amber-500/40 bg-amber-950/25 px-4 py-3 flex items-center gap-2.5 text-xs text-amber-200">
          <WifiOff className="h-4 w-4 text-amber-400 shrink-0" />
          <span>
            Offline — NTW AI Chat Assistant requires an active internet connection to query live
            cloud data and generate responses.
          </span>
        </div>
      )}

      {/* Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 7 Agents Selector */}
        <aside className="lg:col-span-4 border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
          <div className="px-4 py-3 flex items-center justify-between">
            <p className="text-xs font-semibold text-zinc-200">Specialized NTW Agents (7)</p>
            <span className="font-mono-tabular text-[11px] text-[#D4AF37]">
              {agents.filter((a) => a.accessible).length} / 7 unlocked
            </span>
          </div>
          <div className="p-2 space-y-1">
            {agents.map((agent) => {
              const Icon = AGENT_ICONS[agent.id] || Bot;
              const isSelected = agent.id === selectedAgentId;
              const messageCount = (chatsByAgent[agent.id] || []).length;

              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => {
                    setSelectedAgentId(agent.id);
                    setError(null);
                  }}
                  className={`w-full text-left p-3 border transition-colors cursor-pointer flex items-start gap-3 ${
                    isSelected
                      ? 'bg-[#D4AF37]/12 border-[#D4AF37]/50 text-zinc-50'
                      : agent.accessible
                        ? 'bg-[#09090B] border-zinc-800/90 text-zinc-300 hover:border-zinc-700'
                        : 'bg-[#09090B]/60 border-zinc-900 text-zinc-500 opacity-75 hover:opacity-100'
                  }`}
                >
                  <div
                    className={`h-8 w-8 shrink-0 flex items-center justify-center border ${
                      isSelected
                        ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]'
                        : 'border-zinc-800 bg-[#111114] text-zinc-400'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold truncate">{agent.name}</p>
                      {!agent.accessible ? (
                        <Lock className="h-3 w-3 text-zinc-500 shrink-0" />
                      ) : messageCount > 0 ? (
                        <span className="font-mono-tabular text-[10px] text-[#D4AF37] shrink-0">
                          {messageCount}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">{agent.roleTitle}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Active Chat Panel */}
        <section className="lg:col-span-8 border border-zinc-800 bg-[#111114] flex flex-col min-h-[560px] max-h-[78vh]">
          {/* Active Agent Bar */}
          <div className="px-5 py-4 border-b border-zinc-800 flex items-start justify-between gap-4 shrink-0">
            <div className="flex items-start gap-3 min-w-0">
              <div className="h-9 w-9 shrink-0 flex items-center justify-center border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#D4AF37]">
                <ActiveIcon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-base font-semibold text-zinc-50">
                    {activeAgent.name}
                  </h2>
                  <span className="text-[11px] text-[#D4AF37] border border-[#D4AF37]/30 px-2 py-0.5">
                    {activeAgent.roleTitle}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-1">{activeAgent.description}</p>
              </div>
            </div>

            {activeMessages.length > 0 && (
              <button
                type="button"
                onClick={handleClearThread}
                className="min-h-[34px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#09090B] px-2.5 py-1 text-[11px] text-zinc-400 hover:text-zinc-100 hover:border-zinc-700 cursor-pointer shrink-0"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear Chat</span>
              </button>
            )}
          </div>

          {/* Role Lock Notice if Restricted */}
          {!activeAgent.accessible ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <div className="h-11 w-11 flex items-center justify-center border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#D4AF37]">
                <Lock className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-semibold text-zinc-100">
                {activeAgent.name} Requires Higher Clearance
              </h3>
              <p className="text-xs text-zinc-400 max-w-md leading-relaxed">
                This agent accesses sensitive company records restricted to{' '}
                <span className="text-[#F3E5AB]">
                  {activeAgent.allowedRoles.map((r) => r.replace('_', ' ')).join(' / ')}
                </span>{' '}
                accounts. Select an unlocked agent on the left to continue.
              </p>
            </div>
          ) : (
            <>
              {/* Messages Thread */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {activeMessages.length === 0 ? (
                  <div className="space-y-4 py-4">
                    <div className="border border-zinc-800/90 bg-[#09090B] p-4 space-y-2">
                      <p className="text-xs font-medium text-[#F3E5AB]">
                        Ready to assist as {activeAgent.name}
                      </p>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Ask any question about InnoWear Fashion Collection in ZMW ({settings.currencySymbol}).
                        Responses automatically inspect live database records before answering.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-medium text-zinc-400">
                        Suggested Prompts
                      </p>
                      <div className="grid grid-cols-1 gap-2">
                        {activeAgent.starterPrompts.map((prompt, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={!isOnline || sending}
                            onClick={() => void handleSendMessage(prompt)}
                            className="text-left border border-zinc-800 bg-[#09090B] hover:border-[#D4AF37]/60 px-3.5 py-2.5 text-xs text-zinc-200 transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-between gap-3"
                          >
                            <span>{prompt}</span>
                            <Send className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  activeMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.role === 'user' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[92%] sm:max-w-[85%] border p-4 space-y-2.5 ${
                          msg.role === 'user'
                            ? 'bg-[#D4AF37]/10 border-[#D4AF37]/40 text-zinc-50'
                            : 'bg-[#09090B] border-zinc-800 text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 text-[11px] text-zinc-400">
                          <span className="font-medium text-[#F3E5AB] flex items-center gap-1.5">
                            {msg.role === 'user' ? (
                              <>
                                <UserCheck className="h-3 w-3" />
                                <span>{profile.displayName}</span>
                              </>
                            ) : (
                              <>
                                <Bot className="h-3 w-3 text-[#D4AF37]" />
                                <span>{activeAgent.name}</span>
                              </>
                            )}
                          </span>
                          <span className="font-mono-tabular">
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        {msg.role === 'user' ? (
                          <p className="text-sm text-zinc-100 whitespace-pre-wrap leading-relaxed">
                            {msg.content}
                          </p>
                        ) : (
                          <FormattedAiReply text={msg.content} />
                        )}

                        {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                          <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-400">
                            Checked live data: {msg.toolsUsed.join(' · ')}
                          </div>
                        )}

                        {msg.role === 'assistant' && (
                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleCopyText(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-[#F3E5AB] cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy Reply</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}

                        {/* Action Draft Card (Push Notification / WhatsApp Follow-Up) */}
                        {msg.actionDraft && (
                          <div className="mt-2 border border-[#D4AF37]/40 bg-[#111114] p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-[#D4AF37] flex items-center gap-1.5">
                                <Bell className="h-3.5 w-3.5" />
                                <span>Ready-to-Send Notification Draft</span>
                              </span>
                              <span className="font-mono-tabular text-[10px] text-zinc-400">
                                {msg.actionDraft.targetAudience} · {msg.actionDraft.targetPlatform}
                              </span>
                            </div>
                            <div>
                              <p className="text-xs font-semibold text-zinc-100">
                                {msg.actionDraft.title}
                              </p>
                              <p className="text-xs text-zinc-300 mt-0.5 leading-relaxed">
                                {msg.actionDraft.body}
                              </p>
                            </div>

                            {msg.actionDraft.whatsappFollowUpText && (
                              <div className="border border-zinc-800 bg-[#09090B] p-2.5 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                                    <MessageSquare className="h-3 w-3" />
                                    <span>WhatsApp Follow-Up Draft</span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyText(
                                        `${msg.id}-wa`,
                                        msg.actionDraft!.whatsappFollowUpText!
                                      )
                                    }
                                    className="text-[11px] text-zinc-300 hover:text-[#F3E5AB] cursor-pointer"
                                  >
                                    {copiedId === `${msg.id}-wa` ? 'Copied!' : 'Copy WhatsApp Text'}
                                  </button>
                                </div>
                                <p className="text-[11px] text-zinc-300 whitespace-pre-wrap">
                                  {msg.actionDraft.whatsappFollowUpText}
                                </p>
                              </div>
                            )}

                            {dispatchedDraftIds[msg.id] ? (
                              <p className="text-xs text-emerald-300">
                                {dispatchedDraftIds[msg.id]}
                              </p>
                            ) : canSendNotifications ? (
                              <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                                <span className="text-[11px] text-zinc-500">
                                  Requires customer permission &amp; internet connection.
                                </span>
                                <button
                                  type="button"
                                  disabled={!isOnline || dispatchingDraftId === msg.id}
                                  onClick={() =>
                                    void handleDispatchDraft(msg.id, msg.actionDraft!)
                                  }
                                  className="min-h-[34px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
                                >
                                  {dispatchingDraftId === msg.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Bell className="h-3.5 w-3.5" />
                                  )}
                                  <span>Send Customer Notification</span>
                                </button>
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}

                {sending && (
                  <div className="flex items-start">
                    <div className="border border-zinc-800 bg-[#09090B] px-4 py-3 flex items-center gap-2.5 text-xs text-[#F3E5AB]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4AF37]" />
                      <span>{activeAgent.name} is inspecting live IEMS data...</span>
                    </div>
                  </div>
                )}

                <div ref={threadEndRef} />
              </div>

              {error && (
                <div className="mx-5 mb-3 border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 flex items-start gap-2 text-xs text-red-200">
                  <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendMessage();
                }}
                className="border-t border-zinc-800 p-4 bg-[#0D0D10] shrink-0"
              >
                <div className="flex items-end gap-2.5">
                  <textarea
                    rows={2}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    disabled={!isOnline || sending}
                    placeholder={`Ask ${activeAgent.name} anything about ${settings.businessName}...`}
                    className="flex-1 resize-none border border-zinc-800 bg-[#09090B] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={!isOnline || sending || !input.trim()}
                    className="min-h-[44px] inline-flex items-center gap-2 bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span>Send</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
