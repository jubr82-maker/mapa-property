import { attributionColumns } from "@/lib/pilotage/attribution";
import { recordFormEvent } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { supabaseService } from "@/lib/supabase-service";
import { hitLimit, rateLimit } from "@/lib/rate-limit";
import { invalidField, isUuid, readJsonBody, RULES } from "@/lib/validators/input";
import { autreSite, emailSaisi, ligneAccord, lignes, ligneTelephone, lireTelephone, texteVisiteur } from "@/lib/forms/saisie";
import { combinerNumero } from "@/lib/geo/indicatifs";
import { remplacerSixChiffres, trouverTelephones } from "@/lib/ia/telephones";
import { shouldDropTestLead } from "@/lib/test-email";
import { sendLeadEmails } from "@/lib/email/lead-emails";
import { insertLeadWithConsent } from "@/lib/lead-insert";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import { getLockedTopicsReply } from "@/lib/chatbot/locked-topics";
import { fetchAllPropertiesWithCover, type PropertyWithCover } from "@/lib/data";
import { loadElenaEntries } from "@/lib/elena/qa";
import { remplirTarifs } from "@/lib/estimation/tarifs-visite";
import { tarifsPublics } from "@/lib/estimation/tarifs-visite-publics";
import { recognizeEntry } from "@/lib/elena/recognize";
import { elenaRespond, type ElenaReply } from "@/lib/elena/respond";
import { bannerOf } from "@/lib/property-banner";
import { formatPrice } from "@/lib/format/numbers";
import { maskPii } from "@/lib/security/mask-pii";
import { texteSansPersonne } from "@/lib/ia/journal-visiteur";
import { askClaude, type ElenaContextProperty } from "@/lib/elena/claude-answer";
import { recordClaudeUsage, spentTodayUsd } from "@/lib/claude/record";
import { CLAUDE_FAST_MODEL } from "@/lib/claude/pricing";
import { conversationLimit, overDailyBudget, ELENA_DAILY_MESSAGES_PER_VISITOR, USAGES_VISITEURS } from "@/lib/elena/limits";
import { luxembourgInstant, luxembourgIsoDate } from "@/lib/datetime";
import { recordUnanswered } from "@/lib/elena/unanswered";
import { fetchAllFaqItems } from "@/lib/faq/data";
import { visitorKey } from "@/lib/security/fingerprint";
import { INTENT_PAGES } from "@/lib/intent-pages";

const CHATBOT_MAX_MESSAGES = 20;
const CHATBOT_MAX_MESSAGE_CHARS = 2000;
const CHATBOT_MAX_BODY_BYTES = 256 * 1024;

interface Message {
  role: "user" | "assistant" | "system";
  content: string;
}

