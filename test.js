// Testes locais com respostas simuladas; não acessam os serviços externos.
const assert = require("node:assert/strict");
const Module = require("node:module");
const originalLoad = Module._load;
function router() {
  return { routes: [], get(route, handler) { this.routes.push({ route, handler }); }, use() {} };
}
const express = () => router();
express.Router = router;
class Builder {
  constructor(manifest) { this.manifest = manifest; }
  defineCatalogHandler(fn) { this.catalog = fn; }
  defineMetaHandler(fn) { this.meta = fn; }
  defineStreamHandler(fn) { this.stream = fn; }
  getInterface() { return {}; }
}
Module._load = function(name, ...args) {
  if (name === "express") return express;
  if (name === "stremio-addon-sdk") return { addonBuilder: Builder, getRouter: () => ({}) };
  return originalLoad.call(this, name, ...args);
};
const calls = [];
global.fetch = async (url) => {
  const value = String(url); calls.push(value);
  let data;
  if (value.includes("directoryCams")) data = { users: [
    { username: "CamBrasil", countryCode: "br", viewers: 15, age: 26, languages: ["pt", "en"], sexPreference: "gay", broadcastType: "solo", showTags: ["big-cocks|Big Cocks", "muscle|Muscle"], goal: 500, goalBalance: 120, broadcastTime: 67, statusMessage: "Ao vivo teste" },
    { username: "CamFora", countryCode: "us" }
  ] };
  else if (value.includes("/api/front/models?")) data = { models: [
    { username: "StripBrasil", country: "br", status: "public", id: 123, viewersCount: 47, previewUrlThumbBig: "https://example.test/thumb.jpg" },
    { username: "StripFora", country: "us", status: "public", id: 456, viewersCount: 12 },
    { username: "StripCaribe", country: "do", status: "public", id: 789, viewersCount: 9 },
    { username: "StripSemPais", country: "", status: "public", id: 101, viewersCount: 5 }
  ] };
  else if (value.includes("user-ids/")) data = { id: 123 };
  else if (value.includes("/cam")) {
    if (global.__failCamAll) throw new Error("HTTP 403 em " + value);
    if (global.__failCamById && value.includes("/models/123/cam")) throw new Error("HTTP 404 em " + value);
    data = { user: { user: { previewUrl: "https://example.test/thumb.jpg", age: 35, languages: ["pt", "es", "en"], interestedIn: "interestedInEverybody", bodyType: "bodyTypeAverage", ethnicity: "ethnicityLatino", interests: ["gym", "bars"], favoritedCount: 149, publicActivities: ["doMasturbation"], description: "Sobre mim teste", country: "br" } } };
  }
  else if (/^https:\/\/stripchat\.com\/[A-Za-z0-9_]+$/.test(value)) {
    // Página pública do perfil: bio embutida no __PRELOADED_STATE__.
    const nome = value.split("/").pop();
    const html = '<script>window.__PRELOADED_STATE__ = {"viewCam":{"model":{"username":"' + nome + '","age":29,"languages":["en"],"interestedIn":"interestedInEverybody","bodyType":"bodyTypeThin","ethnicity":"ethnicityLatino","hairColor":"hairColorBrown","eyeColor":"eyeColorBlack","interests":["gym"],"favoritedCount":77,"publicActivities":["doMasturbation"],"description":"Bio da página","country":"co","status":"public"}}}</script>';
    return { ok: true, status: 200, json: async () => ({}), text: async () => html };
  }
  else if (value.includes("/streamInfo")) data = { cdnURL: "https://example.test/live.m3u8" };
  else if (value.includes("onlinerooms")) data = { count: 3, results: [
    { username: "CbBrasil", gender: "m", country: "br", num_users: 30, room_subject: "Ao vivo teste", tags: ["gay"], current_show: "public", image_url: "https://example.test/cb.jpg", age: 26, num_followers: 65931, spoken_languages: "español", seconds_online: 29932, display_name: "Stiven", is_hd: true },
    { username: "CbFora", gender: "m", country: "us", num_users: 12, room_subject: "", tags: [], current_show: "public", image_url: "https://example.test/cb2.jpg" },
    { username: "CbSemPais", gender: "m", country: "", num_users: 5, room_subject: "", tags: [], current_show: "public", image_url: "" },
    { username: "CbMulher", gender: "f", country: "br", num_users: 99, room_subject: "", tags: [], current_show: "public", image_url: "" }
  ] };
  else if (value.includes("roomlist/room-list")) data = { total_count: 3, rooms: [
    { username: "CbBrasil", country: "br", num_users: 30, room_subject: "Ao vivo teste", tags: ["gay"], current_show: "public", img: "https://example.test/cb.jpg" },
    { username: "CbFora", country: "us", num_users: 12, room_subject: "", tags: [], current_show: "public", img: "https://example.test/cb2.jpg" },
    { username: "CbSemPais", country: "", num_users: 5, room_subject: "", tags: [], current_show: "public", img: "" }
  ] };
  else if (value.includes("duckurbate.xyz")) data = { streams: [
    { name: "🔗 Room", title: "Open her room on chaturbate.com", externalUrl: "https://chaturbate.com/in/?room=CbDuck" },
    { name: "🟢 Direct", title: "Sans proxy", url: "https://example.test/duck-direct.m3u8" },
    { name: "🔴 Live", title: "Via proxy", url: "https://duckurbate.xyz/p/abc.m3u8" },
    { name: "💛 Support", title: "A coffee keeps the servers on", externalUrl: "https://ko-fi.com/pgxduck" }
  ], directUrl: "https://example.test/duck-direct.m3u8" };
  else if (value.includes("chatvideocontext")) {
    data = { hls_source: "https://example.test/chaturbate.m3u8", room_title: "Ao vivo teste", num_viewers: 30, room_status: "public" };
  }
  else throw new Error("Requisição inesperada: " + value);
  return { ok: true, status: 200, json: async () => data };
};
(async () => {
  const { createAddon } = require("./index");
  const { manifest, handlers } = createAddon({ publicUrl: "https://gtv.example/" });
  Module._load = originalLoad;
  assert.equal(manifest.name, "G-TV");
  assert.equal(manifest.version, "1.5.2");
  assert.equal(manifest.catalogs.length, 3);
  assert.equal(manifest.logo, "https://gtv.example/logo.png");
  const cam4Catalog = manifest.catalogs.find(c => c.id === "cam4");
  assert.ok(cam4Catalog, "catálogo cam4");
  assert.equal(cam4Catalog.name, "Cam4");
  const genreExtra = cam4Catalog.extra.find(e => e.name === "genre");
  assert.ok(genreExtra, "CAM4 tem filtro Gênero = país");
  assert.equal(genreExtra.options.length, 235);
  assert.equal(genreExtra.options[0], "Afeganistão");
  assert.ok(genreExtra.options.includes("Brasil"));
  assert.ok(genreExtra.options.includes("Estados Unidos"));
  assert.equal(new Set(genreExtra.options).size, 235);
  const stripCatalog = manifest.catalogs.find(c => c.id === "stripchat");
  assert.ok(stripCatalog, "catálogo stripchat");
  assert.equal(stripCatalog.name, "Stripchat");
  const stripGenreExtra = stripCatalog.extra.find(e => e.name === "genre");
  assert.ok(stripGenreExtra, "Stripchat tem filtro Gênero = país");
  assert.equal(stripGenreExtra.options.length, 89);
  assert.equal(stripGenreExtra.options[0], "África do Sul");
  assert.ok(stripGenreExtra.options.includes("Brasil"));
  assert.ok(stripGenreExtra.options.includes("Estados Unidos"));
  assert.ok(stripGenreExtra.options.includes("Colômbia"));
  assert.ok(stripGenreExtra.options.includes("Caribenho"));
  assert.ok(stripGenreExtra.options.includes("Centro-americano"));
  assert.ok(stripGenreExtra.options.includes("Indefinido"));
  assert.equal(new Set(stripGenreExtra.options).size, 89);
  const cbCatalog = manifest.catalogs.find(c => c.id === "chaturbate");
  assert.ok(cbCatalog, "catálogo chaturbate");
  assert.equal(cbCatalog.name, "Chaturbate");
  const cbGenreExtra = cbCatalog.extra.find(e => e.name === "genre");
  assert.ok(cbGenreExtra, "Chaturbate tem filtro Gênero = país");
  assert.equal(cbGenreExtra.options.length, 54);
  assert.equal(cbGenreExtra.options[0], "África do Sul");
  assert.ok(cbGenreExtra.options.includes("Brasil"));
  assert.ok(cbGenreExtra.options.includes("Estados Unidos"));
  assert.ok(cbGenreExtra.options.includes("Colômbia"));
  assert.ok(cbGenreExtra.options.includes("Indefinido"));
  assert.equal(new Set(cbGenreExtra.options).size, 54);
  for (const id of ["cam4", "stripchat", "chaturbate"]) {
    const { metas } = await handlers.catalog({ type: "tv", id, extra: {} });
    // CAM4 traz todos os países (2 no mock); Stripchat traz 4; Chaturbate traz 3.
    assert.equal(metas.length, id === "cam4" ? 2 : id === "stripchat" ? 4 : 3);
    const meta = metas[0];
    assert.equal(meta.background, meta.poster);
    const detailed = await handlers.meta({ type: "tv", id: meta.id });
    assert.equal(detailed.meta.poster, detailed.meta.background);
    const { streams } = await handlers.stream({ type: "tv", id: meta.id });
    assert.equal(streams.length, 1);
    assert.ok(streams[0].url.startsWith(id === "stripchat" ? "https://gtv.example/stripchat/proxy/" : "https://example.test/"));
    const found = await handlers.catalog({ type: "tv", id, extra: { search: "nao-existe" } });
    assert.equal(found.metas.length, 0);
    const paged = await handlers.catalog({ type: "tv", id, extra: { skip: "100" } });
    assert.equal(paged.metas.length, 0);
  }
  // Bio na tela de detalhes (meta.description).
  const camMeta = await handlers.meta({ type: "tv", id: "cam4:CamBrasil" });
  assert.ok(camMeta.meta.description.includes("Idade: 26"));
  assert.ok(camMeta.meta.description.includes("Idiomas: Português, Inglês"));
  assert.ok(camMeta.meta.description.includes("Atração: Homens"));
  assert.ok(camMeta.meta.description.includes("Tags: Big Cocks, Muscle"));
  assert.ok(camMeta.meta.description.includes("Meta: 500 tokens"));
  assert.ok(camMeta.meta.description.includes("Online há 1h07"));
  const stripMeta = await handlers.meta({ type: "tv", id: "stripchat:StripBrasil" });
  assert.ok(stripMeta.meta.description.includes("Idade: 35"));
  assert.ok(stripMeta.meta.description.includes("Idiomas: Português, Espanhol, Inglês"));
  assert.ok(stripMeta.meta.description.includes("Corpo: Mediano"));
  assert.ok(stripMeta.meta.description.includes("Etnia: Latino"));
  assert.ok(stripMeta.meta.description.includes("Interesses: Academia, Bares"));
  assert.ok(stripMeta.meta.description.includes("Faz: Masturbação"));
  assert.ok(stripMeta.meta.description.includes("Sobre mim teste"));
  // Bio do Stripchat: /cam por id falha, cai no /cam por username.
  global.__failCamById = true;
  const stripMetaFallback = await handlers.meta({ type: "tv", id: "stripchat:StripFora" });
  assert.ok(stripMetaFallback.meta.description.includes("Idade: 35"));
  assert.ok(stripMetaFallback.meta.description.includes("Corpo: Mediano"));
  global.__failCamById = false;
  // Bio do Stripchat: /cam dá 403 nos dois jeitos, cai na página do perfil.
  global.__failCamAll = true;
  const stripMetaHtml = await handlers.meta({ type: "tv", id: "stripchat:StripSemPais" });
  assert.ok(stripMetaHtml.meta.description.includes("Idade: 29"));
  assert.ok(stripMetaHtml.meta.description.includes("Corpo: Esbelto"));
  assert.ok(stripMetaHtml.meta.description.includes("Bio da página"));
  global.__failCamAll = false;
  const cbMeta = await handlers.meta({ type: "tv", id: "chaturbate:CbBrasil" });
  assert.ok(cbMeta.meta.description.includes("Idade: 26"));
  assert.ok(cbMeta.meta.description.includes("Seguidores: 65.931"));
  assert.ok(cbMeta.meta.description.includes("Idiomas: Espanhol"));
  assert.ok(cbMeta.meta.description.includes("Online há 8h18"));
  assert.ok(cbMeta.meta.description.includes("Tags: #gay"));
  assert.ok(cbMeta.meta.description.includes("Exibido como: Stiven"));
  // Gênero do CAM4 = país.
  const brasil = await handlers.catalog({ type: "tv", id: "cam4", extra: { genre: "Brasil" } });
  assert.equal(brasil.metas.length, 1);
  assert.equal(brasil.metas[0].name, "CamBrasil");
  assert.ok(brasil.metas[0].description.startsWith("Brasil ·"));
  const eua = await handlers.catalog({ type: "tv", id: "cam4", extra: { genre: "Estados Unidos" } });
  assert.equal(eua.metas.length, 1);
  assert.equal(eua.metas[0].name, "CamFora");
  const porCodigo = await handlers.catalog({ type: "tv", id: "cam4", extra: { genre: "br" } });
  assert.equal(porCodigo.metas.length, 1);
  const paisInexistente = await handlers.catalog({ type: "tv", id: "cam4", extra: { genre: "País Que Não Existe" } });
  assert.equal(paisInexistente.metas.length, 0);
  // Gênero do Stripchat = país.
  const stripBrasil = await handlers.catalog({ type: "tv", id: "stripchat", extra: { genre: "Brasil" } });
  assert.equal(stripBrasil.metas.length, 1);
  assert.equal(stripBrasil.metas[0].name, "StripBrasil");
  assert.ok(stripBrasil.metas[0].description.startsWith("Brasil ·"));
  const stripEua = await handlers.catalog({ type: "tv", id: "stripchat", extra: { genre: "Estados Unidos" } });
  assert.equal(stripEua.metas.length, 1);
  assert.equal(stripEua.metas[0].name, "StripFora");
  const stripPorCodigo = await handlers.catalog({ type: "tv", id: "stripchat", extra: { genre: "br" } });
  assert.equal(stripPorCodigo.metas.length, 1);
  const stripPaisInexistente = await handlers.catalog({ type: "tv", id: "stripchat", extra: { genre: "País Que Não Existe" } });
  assert.equal(stripPaisInexistente.metas.length, 0);
  // Regiões e "Indefinido" do Stripchat.
  const stripCaribe = await handlers.catalog({ type: "tv", id: "stripchat", extra: { genre: "Caribenho" } });
  assert.equal(stripCaribe.metas.length, 1);
  assert.equal(stripCaribe.metas[0].name, "StripCaribe");
  const stripCentro = await handlers.catalog({ type: "tv", id: "stripchat", extra: { genre: "Centro-americano" } });
  assert.equal(stripCentro.metas.length, 0);
  const stripIndefinido = await handlers.catalog({ type: "tv", id: "stripchat", extra: { genre: "Indefinido" } });
  assert.equal(stripIndefinido.metas.length, 1);
  assert.equal(stripIndefinido.metas[0].name, "StripSemPais");
  // Gênero do Chaturbate = país / Indefinido.
  const cbBrasil = await handlers.catalog({ type: "tv", id: "chaturbate", extra: { genre: "Brasil" } });
  assert.equal(cbBrasil.metas.length, 1);
  assert.equal(cbBrasil.metas[0].name, "CbBrasil");
  assert.ok(cbBrasil.metas[0].description.startsWith("Brasil ·"));
  const cbEua = await handlers.catalog({ type: "tv", id: "chaturbate", extra: { genre: "Estados Unidos" } });
  assert.equal(cbEua.metas.length, 1);
  assert.equal(cbEua.metas[0].name, "CbFora");
  const cbPorCodigo = await handlers.catalog({ type: "tv", id: "chaturbate", extra: { genre: "br" } });
  assert.equal(cbPorCodigo.metas.length, 1);
  const cbPaisInexistente = await handlers.catalog({ type: "tv", id: "chaturbate", extra: { genre: "País Que Não Existe" } });
  assert.equal(cbPaisInexistente.metas.length, 0);
  const cbIndefinido = await handlers.catalog({ type: "tv", id: "chaturbate", extra: { genre: "Indefinido" } });
  assert.equal(cbIndefinido.metas.length, 1);
  assert.equal(cbIndefinido.metas[0].name, "CbSemPais");
  // Stream do Chaturbate: só Duckurbate, só o HLS direto (sem proxy).
  const duckStream = await handlers.stream({ type: "tv", id: "chaturbate:CbDuck" });
  assert.equal(duckStream.streams.length, 1);
  assert.equal(duckStream.streams[0].url, "https://example.test/duck-direct.m3u8");
  assert.deepEqual(await handlers.catalog({ type: "tv", id: "invalid" }), { metas: [] });
  assert.deepEqual(await handlers.stream({ type: "tv", id: "other:123" }), { streams: [] });
  assert.deepEqual(await handlers.meta({ type: "movie", id: "cam4:CamBrasil" }), { meta: null });
  const fs = require("node:fs");
  for (const file of ["index.js", "cam4.js", "cam4-countries.js", "stripchat.js", "stripchat-countries.js", "chaturbate.js", "chaturbate-countries.js"]) {
    assert.ok(!fs.readFileSync(require("node:path").join(__dirname, file), "utf8").toLowerCase().includes("svg"));
  }
  console.log("OK: manifesto, catálogos, CAM4, Stripchat e Chaturbate todos os países, Gênero=país/região/Indefinido (235 CAM4, 89 Stripchat, 54 Chaturbate), bio na descrição da meta, busca, paginação, backgrounds, roteamento e ausência de SVG (dados simulados).");
})().catch(e => { console.error(e); process.exitCode = 1; });
