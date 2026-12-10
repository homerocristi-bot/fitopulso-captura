/* Lectura mínima de EXIF de una foto JPEG, solo para conservar lo que el archivo ya trae:
   fecha de toma (DateTimeOriginal, hora local del aparato, sin zona), marca/modelo y GPS si el archivo lo tiene.
   No modifica el archivo ni inventa datos: si algo no está, no se devuelve. */
(function (g) {
  function leerExif(buf) {
    const v = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;          // no es JPEG
    let p = 2;
    while (p + 4 <= v.byteLength) {
      const m = v.getUint16(p); if ((m & 0xff00) !== 0xff00) return null;
      const len = v.getUint16(p + 2);
      if (m === 0xffe1 && v.getUint32(p + 4) === 0x45786966) return tiff(v, p + 10, len - 8);   // "Exif"
      if (m === 0xffda) return null;                                          // empieza la imagen: no hay EXIF
      p += 2 + len;
    }
    return null;
  }
  function tiff(v, t, max) {
    const le = v.getUint16(t) === 0x4949; const u16 = (o) => v.getUint16(t + o, le), u32 = (o) => v.getUint32(t + o, le);
    if (u16(2) !== 42) return null;
    const ifd = (o) => { const n = u16(o), out = {}; for (let i = 0; i < n; i++) { const e = o + 2 + i * 12; if (t + e + 12 > v.byteLength) break; out[u16(e)] = { tipo: u16(e + 2), n: u32(e + 4), off: e + 8 }; } return out; };
    const val = (x) => {
      if (!x) return undefined;
      const tam = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 10: 8 }[x.tipo] || 1, total = tam * x.n, o = total > 4 ? u32(x.off) : x.off;
      if (t + o + total > v.byteLength) return undefined;
      if (x.tipo === 2) { let s = ""; for (let i = 0; i < x.n; i++) { const c = v.getUint8(t + o + i); if (!c) break; s += String.fromCharCode(c); } return s.trim(); }
      if (x.tipo === 3) return u16(o);
      if (x.tipo === 4) return u32(o);
      if (x.tipo === 5) { const r = []; for (let i = 0; i < x.n; i++) { const d = u32(o + i * 8 + 4); r.push(d ? u32(o + i * 8) / d : 0); } return r; }
      return undefined;
    };
    const res = {}; const i0 = ifd(u32(4));
    const marca = val(i0[0x10f]), modelo = val(i0[0x110]);
    if (marca || modelo) res.dispositivo = [marca, modelo].filter(Boolean).join(" ");
    if (i0[0x8769]) { const ex = ifd(val(i0[0x8769])); const f = val(ex[0x9003]) || val(ex[0x9004]);
      const m = f && f.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/); if (m) res.creado_en_archivo = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`; }
    if (i0[0x8825]) { const gp = ifd(val(i0[0x8825])); const la = val(gp[2]), lo = val(gp[4]);
      if (Array.isArray(la) && Array.isArray(lo) && la.length === 3 && lo.length === 3 && (la[0] || lo[0])) {
        const dec = (a) => a[0] + a[1] / 60 + a[2] / 3600;
        res.gps = { lat: +(dec(la) * (val(gp[1]) === "S" ? -1 : 1)).toFixed(6), lon: +(dec(lo) * (val(gp[3]) === "W" ? -1 : 1)).toFixed(6) };
      } }
    return Object.keys(res).length ? res : null;
  }
  g.FPExif = { leerExif };
})(typeof self !== "undefined" ? self : globalThis);
