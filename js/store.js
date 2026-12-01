// Auth + storage. Supabase when configured, otherwise a local "demo" mode (this browser only).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

export const configured = !!(SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase);
export const sb = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

const LOCAL_KEY = "pb_demo_profile";
const CACHE_KEY = uid => "pb_cache_" + uid;

export async function currentUser() {
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.user || null;
}

// "need" = this account has a verified 2FA factor but the session hasn't passed it yet.
export async function mfaStatus() {
  const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  return { need: data.nextLevel === "aal2" && data.currentLevel !== "aal2", current: data.currentLevel, next: data.nextLevel };
}
export async function totpFactors() {
  const { data, error } = await sb.auth.mfa.listFactors();
  if (error) throw error;
  return (data.totp || []).filter(f => f.status === "verified");
}
export async function verifyTotp(factorId, code) {
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw error;
}
export async function enrollTotp() {
  // remove half-finished enrolments first, otherwise a second enroll fails
  const { data } = await sb.auth.mfa.listFactors();
  for (const f of (data?.all || [])) if (f.factor_type === "totp" && f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
  const res = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator " + new Date().toISOString().slice(0, 10) });
  if (res.error) throw res.error;
  return res.data; // { id, totp: { qr_code, secret, uri } }
}
export async function unenrollTotp(factorId) {
  const { error } = await sb.auth.mfa.unenroll({ factorId });
  if (error) throw error;
}

export async function loadProfile(user) {
  if (!user) {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY)); } catch { return null; }
  }
  try {
    const { data, error } = await sb.from("profiles").select("data, updated_at").eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    if (data?.data) localStorage.setItem(CACHE_KEY(user.id), JSON.stringify(data.data));
    return data?.data || null;
  } catch (e) {
    const c = localStorage.getItem(CACHE_KEY(user.id));
    if (c) { const d = JSON.parse(c); d._offline = true; return d; }
    throw e;
  }
}

export async function saveProfile(user, profile) {
  const clean = JSON.parse(JSON.stringify(profile, (k, v) => k.startsWith("_") ? undefined : v));
  if (!user) { localStorage.setItem(LOCAL_KEY, JSON.stringify(clean)); return; }
  localStorage.setItem(CACHE_KEY(user.id), JSON.stringify(clean));
  const { error } = await sb.from("profiles").upsert({ user_id: user.id, data: clean, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function deleteProfile(user) {
  if (!user) { localStorage.removeItem(LOCAL_KEY); return; }
  const { error } = await sb.from("profiles").delete().eq("user_id", user.id);
  if (error) throw error;
  localStorage.removeItem(CACHE_KEY(user.id));
}
