/* gate.js — peserta reguler yang sudah login CAT baru bisa lanjut setelah pembelajaran di LMS selesai (admin bebas).
   Halaman login dan link publik (Nasional, Gratis, Uji Coba, livescore, jadwal) terbuka untuk umum. */
(() => {
"use strict";
const AWAL = { tanggal: "2026-12-31", part: 40 };
const dayNumber = (s) => Date.parse(s + "T00:00:00Z") / 86400000;
const sundays = (n) => Math.floor((n + 4) / 7);
const studyDays = (a, b) => dayNumber(b) - dayNumber(a) - (sundays(dayNumber(b)) - sundays(dayNumber(a)));
const box = document.createElement("div");
box.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#0f2a4a;display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto;font-family:system-ui,sans-serif";
box.innerHTML = `<div style="background:#fff;color:#111;border-radius:14px;padding:24px;width:100%;max-width:380px;text-align:center">
<h2 style="margin:0 0 8px">🔒 Selesaikan pembelajaran di LMS dulu!</h2>
<p id="gMsg">Masuk dengan akun LMS Anda untuk membuka CAT.</p>
<form id="gForm"><input id="gEmail" type="email" required placeholder="Email LMS" style="width:100%;box-sizing:border-box;padding:12px;margin:5px 0;font-size:16px">
<input id="gPass" type="password" required placeholder="Kata sandi" style="width:100%;box-sizing:border-box;padding:12px;margin:5px 0;font-size:16px">
<button style="width:100%;padding:12px;margin-top:8px;font-size:16px;background:#0f2a4a;color:#fff;border:0;border-radius:8px">Masuk</button></form>
<p><a id="gLms" target="_blank" rel="noopener">Buka LMS</a> · <a href="#" id="gOut">Ganti akun</a> · <a href="#" id="gBack">Kembali ke halaman awal</a></p></div>`;
const params = new URLSearchParams(location.search);
const publik = ["nasional", "gratis", "uji", "glive", "live", "nlive", "jadwal"].some((k) => params.has(k));
let bebas = false, masukCat = false, izin = false; // izin: dibebaskan admin dari syarat LMS
let hariIni = null; // { uid, part, dijawab } peserta LMS yang sudah lolos gembok hari ini
// layar kunci hanya muncul kalau ada akun CAT yang login di halaman non-publik
const pasang = () => { if (masukCat && !bebas && !izin && !publik) document.body.append(box); else box.remove(); };
const buka = () => { bebas = true; pasang(); };
sb.auth.onAuthStateChange((_, session) => {
  masukCat = !!session; if (!session) izin = false; pasang();
  // ditunda: memanggil database langsung di dalam callback auth bisa macet
  if (session) setTimeout(async () => { const { data } = await sb.rpc("saya_bebas"); izin = data === true; pasang(); }, 0);
});
const q = (s) => box.querySelector(s), say = (t) => { q("#gMsg").textContent = t; };
q("#gLms").href = "https://lms.sahwahita.com";

// Perangkat admin: buka sekali lewat tautan rahasia, seterusnya langsung masuk.
const HASH = "e4d80d6e5f2f58b45c92217fd8c71e1dcd3541053786cb28920b27de06cdff0e";
(async () => {
  try {
    const m = location.hash.match(/^#admin=(.+)$/);
    if (m) {
      const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(m[1]));
      if ([...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("") === HASH) {
        localStorage.setItem("gate-admin", HASH);
        history.replaceState(null, "", location.pathname + location.search);
      }
    }
    if (localStorage.getItem("gate-admin") === HASH) buka();
  } catch (e) {}
})();

const load = () => window.supabase ? Promise.resolve() : new Promise((ok, no) => {
  const s = document.createElement("script");
  s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js";
  s.onload = ok; s.onerror = no; document.head.append(s);
});

load().then(() => {
  const db = window.supabase.createClient("https://rzbmamwvuaykyqbcpzzz.supabase.co",
    "sb_publishable_7-RiK5cReKhgFJvkOkAlvw_75XC-Ood", { auth: { storageKey: "lms-gate" } });
  const run = async (x) => { const { data, error } = await x; if (error) throw error; return data; };

  async function cek() {
    const { data } = await db.auth.getSession();
    if (!data.session) return;
    say("Memeriksa status belajar…");
    try {
      const me = await run(db.from("profiles").select("role").eq("id", data.session.user.id).single());
      if (me.role === "admin") return buka();
      let now = Date.now();
      try { const r = await fetch(location.pathname, { method: "HEAD", cache: "no-store" }); now = Date.parse(r.headers.get("date")) || now; } catch (e) {}
      const w = new Date(now + 8 * 3600000); // WITA, baca dengan getUTC*
      const tutup = "CAT sedang tutup. Akses peserta: Senin–Sabtu, pukul 08.00–23.59 WITA.";
      if (w.getUTCDay() === 0 || w.getUTCHours() < 8) return say(tutup);
      const date = w.toISOString().slice(0, 10);
      const parts = await run(db.from("part_harian").select("*").order("tanggal"));
      const base = parts.find((p) => p.tanggal === date) || parts.filter((p) => p.tanggal < date).pop() || AWAL;
      const part = Math.min(100, Math.max(1, base.part + studyDays(base.tanggal, date)));
      const s = await run(db.rpc("belajar_status", { p_part: part }));
      if (s.post !== null) {
        // tutup lagi tepat tengah malam WITA, sama seperti LMS
        setTimeout(() => { bebas = false; hariIni = null; pasang(); say(tutup); }, 86400000 - (w.getTime() % 86400000));
        const jadwal = parts.filter((p) => p.part === part).pop();
        hariIni = { uid: data.session.user.id, part, dijawab: (jadwal && jadwal.jumlah_soal) || 110 };
        return buka();
      }
      say("Anda belum menyelesaikan SKD PART " + part + ". Selesaikan pretest, modul, video, dan posttest di LMS, lalu muat ulang halaman ini.");
    } catch (e) { say("Gagal memeriksa status: " + e.message); }
  }

  /* Centang try out di LMS: hanya setelah CAT menerima jawaban dan mengeluarkan nilai.
     Yang gagal terkirim disimpan di perangkat dan dicoba lagi. */
  const ANTRE = "lapor-lms";
  const antre = () => { try { return JSON.parse(localStorage.getItem(ANTRE)) || []; } catch (e) { return []; } };
  const simpan = (a) => { try { localStorage.setItem(ANTRE, JSON.stringify(a)); } catch (e) {} };
  const sama = (a, b) => a.uid === b.uid && a.part === b.part;
  async function kirim(item) {
    const { data } = await db.auth.getSession();
    if (!data.session || data.session.user.id !== item.uid) return false;
    const { error } = await db.from("jawaban_tryout").upsert({ user_id: item.uid, part: item.part, dijawab: item.dijawab });
    if (error) { console.warn("lapor LMS", error.message); return false; }
    simpan(antre().filter((x) => !sama(x, item)));
    return true;
  }
  const kirimTertunda = async () => { for (const item of antre()) await kirim(item).catch(() => {}); };
  window.infoLms = () => hariIni && { ...hariIni };
  window.laporLms = async (item) => {
    simpan(antre().filter((x) => !sama(x, item)).concat(item));
    try { return await kirim(item); } catch (e) { return false; }
  };
  addEventListener("online", kirimTertunda);
  kirimTertunda();

  // dipanggil CAT sebelum ujian dimulai; server CAT yang memutuskan
  window.verifikasiLms = async () => {
    if (izin) return null;
    const { data } = await db.auth.getSession();
    if (!data.session) return "Masuk dulu dengan akun LMS (muat ulang halaman).";
    const { error } = await sb.rpc("verifikasi_lms", { p_jwt: data.session.access_token });
    return error ? error.message : null;
  };

  q("#gForm").onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await db.auth.signInWithPassword({ email: q("#gEmail").value.trim(), password: q("#gPass").value });
    if (error) return say("Email atau kata sandi salah.");
    cek();
  };
  q("#gOut").onclick = async (e) => { e.preventDefault(); await db.auth.signOut({ scope: "local" }); location.reload(); };
  q("#gBack").onclick = async (e) => { e.preventDefault(); await sb.auth.signOut({ scope: "local" }); location.reload(); };
  cek();
}).catch(() => say("Gagal memuat. Periksa internet lalu muat ulang."));
})();
