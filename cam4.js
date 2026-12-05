const express = require("express");
const COUNTRIES = require("./cam4-countries");
const COUNTRY_BY_NAME = new Map(COUNTRIES.map(c => [c.name.toLowerCase(), c.code]));
const COUNTRY_BY_CODE = new Map(COUNTRIES.map(c => [c.code, c.name]));
const GENRE_OPTIONS = COUNTRIES.map(c => c.name);
module.exports = function createCam4(PUBLIC_URL) {
  const router = express.Router();
  const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36";
  const PREFIX = "cam4:";
  const MAX_PAGES = 15;
  let cache = { t: 0, data: [] };
  const thumb = user => PUBLIC_URL + "/cam4/imagem/" + encodeURIComponent(user) + ".jpg";
  // Nomes de idiomas em pt-BR a partir dos códigos (ex.: "en" -> "Inglês").
  const langNames = new Intl.DisplayNames(["pt-BR"], { type: "language" });
  function nomeIdioma(code) {
    if (typeof code !== "string" || !code.trim()) return null;
    const c = code.trim().toLowerCase();
    let nome = null;
    if (c.length === 2) {
      try { nome = langNames.of(c); } catch { nome = c.toUpperCase(); }
    } else {
      nome = c;
    }
    return nome ? nome.charAt(0).toUpperCase() + nome.slice(1) : null;
  }
  function idiomasTexto(list) {
    if (!Array.isArray(list) || !list.length) return null;
    const nomes = list.map(nomeIdioma).filter(Boolean);
    return nomes.length ? nomes.join(", ") : null;
  }
  // "solo" / "male_group" / "couple" -> rótulo em pt-BR.
  function tipoTransmissao(t) {
    const mapa = { solo: "Solo", couple: "Casal", male_couple: "Casal", male_group: "Grupo", group: "Grupo" };
    if (typeof t !== "string" || !t) return null;
    return mapa[t.toLowerCase()] || t.replace(/_/g, " ");
  }
  // "straight" / "gay" / "bisexual" -> por quem ele se interessa.
  function atracao(p) {
    const mapa = { straight: "Mulheres", gay: "Homens", bisexual: "Homens e mulheres", trans: "Trans" };
    if (typeof p !== "string" || !p) return null;
    return mapa[p.toLowerCase()] || p;
  }
  // "67" min -> "1h07"; "45" -> "45 min".
  function tempoOnline(min) {
    const m = Number(min);
    if (!Number.isFinite(m) || m <= 0) return null;
    if (m < 60) return m + " min";
    return Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0");
  }
  // O Stremio manda o valor do extra "genre" como o nome do país escolhido
  // no dropdown Gênero. Aceita também o código ISO (ex.: "br") por robustez.
  function countryCodeFromGenre(genre) {
    if (typeof genre !== "string") return null;
    const value = genre.trim().toLowerCase();
    if (!value) return null;
    if (COUNTRY_BY_NAME.has(value)) return COUNTRY_BY_NAME.get(value);
    if (/^[a-z]{2}$/.test(value) && COUNTRY_BY_CODE.has(value)) return value;
    return null;
  }
  async function getJson(url) {
    const r = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(30000)
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }
  async function listarOnline() {
    if (Date.now() - cache.t < 60000 && cache.data.length) return cache.data;
    // Todo o site, só homens (https://cam4.com/male/): sem filtro de país aqui.
    // O país é filtrado depois, pelo extra "genre" do catálogo.
    const base = "https://pt.cam4.com/directoryCams?directoryJson=true&online=true&url=true&gender=male";
    const vistos = new Map();
    for (let inicio = 1; inicio <= MAX_PAGES; inicio += 5) {
      const lote = [];
      for (let pagina = inicio; pagina < inicio + 5 && pagina <= MAX_PAGES; pagina++) {
        lote.push(getJson(base + "&page=" + pagina).catch(e => {
          console.error("[CAM4 catálogo]", e.message);
          return null;
        }));
      }
      const respostas = await Promise.all(lote);
      let vazias = 0;
      for (const resposta of respostas) {
        const users = Array.isArray(resposta?.users) ? resposta.users : [];
        if (!users.length) { vazias++; continue; }
        for (const user of users) {
          const nome = String(user.username || "").trim();
          const countryCode = String(user.countryCode || "").toLowerCase();
          if (!nome || vistos.has(nome)) continue;
          vistos.set(nome, { username: nome, countryCode, country: COUNTRY_BY_CODE.get(countryCode) || countryCode.toUpperCase(), viewers: Number(user.viewers) || 0, title: user.statusMessage || "",
            // Bio (vem na própria listagem, sem chamada extra).
            age: Number(user.age) || null, languages: Array.isArray(user.languages) ? user.languages : [],
            sexPreference: user.sexPreference || "", broadcastType: user.broadcastType || "",
            showTags: Array.isArray(user.showTags) ? user.showTags.map(t => String(t).split("|").pop().trim()).filter(Boolean) : [],
            goal: Number(user.goal) || 0, goalBalance: Number(user.goalBalance) || 0,
            broadcastTime: Number(user.broadcastTime) || 0 });
        }
      }
      if (vazias === respostas.length) break;
    }
    cache = { t: Date.now(), data: [...vistos.values()] };
    return cache.data;
  }
  async function catalog({ extra = {} }) {
    try {
      let users = await listarOnline();
      // Gênero = país, no Stremio. Sem seleção, mostra todos os países.
      if (extra.genre) {
        const code = countryCodeFromGenre(extra.genre);
        if (!code) return { metas: [] };
        users = users.filter(u => u.countryCode === code);
      }
      if (extra.search) {
        const search = String(extra.search).toLowerCase();
        users = users.filter(u => u.username.toLowerCase().includes(search));
      }
      const skip = Math.max(0, parseInt(extra.skip, 10) || 0);
      return { metas: users.slice(skip, skip + 100).map(u => ({
        id: PREFIX + u.username, type: "tv", name: u.username,
        poster: thumb(u.username), background: thumb(u.username), posterShape: "landscape",
        description: (u.country ? u.country + " · " : "") + u.viewers + " espectadores." + (u.title ? " " + u.title : "")
      })) };
    } catch (e) { console.error("[CAM4 catálogo]", e.message); return { metas: [] }; }
  }
  // Descrição da tela de detalhes: país, espectadores e a bio do
  // modelo (idade, idiomas, atração, tags, meta, tempo online).
  function descricaoBio(u) {
    if (!u) return null;
    const linhas = [];
    const linha1 = [];
    if (u.country) linha1.push(u.country);
    if (u.viewers > 0) linha1.push(u.viewers.toLocaleString("pt-BR") + " espectadores");
    const tipo = tipoTransmissao(u.broadcastType);
    if (tipo) linha1.push(tipo);
    if (linha1.length) linhas.push(linha1.join(" · "));
    const linha2 = [];
    if (u.age) linha2.push("Idade: " + u.age);
    const idiomas = idiomasTexto(u.languages);
    if (idiomas) linha2.push("Idiomas: " + idiomas);
    const atrai = atracao(u.sexPreference);
    if (atrai) linha2.push("Atração: " + atrai);
    if (linha2.length) linhas.push(linha2.join(" · "));
    if (u.showTags?.length) linhas.push("Tags: " + u.showTags.slice(0, 8).join(", "));
    if (u.goal > 0) {
      linhas.push("Meta: " + u.goal.toLocaleString("pt-BR") + " tokens" +
        (u.goalBalance > 0 ? " · " + u.goalBalance.toLocaleString("pt-BR") + " arrecadados" : ""));
    }
    const tempo = tempoOnline(u.broadcastTime);
    if (tempo) linhas.push("Online há " + tempo);
    if (u.title) linhas.push(u.title);
    return linhas.length ? linhas.join("\n") : null;
  }
  async function meta({ id }) {
    const user = id.slice(PREFIX.length);
    let modelo = null;
    try {
      const lista = await listarOnline();
      modelo = lista.find(m => m.username.toLowerCase() === user.toLowerCase()) || null;
    } catch (e) {
      console.error("[CAM4 meta]", e.message);
    }
    return { meta: { id, type: "tv", name: user, poster: thumb(user), background: thumb(user),
      posterShape: "landscape", description: descricaoBio(modelo) || "Transmissão ao vivo",
      behaviorHints: { isLive: true } }, cacheMaxAge: 0 };
  }
  async function stream({ id }) {
    const user = id.slice(PREFIX.length);
    try {
      const data = await getJson("https://www.cam4.com/rest/v1.0/profile/" + encodeURIComponent(user) + "/streamInfo");
      if (typeof data.cdnURL !== "string" || !data.cdnURL) return { streams: [] };
      return { streams: [{ name: "CAM4", title: "Ao vivo (HLS)", url: data.cdnURL,
        behaviorHints: { notWebReady: true, proxyHeaders: { request: {
          "User-Agent": UA, Referer: "https://www.cam4.com/"
        } } } }] };
    } catch (e) { console.error("[CAM4 stream]", user, e.message); return { streams: [] }; }
  }
  router.get("/imagem/:usuario.jpg", async (req, res) => {
    try {
      const user = String(req.params.usuario || "").trim();
      if (!user || user.length > 100 || user.includes("/") || user.includes("..")) return res.sendStatus(400);
      const r = await fetch("https://snapshots.xcdnpro.com/thumbnails/" + encodeURIComponent(user), {
        headers: { "User-Agent": UA, Accept: "image/*", Referer: "https://www.cam4.com/" },
        signal: AbortSignal.timeout(15000)
      });
      if (!r.ok) return res.status(502).send("Imagem indisponível");
      const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const image = Buffer.from(await r.arrayBuffer());
      if (type !== "image/jpeg" || image.length < 3 || image[0] !== 255 || image[1] !== 216 || image[2] !== 255) {
        return res.status(502).send("Imagem inválida");
      }
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=60");
      res.send(image);
    } catch (e) { console.error("[CAM4 imagem]", e.message); if (!res.headersSent) res.sendStatus(502); }
  });
  return { catalog, meta, stream, router, genreOptions: GENRE_OPTIONS, countries: COUNTRIES, countryCodeFromGenre };
};