interface RequestBody {
  action?: "consent";
  messages?: Message[];
  locale?: string;
  pageContext?: string;
  // Sprint ELENA-REFONTE — action de consentement explicite (point 5).
  decision?: "accept" | "decline";
  email?: string;
  phone?: string;
  transcript?: string;
  turnstile_token?: string;
  /** Ancien nom, pour une page deja ouverte. */
  turnstileToken?: string;
  envoi_id?: string;
  attribution?: unknown;
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

// Sprint ELENA-REFONTE point 6 — limite quotidienne par visiteur, en plus
// du limiteur en memoire existant (30 req/min, cf. lib/rate-limit.ts qui
// couvre les rafales mais repart a zero a chaque redemarrage du process).
// 40 messages/jour : une session legitime tourne autour de 5 a 10 echanges
// sur un sujet ; 40 laisse la place a plusieurs sessions dans la journee
// (le visiteur revient apres reflexion) tout en bornant tres largement le
// cout API et le risque d'abus scripte, qui envoie generalement des
// centaines de requetes, pas quelques dizaines.
// Etape 0 (dec. 2026) : meme valeur, lue dans lib/elena/limits.ts.
const CHATBOT_DAILY_LIMIT = ELENA_DAILY_MESSAGES_PER_VISITOR;

function isMissingTable(error: { code?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205";
}

// Verifie la limite quotidienne via chatbot_logs (persistante des que la
// migration supabase/migrations/20260930_chatbot_logs.sql est appliquee).
// Sans empreinte (TRACKING_IP_SALT absente), le compteur commun prend le relais.
// Compteur illisible ou visiteur sans adresse (audit F14) : "inconnue", Elena
// repond avec ses textes, sans appel a l'IA.
async function checkDailyLimit(ip: string | undefined, visitorHash: string | null): Promise<"ok" | "atteinte" | "inconnue"> {
  if (!ip) return "inconnue";
  if (!visitorHash) return (await hitLimit(ip, { windowMs: 86_400_000, max: CHATBOT_DAILY_LIMIT, namespace: "chatbot-day" })).ok ? "ok" : "atteinte";
  try {
    const { count, error } = await supabaseService()
      .from("chatbot_logs")
      .select("id", { count: "exact", head: true })
      .eq("visitor_hash", visitorHash)
      .gte("created_at", luxembourgInstant(luxembourgIsoDate()).toISOString());
    if (!error && count !== null) return count < CHATBOT_DAILY_LIMIT ? "ok" : "atteinte";
    console.error("[api/chatbot] limite du jour illisible, reponse sans IA", { code: error?.code });
  } catch (e) {
    console.error("[api/chatbot] limite du jour illisible, reponse sans IA", {
      code: (e as { code?: string })?.code ?? "unknown_error",
    });
  }
  return "inconnue";
}

// Journalisation best-effort d'un echange (point 8). Ne bloque jamais la
// reponse au visiteur. Question et reponse sont nettoyees avant
// l'enregistrement ; pas d'IP en clair, uniquement son empreinte hachee.
async function logChatbotInteraction(entry: {
  locale: string;
  pageContext: string;
  engine: "qa" | "default" | "search" | "locked" | "claude" | "limit" | "consent_accept" | "consent_decline";
  question: string;
  answer: string;
  leadCreated: boolean;
  visitorHash?: string;
}): Promise<void> {
  try {
    const sb = supabaseService();
    const { error } = await sb.from("chatbot_logs").insert({
      locale: entry.locale,
      page_context: entry.pageContext || "home",
      engine: entry.engine,
      // Audit B12 : question nettoyee comme avant une IA, jamais le texte brut.
      question: (entry.engine.startsWith("consent_") ? entry.question : await texteSansPersonne(entry.question)).slice(0, 2000),
      answer: maskPii(entry.answer).slice(0, 2000),
      lead_created: entry.leadCreated,
      visitor_hash: entry.visitorHash,
    });
    if (error && !isMissingTable(error)) {
      console.error("[api/chatbot] log echoue", { code: error.code });
    }
  } catch (e) {
    console.error("[api/chatbot] log exception", {
      code: (e as { code?: string })?.code ?? "unknown_error",
    });
  }
}

// Sprint ELENA-REFONTE point 5 — detection de coordonnees, SANS creation
// de lead. Retourne les coordonnees detectees pour que le client propose
// explicitement le consentement ; la creation reste conditionnee a un
// accord explicite (cf. action:"consent" ci-dessous). La derniere coordonnee
// ecrite l'emporte ; meme lecture des numeros qu'avant une IA : un prix n'en
// est pas un.
function detectContact(conversation: Message[]): { email?: string; phone?: string } | null {
  const userText = conversation
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .join("\n");
  const email = userText.match(EMAIL_RE)?.at(-1);
  const numero = trouverTelephones(userText).at(-1);
  let phone = numero && userText.slice(numero.debut, numero.fin);
  if (!phone) remplacerSixChiffres(userText, (n) => (phone = n));
  if (!email && !phone) return null;
  return { email, phone };
}

async function handleConsent(req: Request, body: RequestBody): Promise<Response> {
  const locale = typeof body.locale === "string" && ["fr", "en", "de"].includes(body.locale) ? body.locale : "fr";
  const pageContext = typeof body.pageContext === "string" ? body.pageContext.slice(0, 200) : "";
  const transcript = typeof body.transcript === "string" ? body.transcript.slice(0, 2000) : "";

  if (body.decision !== "accept") {
    await logChatbotInteraction({
      locale,
      pageContext,
      engine: "consent_decline",
      question: "[consentement refuse]",
      answer: "[aucun lead cree]",
      leadCreated: false,
    });
    return NextResponse.json({ ok: true });
  }

  if (autreSite(req)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  // Coordonnees controlees cote serveur, AVANT Turnstile (audit F9) : une
  // saisie refusee ne consomme pas le jeton, qui ne sert qu'une fois.
  const contactBad = invalidField(body as Record<string, unknown>, { email: RULES.email, phone: { max: RULES.phone.max, pattern: /^[+\d\s()./-]+$/ }, turnstile_token: RULES.token, turnstileToken: RULES.token });
  const email = emailSaisi(body.email);
  if (contactBad || (body.email && !email)) return NextResponse.json({ ok: false, error: "invalid_contact" }, { status: 400 });
  if (!email && !body.phone?.trim()) {
    return NextResponse.json({ ok: false, error: "missing_contact" }, { status: 400 });
  }
  if (shouldDropTestLead(email)) return NextResponse.json({ ok: true });

  // Turnstile verifie uniquement au moment de la creation effective du
  // lead (point 6) : aucune friction sur les messages ordinaires, un seul
  // controle au moment ou une donnee personnelle quitte reellement le
  // chatbot, comme sur les autres formulaires du site.
  const turnstileOk = await verifyTurnstile(body.turnstile_token ?? body.turnstileToken, clientIp(req));
  if (!turnstileOk) {
    await recordFormEvent("chatbot_consent", "captcha", 403);
    return NextResponse.json({ ok: false, error: "turnstile_failed" }, { status: 403 });
  }

  // Dans une conversation, un numero du Luxembourg s'ecrit sans indicatif. Tout
  // autre numero sans indicatif est garde dans la demande, jamais efface.
  const duPays = /^(?:6[2-9][18]\d{6}|[2-9]\d{5}(?:\d{2})?)$/.test((body.phone ?? "").replace(/[\s()./-]/g, ""));
  const { phone, aVerifier } = lireTelephone(duPays ? combinerNumero("LU", body.phone ?? "") : body.phone);
  const consentAt = new Date().toISOString();
  const texte = lignes(...ligneTelephone(aVerifier), texteVisiteur(transcript));
  const sb = supabaseService();
  const enregistrer = (adresse: string | null) =>
    insertLeadWithConsent(
      sb,
      "leads",
      {
        email: adresse,
        phone,
        message: lignes(texte, ligneAccord(consentAt)),
        type: "chatbot",
        source: `chatbot:${pageContext || "home"}`,
        lang: locale,
        ...attributionColumns(body.attribution),
        ...(isUuid(body.envoi_id) ? { envoi_id: body.envoi_id } : {}),
      },
      consentAt,
    );
  // Audit F27 : telephone seul, aucune adresse inventee (elle recevrait des
  // e-mails et reunirait des inconnus dans une meme fiche). Si la colonne
  // e-mail est obligatoire dans la base (code 23502), elle est laissee vide.
  let res = await enregistrer(email);
  if (!res.ok && !email && res.error?.code === "23502") res = await enregistrer("");

  if (!res.ok) {
    console.error("[api/chatbot] consent lead insert echoue", {
      code: res.error?.code,
    });
    await logChatbotInteraction({
      locale,
      pageContext,
      engine: "consent_accept",
      question: "[consentement accepte]",
      answer: "[echec insertion lead]",
      leadCreated: false,
    });
    await recordFormEvent("chatbot_consent", "db_error", 500);
    return NextResponse.json({ ok: false, error: "db_error" }, { status: 500 });
  }
  // Meme envoi recommence apres une coupure : deja enregistre, rien de plus.
  if (res.dejaRecu) return NextResponse.json({ ok: true });
  await recordFormEvent("chatbot_consent", "ok", 200);

  // Meme chemin que les formulaires : couche d'envoi existante, aucun
  // mecanisme d'envoi parallele.
  await sendLeadEmails({
    contactEmail: email ?? undefined,
    phone: phone ?? aVerifier,
    subject: "Conversation Eléna",
    message: texte,
    type: "chatbot",
    source: `chatbot:${pageContext || "home"}`,
    locale,
  });

  await logChatbotInteraction({
    locale,
    pageContext,
    engine: "consent_accept",
    question: "[consentement accepte]",
    answer: "[lead cree]",
    leadCreated: true,
  });

  return NextResponse.json({ ok: true });
}

export async function POST(req: Request) {
  const limit = await rateLimit(req, {
    windowMs: 60_000,
    max: 30,
    namespace: "chatbot",
  });
  if (!limit.ok) {
    return NextResponse.json(
      { error: "rate_limited", retry_in_ms: limit.resetIn },
      { status: 429 },
    );
  }

  const body = await readJsonBody<RequestBody>(req, CHATBOT_MAX_BODY_BYTES);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });

  if (body.action === "consent") {
    return handleConsent(req, body);
  }

  // Audit oct. 2026 (OWASP ASVS 5.1.3, 11.1.4) : seuls les roles user et
  // assistant (jamais system, reserve au serveur), les 20 derniers
  // messages, 2000 caracteres chacun : cout par appel borne.
  // Nombre de messages du visiteur dans toute la conversation (avant la
  // coupe aux 20 derniers), pour la limite de 20 messages (etape 0).
  const userMessageCount = (Array.isArray(body.messages) ? body.messages : []).filter((m) => m && m.role === "user").length;
  const messages: Message[] = (Array.isArray(body.messages) ? body.messages : [])
    .filter(
      (m): m is Message =>
        Boolean(m) && (m.role === "user" || m.role === "assistant") && typeof m.content === "string",
    )
    .slice(-CHATBOT_MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, CHATBOT_MAX_MESSAGE_CHARS) }));
  const locale = typeof body.locale === "string" && ["fr", "en", "de"].includes(body.locale) ? body.locale : "fr";
  const pageContext = typeof body.pageContext === "string" ? body.pageContext.slice(0, 200) : "";

  if (messages.length === 0) {
    return NextResponse.json({ error: "missing_messages" }, { status: 400 });
  }

  const ip = clientIp(req);
  const visitorHash = (ip && visitorKey(ip)) || undefined;
  const limiteDuJour = await checkDailyLimit(ip, visitorHash ?? null);
  if (limiteDuJour === "atteinte") {
    const t = await getTranslations({ locale, namespace: "chatbot" });
    // Etape 0 : message poli ET bouton vers le formulaire de contact.
    return NextResponse.json({
      reply: t("rate_limit_reached"),
      intent: null,
      button: { href: `/${locale}/contact`, label: t("limit_contact_button") },
      properties: null,
      offerContact: false,
      contactDetected: null,
    });
  }

  const lastUser = messages.filter((m) => m.role === "user").pop()?.content ?? "";

  // Etape 0 (dec. 2026) : 500 caracteres par message, 20 messages par
  // conversation. Message poli vers le formulaire de contact, sans appel.
  const limitHit = conversationLimit(lastUser, userMessageCount);
  if (limitHit) {
    const tl = await getTranslations({ locale, namespace: "chatbot" });
    const reply = tl(limitHit === "message_too_long" ? "limit_message_too_long" : "limit_conversation_full");
    await logChatbotInteraction({ locale, pageContext, engine: "limit", question: lastUser.slice(0, 500), answer: reply, leadCreated: false, visitorHash });
    return NextResponse.json({ reply, intent: null, button: { href: `/${locale}/contact`, label: tl("limit_contact_button") }, properties: null, offerContact: false, contactDetected: null });
  }

  // Elena (lib/elena/respond.ts) : sujets verrouilles, recherche de biens
  // (analyseur et regles du site), hors sujet, question reconnue par regles
  // simples (texte exact d'une entree validee), puis Claude sur le seul
  // contenu valide, controle par le code (etape 0, dec. 2026), sinon
  // l'entree par defaut et la prise de contact.
  const tBanner = await getTranslations({ locale, namespace: "status_banner" });
  const tChat = await getTranslations({ locale, namespace: "chatbot" });
  const [{ entries }, properties] = await Promise.all([loadElenaEntries(), fetchAllPropertiesWithCover()]);
  const priceLabel = (p: PropertyWithCover) => {
    const b = bannerOf(p);
    if (b?.kind === "sold") return tBanner("sold_price");
    if (b?.kind === "rented") return tBanner("rented_price");
    if (!p.price) return tChat("price_on_request");
    const v = formatPrice(p.price, locale);
    return p.transaction === "rent" ? tChat("price_per_month", { price: v }) : v;
  };
  // Etape 0 (dec. 2026) : Claude (claude-haiku-5-5) pour les questions que
  // les regles ne reconnaissent pas, a partir du seul contenu valide.
  // Plafond de 3 dollars par jour, commun avec la recherche : au-dela, plus d'appel.
  let budgetReached = false;
  // Message que le nettoyage ne sait pas rendre anonyme : rien n'est parti.
  let doute = false;
  const generate = async (text: string, l: "fr" | "en" | "de") => {
    const apiKey = process.env.ANTHROPIC_API_KEY ?? "";
    if (!apiKey || limiteDuJour === "inconnue") return null;
    const depense = await spentTodayUsd(USAGES_VISITEURS);
    if (overDailyBudget(depense)) {
      // Depense illisible : aucun appel non plus, mais le visiteur ne lit pas
      // que la limite est atteinte.
      budgetReached = depense !== null;
      return null;
    }
    const faqs = await fetchAllFaqItems(l);
    const ctxProps: ElenaContextProperty[] = properties.map((p) => ({
      id: String(p.id),
      title: (l === "en" ? p.title_en : l === "de" ? p.title_de : p.title_fr) || p.title_fr || "",
      type: p.property_type ?? "",
      transaction: p.transaction ?? "",
      place: [p.city, p.country].filter(Boolean).join(", "),
      price: priceLabel(p),
      surface: p.living_surface ?? p.surface ?? null,
      bedrooms: p.bedrooms ?? null,
      href: `/${l}${p.paths?.[l] ?? `/biens/${p.slug ?? p.id}`}`,
    }));
    const history = messages.slice(0, -1).filter((m): m is { role: "user" | "assistant"; content: string } => m.role === "user" || m.role === "assistant");
    // Pages publiques : resume et questions des pages de service, textes
    // deja publies (namespace intent_pages, lib/intent-pages.ts).
    const ti = await getTranslations({ locale: l, namespace: "intent_pages" });
    const tarifs = await tarifsPublics();
    const pages = (Object.keys(INTENT_PAGES) as (keyof typeof INTENT_PAGES)[]).map((k) => ({
      path: INTENT_PAGES[k].path,
      text: [ti(`${k}.answer`), ...Array.from({ length: INTENT_PAGES[k].faqCount }, (_, i) => `${ti(`${k}.faq_q${i + 1}`)} ${remplirTarifs(ti(`${k}.faq_a${i + 1}`, { tarif: "{tarif}" }), tarifs, l)}`)].join(" "),
    }));
    const r = await askClaude(text, history, l, { entries, faqs, properties: ctxProps, pages }, { apiKey });
    await recordClaudeUsage("elena", CLAUDE_FAST_MODEL, r.usage, { champs: r.champs });
    if (r.kind !== "answer") {
      // Refus technique (base illisible, texte publie en cause) : le visiteur
      // n'a rien ecrit de personnel, il recoit la reponse par defaut.
      if (r.kind === "unavailable" && r.code === "doubt" && !r.technique) doute = true;
      if (r.kind === "unavailable") console.warn("[api/chatbot] Claude indisponible", { code: r.code });
      return null;
    }
    return { text: r.text, entryIds: r.entryIds, propertyIds: r.propertyIds, pagePaths: r.pagePaths };
  };
  const answer: ElenaReply = await elenaRespond<PropertyWithCover>(lastUser, locale, {
    entries,
    properties,
    recognize: recognizeEntry,
    locked: getLockedTopicsReply,
    priceLabel,
    generate,
  });
  let reply = answer.reply;
  const engine = answer.engine;
  if (answer.answered === false) {
    if (budgetReached) reply = tChat("limit_budget");
    else if (doute) reply = tChat("message_non_transmis");
    else await recordUnanswered(lastUser, locale);
  }

  // Point 5 — detection sans creation silencieuse. Le client affiche la
  // demande de consentement explicite ; rien n'est ecrit en base ici.
  const contactDetected = detectContact(messages);
  const message = reply;

  await logChatbotInteraction({
    locale,
    pageContext,
    engine,
    question: lastUser,
    answer: message,
    leadCreated: false,
    visitorHash,
  });

  return NextResponse.json({
    reply: message,
    intent: null,
    button: answer.button,
    properties: answer.properties,
    offerContact: answer.offerContact,
    contactDetected,
  });
}

export const dynamic = "force-dynamic";
