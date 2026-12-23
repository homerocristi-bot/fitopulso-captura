// Núcleo simulado para probar central.js: atiende /rest/v1/rpc/<fn> ejecutando la función REAL en un Postgres local
// (núcleo ng reconstruido + 80 + 85 + datos sintéticos; ver documentación NG-INT-3), con la RLS del usuario.
// Uso: node pruebas/mock-nucleo.mjs <puerto_pg> [puerto_http=8092]
import http from "node:http"; import { execFileSync } from "node:child_process";
const PG = process.argv[2] || "5499", PORT = +(process.argv[3] || 8092);
const USUARIOS = { "u-ana-0001": "u-ase", "u-beto-001": "u-nadie", "u-tito-001": "u-enc" }; // usuarios del servidor simulado → personas del núcleo local
const FN = { app_predios: [], app_inicio: ["p_predio"], app_ficha: ["p_lugar"], app_linea: ["p_lugar", "p_limite"], app_buscar: ["p_q", "p_predio", "p_tipo", "p_desde", "p_hasta", "p_limite"], app_analisis: ["p_predio", "p_clase"], app_consultas: ["p_lugar", "p_todas"], app_aplicaciones: ["p_lugar"], app_fuentes: ["p_lugar", "p_limite"], app_copias_consulta: ["p_lugar"] };
const require_log = (sql, e) => { import("node:fs").then((fs) => fs.appendFileSync("/tmp/mock-nucleo.log", sql + "\n-- " + (e.stack || e) + "\n")); };
const CAMBIADA = new Set(); const RECOVER = [];
const ESCALAR = new Set(["app_inicio", "app_ficha", "app_analisis", "app_consultas", "app_aplicaciones"]);
const lit = (v) => (v === null || v === undefined ? "null" : "'" + String(v).replace(/'/g, "''") + "'");
const send = (res, c, o) => { res.writeHead(c, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }); res.end(JSON.stringify(o)); };
http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.url.startsWith("/auth/v1/recover")) { // enlace de recuperación: registra el pedido (correo y vuelta) y responde como GoTrue
    const b = await new Promise((r) => { const x = []; req.on("data", (c) => x.push(c)); req.on("end", () => r(Buffer.concat(x).toString())); });
    RECOVER.push({ url: req.url, body: b }); return send(res, 200, {});
  }
  if (req.url.startsWith("/storage/v1/object/sign/")) { // copia de consulta (NG-FUE-1): enlace firmado de 5 min, solo con sesión
    const uid = (req.headers.authorization || "").replace(/^Bearer /, ""); if (!USUARIOS[uid]) return send(res, 400, { message: "sin permiso" });
    const ruta = decodeURIComponent(req.url.slice("/storage/v1/object/sign/".length)); if (!/^consulta\/(org-t\/|aaaa)/.test(ruta)) return send(res, 400, { message: "Object not found" });
    return send(res, 200, { signedURL: "/object/sign/" + ruta + "?token=prueba-" + uid });
  }
  if (req.url === "/auth/v1/__recover") return send(res, 200, RECOVER);
  if (req.url === "/auth/v1/user" && (req.headers.authorization || "") === "Bearer tok-recuperacion") { // acceso de un solo uso del enlace
    if (req.method === "PUT") { CAMBIADA.add("recuperacion"); return send(res, 200, { id: "u-recuperacion" }); }
    return send(res, 200, { id: "u-recuperacion" });
  }
  if (req.url === "/auth/v1/user") { // usuario actual; tito simula una cuenta creada con contraseña temporal
    const uid = (req.headers.authorization || "").replace(/^Bearer /, ""); if (!USUARIOS[uid]) return send(res, 401, { msg: "JWT inválido" });
    if (req.method === "PUT") { CAMBIADA.add(uid); return send(res, 200, { id: uid }); }
    return send(res, 200, { id: uid, user_metadata: { cambiar_clave: uid === "u-tito-001" && !CAMBIADA.has(uid) } });
  }
  const m = req.url.match(/^\/rest\/v1\/rpc\/(\w+)$/); if (!m || !FN[m[1]]) return send(res, 404, { message: "no existe" });
  const persona = USUARIOS[(req.headers.authorization || "").replace(/^Bearer /, "")]; if (!persona) return send(res, 401, { message: "JWT inválido" });
  const body = await new Promise((r) => { const b = []; req.on("data", (c) => b.push(c)); req.on("end", () => r(JSON.parse(Buffer.concat(b).toString() || "{}"))); });
  const args = FN[m[1]].filter((k) => k in body).map((k) => `${k} => ${lit(body[k])}`).join(", ");
  const sel = ESCALAR.has(m[1]) ? `select coalesce(public.${m[1]}(${args}), 'null'::jsonb)` : `select coalesce(json_agg(t), '[]') from public.${m[1]}(${args}) t`;
  const sql = `begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${persona}"}', true) \\g /dev/null\n${sel}; commit;`;
  try { const out = execFileSync("psql", ["-h", "/tmp", "-p", PG, "-U", "postgres", "-qAt", process.env.NUCLEO_DB || "ngl", "-v", "ON_ERROR_STOP=1"], { input: sql }).toString().split("\n").filter((l) => l && l !== "BEGIN" && l !== "COMMIT" && l !== "SET").join("\n"); send(res, 200, JSON.parse(out)); }
  catch (e) { if (process.env.MOCK_LOG) require_log(sql, e); send(res, 400, { message: String(e.stderr || e.message).slice(0, 300) }); }
}).listen(PORT, () => console.log("núcleo simulado en :" + PORT));
