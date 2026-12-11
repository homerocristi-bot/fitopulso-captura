/* Respaldo automático CIFRADO (NG-RES-2, autorizado por el Director el 2026-12-11).
   El paquete se cifra EN EL TELÉFONO con el certificado público de respaldos de FitoPulso (RSA-4096): solo la clave privada
   del Director (en su PC y sus pendrives) puede abrirlo. Supabase recibe texto ilegible y lo guarda de paso hasta que el PC
   lo baja, lo verifica y lo descifra; recién entonces se borra del tránsito.
   Formato FPC2: "FPC2" | RSA-OAEP-SHA256(kenc‖kmac) 512 B | iv 16 B | AES-256-CBC | HMAC-SHA256(kmac, "FPC2"‖iv‖cifrado) 32 B
   (se descifra con openssl, que trae Git para Windows). Este archivo no contiene secretos: la clave pública es pública
   y la llave del teléfono llega una sola vez por un enlace (#vincular=…) y queda solo en este teléfono. */
(function (g) {
  const PRUEBA = g.FP_TRANSITO_PRUEBA || null; // solo las pruebas automáticas lo definen (clave y destino de prueba)
  const SPKI = PRUEBA?.spki || "MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAmdmRRBacWrKHrkw6XNkbRYS1g8lZDaYFNnhA/JDBVSxcIceGertsAxWaajgssPnEOCtaS/DTVHpjTWDT1CdWJ1dBmGEKuI4TtjGFmwaT3EqyicmT2oxwd30C+PT6CG5tKe+XU8JWZMN8PWd8hUC3qtHmMVfyuoQHVngPMHG7jwfjegbQMkiYZMV9i+2RNPZL1OQlg+u8jgME7zbVFOU7mV8+IRcaYfAy2aAvgZPiXADvWkdGlf4kuShlsH8dOkgCL1Ow/2xh50H3sRsJNhSB58T0pDNuSuuxsTLrGc2F2RKH+49njUIYaxNWsxxC/ZU1zY5DtmEGunEQNLrSP70d/HNwXduaAcd+taP2bDRyks15XUPg93OQgQwNfhrcRHKSs0/EZGC+R8pU+dtNeQT+FQiNHIFDOCY4Nr8/2LAI7OhrO41Naf7S6rtO4PtBP5tti8MohGdum7L62NuubGMvowbmpSmpjA0lyX+G0BjID7xlZr5XQhvugSEV+DNzuuFN2VEht6sTS4/Rugi4VUiGw8gdSElD8oRpLl7IWINtcjA3aTef6B5dh1g11vHP8UCURsxEu1qGHxT4gpqQgKTDHMRVeXlxmhejha4JKz80bwEGv97A6DNys4X/zo67C/kw7aoanYKDp/vVOt/7+mgk39IehbZWuIfmbAi8MWsVSesCAwEAAQ=="; // huella del certificado: 37c61ad20df16191…
  const FUNCION = PRUEBA?.funcion || "https://oswkboslwmbacaolpool.supabase.co/functions/v1/transito";
  const PARTE = 40 * 1024 * 1024;
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const sha = async (u8) => hex(await crypto.subtle.digest("SHA-256", u8));
  const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  async function cifrar(datos) {
    const pub = await crypto.subtle.importKey("spki", b64d(SPKI), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
    const k = crypto.getRandomValues(new Uint8Array(64)), iv = crypto.getRandomValues(new Uint8Array(16));
    const kenc = await crypto.subtle.importKey("raw", k.slice(0, 32), "AES-CBC", false, ["encrypt"]);
    const kmac = await crypto.subtle.importKey("raw", k.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv }, kenc, datos));
    const wk = new Uint8Array(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, pub, k));
    const mag = new TextEncoder().encode("FPC2");
    const macIn = new Uint8Array(4 + 16 + ct.length); macIn.set(mag); macIn.set(iv, 4); macIn.set(ct, 20);
    const tag = new Uint8Array(await crypto.subtle.sign("HMAC", kmac, macIn));
    const out = new Uint8Array(4 + wk.length + 16 + ct.length + 32);
    out.set(mag); out.set(wk, 4); out.set(iv, 4 + wk.length); out.set(ct, 20 + wk.length); out.set(tag, 20 + wk.length + ct.length);
    k.fill(0);
    return out;
  }
  /* Deja listo un envío: cifra y parte (≤40 MB por parte). Devuelve {grupo, sha256_original, nombre, partes:[{sha256, blob}]} */
  async function preparar(zipU8, nombre) {
    const sha256_original = await sha(zipU8), c = await cifrar(zipU8), grupo = await sha(c), partes = [];
    for (let i = 0; i < c.length; i += PARTE) { const p = c.slice(i, i + PARTE); partes.push({ sha256: await sha(p), blob: new Blob([p]) }); }
    return { grupo, sha256_original, nombre, bytes_original: zipU8.length, partes, creado: new Date().toISOString() };
  }
  async function llamar(llave, cuerpo) {
    const r = await fetch(FUNCION, { method: "POST", headers: { "content-type": "application/json", "x-fp-llave": llave }, body: JSON.stringify(cuerpo) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "tránsito respondió " + r.status); return j;
  }
  /* Sube todas las partes de un envío; repetir es seguro (si una parte ya estaba, se salta). */
  async function subir(llave, env) {
    for (let i = 0; i < env.partes.length; i++) {
      const p = env.partes[i];
      const j = await llamar(llave, { accion: "subir", grupo: env.grupo, parte: i + 1, partes: env.partes.length, sha256: p.sha256, bytes: p.blob.size, sha256_original: env.sha256_original, nombre: env.nombre, bytes_original: env.bytes_original });
      if (j.ya_estaba) continue;
      const r = await fetch(j.url, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: p.blob });
      if (!r.ok && r.status !== 409) throw new Error("la subida de la parte " + (i + 1) + " falló (" + r.status + ")");
    }
  }
  const estado = (llave, grupo) => llamar(llave, { accion: "estado", grupo });
  g.FPTransito = { cifrar, preparar, subir, estado, FUNCION };
})(typeof self !== "undefined" ? self : globalThis);
