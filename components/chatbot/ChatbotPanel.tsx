"use client";

import { getAttribution } from "@/lib/pilotage/attribution-client";
import { useEffect, useRef, useState } from "react";
import { safeInternalPath } from "@/lib/security/sanitize";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { ContactReveal } from "@/components/contact-reveal";
import { Turnstile, type TurnstileHandle } from "@/components/ui/Turnstile";
import { getGreetingKey, type GreetingKey } from "./page-context";
import { replyText } from "@/lib/chatbot/reply";
import { sansGras } from "@/lib/faq/gras";
import { cleContact, contactEnAttente, issueAccord, type RetourAccord } from "@/lib/chatbot/accord";
import { posterFormulaire } from "@/lib/forms/envoi-formulaire";
import { ELENA_MAX_MESSAGE_CHARS } from "@/lib/elena/limits";
import { TexteEntier } from "@/components/ui/NomPropre";
import { TexteGras } from "@/components/ui/TexteGras";
import { typographie } from "@/lib/format/typographie";

// Sprint ELENA-AVATAR : avatar photo de profil place dans public/.
// 512x512, decline en 3 tailles via next/image + sizes (bulle 56/64,
// header panel 40, side message 32). Ring cuivre discret autour pour
// rester dans la charte MAPA (--gold).
const AVATAR_SRC = "/elena-avatar.jpg";

interface ElenaCard {
  id: string;
  title: string;
  place: string;
  price: string;
  href: string;
  cover: string | null;
  banner: string | null;
}

interface Message {
  role: "user" | "assistant";
  content: string;
  /** Bouton de l'entree (chemin interne prefixe de la langue). */
  button?: { href: string; label: string } | null;
  /** Biens trouves (recherche). */
  properties?: ElenaCard[] | null;
  /** Entree par defaut : proposition de prise de contact. */
  offerContact?: boolean;
  /** Coordonnees detectees sur ce tour, en attente de consentement explicite. */
  contactDetected?: { email?: string; phone?: string } | null;
}

interface NavigateIntent {
  action: "navigate";
  url: string;
}

