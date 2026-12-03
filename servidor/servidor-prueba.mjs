// Servidor de sincronización de referencia (prueba, sin dependencias). Cumple el contrato de sync.js.
// Uso: node servidor/servidor-prueba.mjs [puerto] [carpeta]
// Guarda cada original como <carpeta>/originales/<sha256> tras recalcular su huella,
// y cada versión de registro como <carpeta>/registros/<id>/<rev>.json (nunca sobrescribe).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const PORT = +(process.argv[2] || 8787);
const DIR = path.resolve(process.argv[3] || "./datos-servidor");
fs.mkdirSync(path.join(DIR, "originales"), { recursive: true });
fs.mkdirSync(path.join(DIR, "registros"), { recursive: true });
const HEX = /^[0-9a-f]{64}$/;

const body = (req) => new Promise((res, rej) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => res(Buffer.concat(c))); req.on("error", rej); });
const send = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };

function ultimo(id) {
  const d = path.join(DIR, "registros", id); if (!fs.existsSync(d)) return null;
  const revs = fs.readdirSync(d).map((f) => +f.replace(".json", "")).sort((a, b) => b - a);
  return revs.length ? JSON.parse(fs.readFileSync(path.join(d, revs[0] + ".json"))) : null;
}

http.createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-methods", "GET,HEAD,PUT,OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const u = new URL(req.url, "http://x"); const p = u.pathname.split("/").filter(Boolean);
  try {
    if (p[0] === "salud") return send(res, 200, { ok: true, nombre: "servidor-prueba", version: 1 });
    if (p[0] === "originales" && HEX.test(p[1] || "")) {
      const f = path.join(DIR, "originales", p[1]);
      if (req.method === "HEAD" || req.method === "GET") {
        if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { "content-type": "application/octet-stream" }); return req.method === "HEAD" ? res.end() : fs.createReadStream(f).pipe(res);
      }
      if (req.method === "PUT") {
        const b = await body(req); const h = crypto.createHash("sha256").update(b).digest("hex");
        if (h !== p[1]) return send(res, 422, { error: "huella distinta", esperada: p[1], recibida: h });
        if (!fs.existsSync(f)) fs.writeFileSync(f, b);
        return send(res, 201, { sha256: h, bytes: b.length });
      }
    }
    if (p[0] === "registros" && !p[1] && req.method === "GET") {
      const ids = fs.readdirSync(path.join(DIR, "registros"));
      return send(res, 200, ids.map(ultimo).filter(Boolean));
    }
    if (p[0] === "registros" && p[1] && req.method === "PUT") {
      const id = decodeURIComponent(p[1]); if (!/^[\w-]{4,80}$/.test(id)) return send(res, 400, { error: "id inválido" });
      const r = JSON.parse((await body(req)).toString("utf8"));
      if (r.id !== id || !Number.isInteger(r.rev)) return send(res, 400, { error: "registro inválido" });
      for (const a of r.original?.archivos || []) if (!fs.existsSync(path.join(DIR, "originales", a.sha256))) return send(res, 409, { error: "falta original " + a.sha256 });
      const prev = ultimo(id);
      if (prev && JSON.stringify(prev.original) !== JSON.stringify(r.original)) return send(res, 409, { error: "el original no puede cambiar" });
      const d = path.join(DIR, "registros", id); fs.mkdirSync(d, { recursive: true });
      const f = path.join(d, r.rev + ".json"); if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify(r));
      return send(res, 200, { id, rev: r.rev });
    }
    send(res, 404, { error: "no encontrado" });
  } catch (e) { send(res, 500, { error: String(e.message || e) }); }
}).listen(PORT, () => console.log("servidor de prueba en http://localhost:" + PORT + " → " + DIR));
