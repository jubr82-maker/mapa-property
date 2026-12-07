// Fenetre d'empreinte ou Face ID (WebAuthn), cote navigateur (etape 1, dec.
// 2026). Le navigateur ne fait plus que cela : le defi vient du serveur et la
// reponse signee repart vers le serveur, qui ouvre la session. Aucune cle ni
// session ici. Memes conversions que @supabase/auth-js (lib/webauthn.js) :
// fonctions natives du navigateur, sinon conversion a la main.

type Json = Record<string, unknown>;
type JsonCredential = { id: string; type?: string; transports?: AuthenticatorTransport[] };
type NativeParsers = {
  parseRequestOptionsFromJSON?: (o: unknown) => PublicKeyCredentialRequestOptions;
  parseCreationOptionsFromJSON?: (o: unknown) => PublicKeyCredentialCreationOptions;
};

export function fromBase64Url(v: string): ArrayBuffer {
  const bin = atob(v.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(v.length / 4) * 4, "="));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export function toBase64Url(b: ArrayBuffer): string {
  let bin = "";
  for (const x of new Uint8Array(b)) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const descriptors = (list: unknown): PublicKeyCredentialDescriptor[] | undefined =>
  Array.isArray(list) && list.length > 0
    ? (list as JsonCredential[]).map((c) => ({ id: fromBase64Url(c.id), type: "public-key", transports: c.transports }))
    : undefined;

export function requestOptions(options: Json): PublicKeyCredentialRequestOptions {
  const native = (window.PublicKeyCredential as unknown as NativeParsers).parseRequestOptionsFromJSON;
  if (typeof native === "function") return native.call(window.PublicKeyCredential, options);
  const { challenge, allowCredentials, ...rest } = options;
  return { ...rest, challenge: fromBase64Url(String(challenge)), allowCredentials: descriptors(allowCredentials) };
}

export function creationOptions(options: Json): PublicKeyCredentialCreationOptions {
  const native = (window.PublicKeyCredential as unknown as NativeParsers).parseCreationOptionsFromJSON;
  if (typeof native === "function") return native.call(window.PublicKeyCredential, options);
  const { challenge, user, excludeCredentials, ...rest } = options;
  const u = user as { id: string; name: string; displayName: string };
  return {
    ...(rest as unknown as PublicKeyCredentialCreationOptions),
    challenge: fromBase64Url(String(challenge)),
    user: { ...u, id: fromBase64Url(u.id) },
    excludeCredentials: descriptors(excludeCredentials),
  };
}

function base(c: PublicKeyCredential) {
  return {
    id: c.id,
    rawId: c.id,
    type: "public-key",
    clientExtensionResults: c.getClientExtensionResults(),
    authenticatorAttachment: c.authenticatorAttachment ?? undefined,
  };
}

const native = (c: PublicKeyCredential): string | null => {
  const f = (c as { toJSON?: () => unknown }).toJSON;
  return typeof f === "function" ? JSON.stringify(f.call(c)) : null;
};

/** Connexion : reponse signee, en texte, a envoyer au serveur. */
export async function askPasskey(options: Json, signal: AbortSignal): Promise<string> {
  const c = (await navigator.credentials.get({ publicKey: requestOptions(options), signal })) as PublicKeyCredential | null;
  if (!c) throw new Error("passkey_empty");
  const r = c.response as AuthenticatorAssertionResponse;
  return (
    native(c) ??
    JSON.stringify({
      ...base(c),
      response: {
        authenticatorData: toBase64Url(r.authenticatorData),
        clientDataJSON: toBase64Url(r.clientDataJSON),
        signature: toBase64Url(r.signature),
        userHandle: r.userHandle ? toBase64Url(r.userHandle) : undefined,
      },
    })
  );
}

/** Ajout d'une Passkey : cle publique creee par l'appareil, a envoyer au serveur. */
export async function createPasskey(options: Json, signal: AbortSignal): Promise<string> {
  const c = (await navigator.credentials.create({ publicKey: creationOptions(options), signal })) as PublicKeyCredential | null;
  if (!c) throw new Error("passkey_empty");
  const r = c.response as AuthenticatorAttestationResponse;
  return native(c) ?? JSON.stringify({ ...base(c), response: { attestationObject: toBase64Url(r.attestationObject), clientDataJSON: toBase64Url(r.clientDataJSON) } });
}