export function ChatbotPanel({
  open,
  onClose,
  pageContext,
}: {
  open: boolean;
  onClose: () => void;
  pageContext: string;
}) {
  const locale = useLocale();
  const t = useTranslations("chatbot");
  const tRgpd = useTranslations("rgpd");
  const tContact = useTranslations("contact");
  const router = useRouter();

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  // Coordonnees pour lesquelles le visiteur a deja repondu (cleContact).
  const [consentAnswered, setConsentAnswered] = useState<string[]>([]);
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentFeedback, setConsentFeedback] = useState<RetourAccord | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileUnavailable, setTurnstileUnavailable] = useState(false);
  const turnstileRef = useRef<TurnstileHandle>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Message d'accueil : uniquement la CLE vient de la logique (contexte de
  // page), le texte vient integralement de next-intl (3 langues). Point 2 —
  // phrase IA integree a l'accueil.
  useEffect(() => {
    if (!open || messages.length > 0) return;
    const key: GreetingKey = getGreetingKey(pageContext);
    const greeting = `${t(key)} ${t("greeting_ai_suffix")}`;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: seed initial assistant greeting once panel opens
    setMessages([{ role: "assistant", content: greeting }]);
  }, [open, messages.length, pageContext, t]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, consentFeedback]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Dernieres coordonnees detectees dans la conversation, en attente de
  // consentement explicite (point 5). Tant que l'utilisateur n'a pas
  // repondu, la carte de consentement reste affichee sur le dernier tour
  // qui en porte une, meme apres un echec de l'envoi.
  const pendingContact = contactEnAttente(messages.map((m) => m.contactDetected), consentAnswered);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || pending) return;

    const userMsg: Message = { role: "user", content: text };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    setPending(true);

    try {
      const res = await fetch("/api/chatbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map(({ role, content }) => ({ role, content: role === "assistant" ? sansGras(content) : content })),
          locale,
          pageContext,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        reply?: string;
        intent?: NavigateIntent | null;
        button?: { href: string; label: string } | null;
        properties?: ElenaCard[] | null;
        offerContact?: boolean;
        contactDetected?: { email?: string; phone?: string } | null;
      };
      // Bulle vide (etape 0, dec. 2026) : une reponse d'erreur (429, 400,
      // 500) n'a pas de texte ; avant, elle s'affichait comme une bulle
      // vide. Desormais toujours un texte : limite atteinte ou erreur.
      // Audit F22 : 429 = trop de messages en une minute, pas la limite du jour
      // (celle-la arrive avec son propre texte).
      const reply = replyText(json?.reply, res.status, { rate: tContact("error_limit"), error: t("network_error") });
      // Bouton : chemin interne seulement (jamais de lien externe).
      const button = json?.button && safeInternalPath(json.button.href) ? { href: safeInternalPath(json.button.href) as string, label: json.button.label } : null;
      const properties = (json?.properties ?? []).filter((p) => safeInternalPath(p.href));
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: reply, button, properties, offerContact: json?.offerContact === true, contactDetected: json?.contactDetected },
      ]);
      // Sprint ELENA-NAV C2 — navigation declenchee par l'intent LLM.
      // Delay 900ms pour laisser le temps de voir le message + scroll.
      if (
        json?.intent &&
        json.intent.action === "navigate" &&
        safeInternalPath(json.intent.url)
      ) {
        // Chemin interne uniquement : "//site-externe" ou "/\site" refuses
        // (redirection ouverte par injection de consigne, OWASP ASVS 5.1.5).
        const target = safeInternalPath(json.intent.url) as string;
        setTimeout(() => router.push(target), 900);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: t("network_error") },
      ]);
    } finally {
      setPending(false);
    }
  };

  const submitConsent = async (decision: "accept" | "decline") => {
    if (!pendingContact) return;
    setConsentBusy(true);
    setConsentFeedback(null);
    // Audit F9 : le jeton anti-robots ne sert qu'une fois, un neuf est demande
    // apres chaque essai.
    const res = await posterFormulaire(
      "/api/chatbot",
      {
        action: "consent",
        attribution: getAttribution(),
        decision,
        email: pendingContact.email,
        phone: pendingContact.phone,
        locale,
        pageContext,
        turnstile_token: turnstileToken ?? undefined,
        transcript: messages.map((m) => `${m.role}: ${sansGras(m.content)}`).join("\n").slice(0, 2000),
      },
      () => {
        setTurnstileToken(null);
        turnstileRef.current?.reset();
      },
    );
    const { repondu, retour } = issueAccord(decision, res);
    if (repondu) setConsentAnswered((prev) => [...prev, cleContact(pendingContact)]);
    setConsentFeedback(retour);
    setConsentBusy(false);
  };

  const needsTurnstile = Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && !turnstileUnavailable,
  );

  return (
    // Audit J42 : fermee, la fenetre reste dans la page pour l'animation ;
    // « inert » la retire du clavier et du lecteur d'ecran.
    <div
      role="dialog"
      aria-label={t("avatar_alt")}
      inert={!open}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className={`fixed bottom-0 right-0 z-50 m-2 w-[calc(100%-1rem)] max-w-md transition-all duration-300 sm:bottom-5 sm:right-5 sm:m-0 sm:w-[400px] print:hidden ${
        open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
      }`}
    >
      <div className="flex h-[min(78dvh,620px)] flex-col overflow-hidden rounded-2xl border border-gold/40 bg-bg shadow-2xl shadow-ink/20">
        {/* Header — Sprint ELENA-AVATAR : avatar 40px rond + liseré cuivre.
            Point 2 : mention IA permanente, dans les 3 langues. */}
        <header className="flex items-center justify-between gap-3 border-b border-line bg-bg-soft px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="relative block size-10 shrink-0 overflow-hidden rounded-full ring-2 ring-gold/60">
              <Image src={AVATAR_SRC} alt={t("avatar_alt")} fill sizes="40px" className="object-cover" />
            </span>
            <div>
              <p className="font-display text-base font-bold text-ink">Eléna</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-ink-soft">
                {t("ai_notice")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close_label")}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-line text-ink-mid transition-colors hover:border-gold hover:text-gold-text"
          >
            <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        {/* Messages */}
        <div role="log" aria-live="polite" className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {messages.map((m, i) => (
            <div key={i} className="space-y-2">
              <div className={`flex items-start gap-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                {m.role === "assistant" && (
                  <span className="relative mt-0.5 block size-8 shrink-0 overflow-hidden rounded-full ring-1 ring-gold/40">
                    <Image src={AVATAR_SRC} alt={t("avatar_alt")} fill sizes="32px" className="object-cover" />
                  </span>
                )}
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    m.role === "user" ? "bg-ink text-bg" : "whitespace-pre-line border border-line bg-bg-soft text-ink-mid"
                  }`}
                >
                  {m.role === "assistant" ? <TexteGras texte={locale === "fr" ? typographie(m.content) : m.content} /> : m.content}
                </div>
              </div>

              {/* Biens trouves (recherche) : fiches publiees seulement. */}
              {m.role === "assistant" && m.properties && m.properties.length > 0 && (
                <ul className="ml-10 space-y-2" aria-label={t("properties_label")} data-elena-properties>
                  {m.properties.map((p) => (
                    <li key={p.id}>
                      <a href={p.href} className="flex items-center gap-3 rounded-xl border border-line bg-bg p-2 transition-colors hover:border-gold">
                        <span className="relative block size-14 shrink-0 overflow-hidden rounded-lg bg-bg-deep">
                          {p.cover ? <Image src={p.cover} alt="" fill sizes="56px" className="object-cover" /> : null}
                        </span>
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-semibold text-ink"><TexteEntier texte={p.title} /></span>
                          <span className="block break-words text-xs text-ink-mid"><TexteEntier texte={p.place} /></span>
                          <span className="block text-xs font-semibold text-ink">{p.price}</span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}

              {/* Bouton de l'entree validee (chemin interne, langue du visiteur). */}
              {m.role === "assistant" && m.button && (
                <div className="ml-10">
                  <a
                    href={m.button.href}
                    data-elena-button
                    className="inline-flex min-h-9 items-center rounded-full border border-gold/60 px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-gold-text transition-colors hover:border-gold"
                  >
                    {m.button.label}
                  </a>
                </div>
              )}

              {/* Entree par defaut : proposition de prise de contact existante. */}
              {/* Un seul "Nous contacter" : la proposition de contact ne
                  s'ajoute que si la reponse n'a pas deja ce bouton. */}
              {m.role === "assistant" && m.offerContact && !m.button && (
                <div className="ml-10">
                  <ContactReveal variant="compact" theme="light" />
                </div>
              )}

              {/* Point 5 — carte de consentement explicite, affichee sous le
                  tour ou des coordonnees ont ete detectees, tant que non
                  repondu. */}
              {m.contactDetected && pendingContact === m.contactDetected && (
                <div className="ml-10 space-y-3 rounded-xl border border-gold/40 bg-bg-soft p-4">
                  <p className="text-sm leading-relaxed text-ink-mid">{t("consent_prompt")}</p>
                  <Link
                    href="/legal/rgpd"
                    target="_blank"
                    className="inline-block text-xs underline decoration-gold underline-offset-2 hover:text-gold"
                  >
                    {tRgpd("policy_link")}
                  </Link>
                  {needsTurnstile && (
                    <Turnstile
                      ref={turnstileRef}
                      onToken={setTurnstileToken}
                      onUnavailable={() => setTurnstileUnavailable(true)}
                    />
                  )}
                  {consentFeedback && consentFeedback !== "accepted" && consentFeedback !== "declined" && (
                    <p role="alert" className="text-sm font-semibold leading-relaxed text-ink">
                      {consentFeedback === "captcha" ? tContact("error_captcha") : consentFeedback === "limite" ? tContact("error_limit") : t("consent_error")}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={consentBusy ||(needsTurnstile && !turnstileToken)}
                      onClick={() => submitConsent("accept")}
                      className="gold-shine-bg rounded-full px-4 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-bg-contrast transition-transform hover:scale-105 disabled:scale-100 disabled:opacity-80"
                    >
                      {t("consent_accept")}
                    </button>
                    <button
                      type="button"
                      disabled={consentBusy}
                      onClick={() => submitConsent("decline")}
                      className="rounded-full border border-line px-4 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-ink-mid transition-colors hover:border-gold hover:text-gold-text disabled:opacity-50"
                    >
                      {t("consent_decline")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}

          {(consentFeedback === "accepted" || consentFeedback === "declined") && (
            <div role="status" className="flex items-start justify-start gap-2">
              <span className="relative mt-0.5 block size-8 shrink-0 overflow-hidden rounded-full ring-1 ring-gold/40">
                <Image src={AVATAR_SRC} alt={t("avatar_alt")} fill sizes="32px" className="object-cover" />
              </span>
              <div className="max-w-[85%] rounded-2xl border border-line bg-bg-soft px-4 py-2.5 text-sm leading-relaxed text-ink-mid">
                {t(consentFeedback === "accepted" ? "consent_accepted" : "consent_declined")}
              </div>
            </div>
          )}

          {pending && (
            <div className="flex items-start justify-start gap-2">
              <span className="relative mt-0.5 block size-8 shrink-0 overflow-hidden rounded-full ring-1 ring-gold/40">
                <Image src={AVATAR_SRC} alt={t("avatar_alt")} fill sizes="32px" className="object-cover" />
              </span>
              <div className="rounded-2xl border border-line bg-bg-soft px-4 py-2.5 text-sm text-ink-soft">
                <span className="inline-flex gap-1">
                  <span className="size-1.5 animate-bounce rounded-full bg-gold [animation-delay:0ms]" />
                  <span className="size-1.5 animate-bounce rounded-full bg-gold [animation-delay:150ms]" />
                  <span className="size-1.5 animate-bounce rounded-full bg-gold [animation-delay:300ms]" />
                </span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Limite de 500 caracteres (etape 0) : compteur visible a l'approche. */}
        <p id="elena-chars-left" aria-live="polite" className={`border-t border-line bg-bg-soft px-4 pt-2 text-xs font-semibold text-gold-text ${input.length >= ELENA_MAX_MESSAGE_CHARS - 100 ? "" : "sr-only"}`}>
          {t("chars_left", { count: ELENA_MAX_MESSAGE_CHARS - input.length })}
        </p>
        {/* Input — coussin de securite iOS (home indicator) pour ne jamais
            masquer le bouton d'envoi. */}
        <form
          onSubmit={send}
          className="flex items-center gap-2 border-t border-line bg-bg-soft px-3 py-3"
          style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }}
        >
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, ELENA_MAX_MESSAGE_CHARS))}
            maxLength={ELENA_MAX_MESSAGE_CHARS}
            aria-label={t("input_placeholder")}
            aria-describedby="elena-chars-left"
            placeholder={t("input_placeholder")}
            disabled={pending}
            className="flex-1 rounded-full border border-line-strong bg-bg px-4 py-2 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={pending || !input.trim()}
            aria-label={t("send_label")}
            className="gold-shine-bg inline-flex size-9 shrink-0 items-center justify-center rounded-full text-bg-contrast transition-transform hover:scale-105 disabled:scale-100 disabled:opacity-80"
          >
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12l18-9-9 18-2-7-7-2z" />
            </svg>
          </button>
        </form>

        {/* Point 3 — plus d'email/telephone en clair, revelation au clic
            (meme composant et meme protection anti-moissonnage que le
            reste du site). Point 2 : rappel responsabilite conserve. */}
        <div className="space-y-2 border-t border-line bg-bg-soft px-4 py-2">
          <p className="text-[10px] leading-snug text-ink-soft">
            {t("legal_disclaimer")} {t("contact_prefix")}
          </p>
          <ContactReveal variant="compact" theme="light" />
        </div>
      </div>
    </div>
  );
}

export default ChatbotPanel;
