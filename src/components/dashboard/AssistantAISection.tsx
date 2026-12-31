import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, Trash2, User as UserIcon } from 'lucide-react';
import { auth } from '../../firebase';
import { ChatMessage, UserProfile } from '../../types/kora';
import { apiUrl } from '../../utils/apiUrl';

interface AssistantAISectionProps {
  profile: UserProfile;
  onOpenSupportTickets: () => void;
}

const QUICK_PROMPTS = [
  'Quels sont les frais et le montant minimum de retrait ?',
  'Expliquez le parrainage sur 3 niveaux KoraCapital.',
  'Comment lire un chandelier japonais et la moyenne mobile 20 ?',
  'Quelle est la différence entre les 6 packs de placement ?',
];

function renderSafeParagraphs(text: string): React.ReactNode {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        // Strip raw markdown asterisks visually while staying strictly text-safe
        const clean = trimmed.replace(/\*\*/g, '');
        if (clean.startsWith('- ') || clean.startsWith('• ')) {
          return (
            <p key={i} className="pl-3 relative">
              <span className="absolute left-0 text-[#1E40AF]">•</span>
              {clean.slice(2)}
            </p>
          );
        }
        return <p key={i}>{clean}</p>;
      })}
    </div>
  );
}

export const AssistantAISection: React.FC<AssistantAISectionProps> = ({
  profile,
  onOpenSupportTickets,
}) => {
  const firstName = profile.displayName.trim().split(/\s+/)[0] || profile.displayName;
  const welcomeMessage: ChatMessage = {
    id: 'welcome',
    role: 'assistant',
    text: `Bonjour ${firstName}. Je suis l’Assistante IA de KoraCapital.\n\nJe peux vous aider sur le fonctionnement de votre compte (packs, retraits dès 2 000 FCFA, frais 15 %, parrainage 10/5/2 %) ainsi que sur l’analyse boursière générale (chandeliers, tendances, gestion du risque). Que souhaitez-vous savoir ?`,
    createdAtMs: Date.now(),
  };

  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const sendMessage = async (textRaw: string) => {
    const cleanText = textRaw.trim();
    if (!cleanText || sending) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: cleanText,
      createdAtMs: Date.now(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setError(null);
    setSending(true);

    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('Veuillez vous reconnecter pour contacter l’Assistante IA.');
      }
      const idToken = await currentUser.getIdToken();

      const payloadMessages = nextHistory
        .filter((m) => m.id !== 'welcome')
        .slice(-12)
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await fetch(apiUrl('/api/assistant/chat'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ messages: payloadMessages }),
      });

      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Réponse indisponible pour le moment.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: data.reply as string,
          createdAtMs: Date.now(),
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erreur de communication avec l’Assistante IA.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Main Conversational Panel */}
      <div className="xl:col-span-8 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl overflow-hidden flex flex-col min-h-[600px] max-h-[78vh]">
        <div className="px-5 py-4 bg-[#FFFFFF] border-b border-[#E2E8F0] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] border border-[#BFDBFE] flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-[#1E40AF]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#0F172A] truncate">
                Assistante IA KoraCapital
              </h2>
              <p className="text-[11px] text-[#64748B] truncate">
                Support plateforme &amp; analyse boursière générale
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setMessages([welcomeMessage]);
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] text-[11px] font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Effacer</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="w-8 h-8 rounded-lg bg-[#F1F5F9] border border-[#BFDBFE] flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4 text-[#1E40AF]" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                    isUser
                      ? 'bg-[#1E40AF] text-white'
                      : 'bg-[#FFFFFF] border border-[#E2E8F0] text-[#1E293B]'
                  }`}
                >
                  {renderSafeParagraphs(msg.text)}
                </div>
                {isUser && (
                  <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center shrink-0 mt-0.5">
                    <UserIcon className="w-4 h-4 text-[#1E40AF]" />
                  </div>
                )}
              </div>
            );
          })}

          {sending && (
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#F1F5F9] border border-[#BFDBFE] flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-[#1E40AF]" />
              </div>
              <div className="rounded-2xl px-4 py-3 bg-[#FFFFFF] border border-[#E2E8F0] text-xs text-[#64748B]">
                Analyse et rédaction de la réponse...
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {error}
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        <form onSubmit={handleSubmit} className="p-4 border-t border-[#E2E8F0] bg-[#FFFFFF]">
          <div className="flex items-end gap-2.5">
            <textarea
              rows={2}
              maxLength={1200}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Posez votre question sur KoraCapital ou sur les marchés boursiers..."
              className="flex-1 resize-none bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="h-[46px] px-4 rounded-xl bg-[#1E40AF] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Envoyer</span>
            </button>
          </div>
          <p className="text-[10px] text-slate-500 mt-2">
            Réponses informatives uniquement — aucun conseil financier personnalisé ni garantie de gain.
          </p>
        </form>
      </div>

      {/* Right Context & Quick Questions */}
      <div className="xl:col-span-4 space-y-5">
        <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0F172A]">Questions fréquentes</h3>
          <div className="space-y-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(q)}
                className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] hover:border-[#BFDBFE] text-xs text-[#1E293B] transition-colors cursor-pointer disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0F172A]">Besoin d’un suivi de dossier ?</h3>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Pour une demande nominative concernant une transaction précise ou un ticket officiel, vous pouvez également écrire à l’administration.
          </p>
          <button
            type="button"
            onClick={onOpenSupportTickets}
            className="w-full py-2.5 px-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-xs font-semibold text-[#0F172A] cursor-pointer"
          >
            Ouvrir mes tickets d’assistance
          </button>
        </div>
      </div>
    </div>
  );
};
