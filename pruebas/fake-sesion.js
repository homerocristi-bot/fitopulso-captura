// Sesión falsa con la misma interfaz que sesion.js (FPSesion), contra el núcleo simulado (pruebas/mock-nucleo.mjs, puerto 8092).
// El token es el identificador del usuario simulado; «fp-prueba-vencida» simula una sesión vencida sin poder renovarse.
window.FPSesion = (function () {
  const K = "fp-piloto-bd2-auth", U = { ana: "u-ana-0001", beto: "u-beto-001", tito: "u-tito-001", director: "u-dir-0001" };
  const leer = () => { try { return JSON.parse(localStorage.getItem(K) || "null"); } catch (e) { return null; } };
  return {
    API_BASE: "http://localhost:8092", CLAVE_PUBLICA: "clave-de-prueba",
    async entrar(email) { const id = U[String(email).split(/[.@]/)[0]]; if (!id) throw new Error("Invalid login credentials"); localStorage.setItem(K, JSON.stringify({ access_token: id, user: { id, email } })); return id; },
    async salir() { localStorage.removeItem(K); },
    async token() { const s = leer(); return s && !localStorage.getItem("fp-prueba-vencida") ? s.access_token : null; },
    usuario() { const s = leer(); return (s && s.user && s.user.id) || null; },
    correo() { const s = leer(); return (s && s.user && s.user.email) || ""; },
  };
})();
