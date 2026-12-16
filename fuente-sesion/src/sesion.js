/* FitoPulso NG · acceso único. Reutiliza el cliente de sesión de Supabase del piloto (misma clave de almacenamiento,
   así una sesión ya abierta en este navegador sigue valiendo). Solo sesión: no abre bases locales ni sincroniza.
   La clave es la publicable del proyecto (no secreta): la seguridad la da RLS en la base. */
import { AuthClient } from "@supabase/auth-js";

const API = "https://oswkboslwmbacaolpool.supabase.co";
const CLAVE = "sb_publishable_nekb_G_-x08MnZHnFzXUhA_denThNMD";
const ALMACEN = "fp-piloto-bd2-auth"; // misma clave que la app piloto

const g = typeof self !== "undefined" ? self : globalThis;
const cfg = g.FP_SESION_PRUEBA || {}; // solo las pruebas automáticas lo definen
const url = (cfg.api || API) + "/auth/v1";
const auth = new AuthClient({ url, headers: { apikey: cfg.clave || CLAVE }, storageKey: ALMACEN, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false });

function guardada() { try { return JSON.parse(localStorage.getItem(ALMACEN) || "null"); } catch (e) { return null; } }

export const API_BASE = cfg.api || API;
export const CLAVE_PUBLICA = cfg.clave || CLAVE;
export async function entrar(email, password) { const { data, error } = await auth.signInWithPassword({ email, password }); if (error) throw error; return data.user.id; }
export async function salir() { try { await auth.signOut({ scope: "local" }); } catch (e) {} try { localStorage.removeItem(ALMACEN); } catch (e) {} }
// token vigente; si venció, se renueva solo con señal y sin esperar más de 5 s. null si no hay sesión o no se pudo renovar.
export async function token() {
  const s0 = guardada(); if (!s0 || !s0.access_token) return null;
  if (s0.expires_at && s0.expires_at * 1000 > Date.now() + 30000) return s0.access_token;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null; // sin señal no se intenta renovar
  try {
    const r = await Promise.race([auth.getSession(), new Promise((ok) => setTimeout(() => ok(null), 5000))]);
    const s = r && r.data && r.data.session; return s && (!s.expires_at || s.expires_at * 1000 > Date.now()) ? s.access_token : null;
  } catch (e) { return null; }
}
// quién usó por última vez este navegador, sin red (lee la sesión guardada aunque esté vencida)
export function usuario() { const s = guardada(); return (s && s.user && s.user.id) || null; }
export function correo() { const s = guardada(); return (s && s.user && s.user.email) || ""; }
