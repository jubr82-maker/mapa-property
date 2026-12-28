"use client";

// Formulaire des preferences e-mail (etape 0, dec. 2026) : rester inscrit a
// tout, choisir les sujets, ou se desinscrire de tout. Par defaut tout est
// coche. Envoi a /api/email-preferences (par jeton seulement).
import { useState } from "react";
import { useTranslations } from "next-intl";
import { EMAIL_TOPICS, type EmailTopic, type PreferenceView } from "@/lib/email/preference-topics";

export function EmailPreferencesForm({ token, initial }: { token: string; initial: PreferenceView }) {
  const t = useTranslations("email_prefs");
  const [topics, setTopics] = useState<EmailTopic[]>(initial.unsubscribedAll ? [] : initial.topics.length ? initial.topics : [...EMAIL_TOPICS]);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "unsubscribed" | "error">(initial.unsubscribedAll ? "unsubscribed" : "idle");
  const save = async (unsubscribeAll: boolean, chosen: EmailTopic[]) => {
    setState("saving");
    try {
      const res = await fetch("/api/email-preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, topics: chosen, unsubscribeAll }),
      });
      setState(res.ok ? (unsubscribeAll ? "unsubscribed" : "saved") : "error");
    } catch {
      setState("error");
    }
  };
  const toggle = (k: EmailTopic) => setTopics((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  return (
    <div className="mt-8 space-y-6" data-email-prefs>
      <fieldset className="space-y-3 rounded-2xl border border-line bg-bg-soft p-5">
        <legend className="px-1 font-display text-lg font-bold text-ink">{t("topics_title")}</legend>
        {EMAIL_TOPICS.map((k) => (
          <label key={k} className="flex cursor-pointer items-start gap-3 text-base text-ink">
            <input type="checkbox" checked={topics.includes(k)} onChange={() => toggle(k)} className="mt-1 size-5 accent-[var(--copper)]" />
            <span className="break-words">{t(`topic_${k}`)}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => save(false, [...EMAIL_TOPICS])} disabled={state === "saving"} className="rounded-full bg-ink px-5 py-3 text-sm font-semibold text-bg disabled:opacity-60">
          {t("keep_all")}
        </button>
        <button type="button" onClick={() => save(topics.length === 0, topics)} disabled={state === "saving"} className="rounded-full border border-ink px-5 py-3 text-sm font-semibold text-ink disabled:opacity-60">
          {t("save_topics")}
        </button>
        <button type="button" onClick={() => { setTopics([]); save(true, []); }} disabled={state === "saving"} className="rounded-full border-2 border-erreur px-5 py-3 text-sm font-semibold text-erreur disabled:opacity-60">
          {t("unsubscribe_all")}
        </button>
      </div>
      <p role="status" aria-live="polite" className={`break-words text-base font-semibold ${state === "error" ? "text-erreur" : "text-ink"}`}>
        {state === "saved" ? t("saved") : state === "unsubscribed" ? t("unsubscribed") : state === "error" ? t("error") : state === "saving" ? t("saving") : ""}
      </p>
    </div>
  );
}
