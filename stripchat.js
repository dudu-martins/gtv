const express = require("express");
const COUNTRIES = require("./stripchat-countries");
const COUNTRY_BY_NAME = new Map(COUNTRIES.map(c => [c.name.toLowerCase(), c.code]));
const COUNTRY_BY_CODE = new Map(COUNTRIES.map(c => [c.code, c.name]));
// Regiões do filtro do site ("Países e idiomas"): agrupam os países da região.
// O site marca a região por tag no modelo; aqui o filtro usa o país informado
// pelo modelo, então a região é o conjunto dos países daquela região.
const REGION_CODES = {
  "caribenho": ["ag", "ai", "aw", "bb", "bl", "bq", "bs", "cu", "cw", "dm", "do", "gd", "gp", "ht", "jm", "kn", "ky", "lc", "mq", "ms", "pr", "sx", "tc", "tt", "vc", "vg", "vi"],
  "centro-americano": ["bz", "cr", "gt", "hn", "ni", "pa", "sv"]
};
const GENRE_OPTIONS = [...COUNTRIES.map(c => c.name), "Caribenho", "Centro-americano", "Indefinido"];
module.exports = function createStripchat(PUBLIC_URL) {
  const handlers = {};
  const builder = {
    defineCatalogHandler(fn) { handlers.catalog = fn; },
    defineMetaHandler(fn) { handlers.meta = fn; },
    defineStreamHandler(fn) { handlers.stream = fn; }
  };
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const PREFIX = "stripchat:";
const CACHE_MS = 60000;
const PAGE_SIZE = 80;
// A API só devolve modelos até offset 1040 (14 páginas x 80); acima disso vem vazio.
const MAX_PAGES = 14;

// Resolve o valor do extra "genre" do Stremio: país (nome ou código ISO),
// região (Caribenho / Centro-americano) ou "Indefinido" (sem país informado).
// Retorna null quando o valor não corresponde a nenhuma opção.
function genreFilter(genre) {
  if (typeof genre !== "string") return null;
  const value = genre.trim().toLowerCase();
  if (!value) return null;
  if (value === "indefinido") return { type: "undefined" };
  if (REGION_CODES[value]) return { type: "region", codes: REGION_CODES[value] };
  if (COUNTRY_BY_NAME.has(value)) return { type: "country", code: COUNTRY_BY_NAME.get(value) };
  if (/^[a-z]{2}$/.test(value) && COUNTRY_BY_CODE.has(value)) return { type: "country", code: value };
  return null;
}

// ========== BIO (tela de detalhes) ==========
// Os campos da bio vêm do /cam do modelo (age, languages, bodyType,
// ethnicity, interests, description, favoritedCount...). São códigos
// em inglês ("bodyTypeAverage", "ethnicityLatino") — os mapas abaixo
// traduzem os mais comuns; o resto vira texto legível.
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
function prettify(s) {
  return String(s).replace(/-/g, " ").replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, c => c.toUpperCase()).trim();
}
function rotulo(mapa, code) {
  if (!code) return null;
  if (mapa[code]) return mapa[code];
  // Chaves de interesses/atividades são minúsculas com hífen ou
  // espaço ("doggy-style", "Family Vacation") — normaliza antes
  // de procurar no mapa.
  const chave = String(code).replace(/[_-]/g, " ").toLowerCase();
  if (mapa[chave]) return mapa[chave];
  // Códigos de enum em camelCase ("doRimming", "bodyTypeThin"): tira
  // o prefixo só quando vem letra maiúscula depois — senão palavras
  // como "doggy-style" perderiam o "do" ("Ggy Style").
  const limpo = String(code).replace(/^(interestedIn|bodyType|ethnicity|hairColor|eyeColor|do)(?=[A-Z])/, "");
  return prettify(limpo) || null;
}
function listaRotulos(list, mapa) {
  if (!Array.isArray(list) || !list.length) return null;
  const out = list.map(x => rotulo(mapa, x)).filter(Boolean);
  return out.length ? out.join(", ") : null;
}
const INTERESTED_IN = { interestedInEverybody: "Todos", interestedInMen: "Homens", interestedInWomen: "Mulheres", interestedInCouples: "Casais", interestedInTrans: "Trans" };
const BODY_TYPE = { bodyTypeAverage: "Mediano", bodyTypeAthletic: "Atlético", bodyTypeSlim: "Magro", bodyTypeSkinny: "Magro", bodyTypeThin: "Esbelto", bodyTypeMuscular: "Musculoso", bodyTypeCurvy: "Curvilíneo", bodyTypeBBW: "BBW", bodyTypeChubby: "Gordinho", bodyTypePetite: "Pequeno", bodyTypeFat: "Gordo" };
const ETHNICITY = { ethnicityLatino: "Latino", ethnicityCaucasian: "Branco", ethnicityBlack: "Negro", ethnicityAsian: "Asiático", ethnicityMiddleEastern: "Oriente Médio", ethnicityIndian: "Indiano", ethnicityMixed: "Misto", ethnicityOther: "Outra" };
const HAIR_COLOR = { hairColorBlack: "Preto", hairColorBrown: "Castanho", hairColorBlonde: "Loiro", hairColorRed: "Ruivo", hairColorGrey: "Cinza", hairColorBald: "Careca" };
const EYE_COLOR = { eyeColorBrown: "Castanho", eyeColorBlack: "Preto", eyeColorBlue: "Azul", eyeColorGreen: "Verde", eyeColorHazel: "Avelã", eyeColorGrey: "Cinza" };
const INTERESTS = { gym: "Academia", bars: "Bares", boxing: "Boxe", "video-games": "Videogames", tv: "Ver TV", music: "Música", dance: "Dança", dancing: "Dança", travel: "Viagens", cooking: "Cozinhar", reading: "Leitura", sports: "Esportes", movies: "Filmes", gaming: "Jogos", photography: "Fotografia", fashion: "Moda", action: "Ação", adventure: "Aventura", anime: "Anime", barbeque: "Churrasco", beach: "Praia", camping: "Camping", "doggy style": "De quatro", domination: "Dominação", "family vacation": "Férias em família", hiking: "Trilha", mountaineering: "Montanhismo", acting: "Atuação", anal: "Anal", bdsm: "BDSM", deepthroat: "Deepthroat", "dirty talk": "Dirty talk", "foreign languages": "Idiomas estrangeiros", "group sex": "Sexo em grupo", parties: "Festas", submission: "Submissão", techno: "Techno", videomaking: "Fazer vídeos", "role-playing": "Roleplay", "oil-show": "Óleo", "foot-fetish": "Fetiche por pés", "rim-job": "Rimming", "double-penetration": "Dupla penetração", "cum-play": "Brincar com porra", "69": "69" };
const ACTIVITIES = { doEjaculation: "Ejaculação", doCumshot: "Cumshot", doMasturbation: "Masturbação", doOrgasm: "Orgasmo", doHandjob: "Handjob", doHardcore: "Hardcore", doAnal: "Anal", doSquirt: "Squirt", doFisting: "Fisting", doDeepthroat: "Deepthroat", doDeepThroat: "Deepthroat", doFootjob: "Footjob", doStriptease: "Striptease", doOilshow: "Óleo", doJerkOffInstruction: "Instruções de punheta", doRoleplay: "Roleplay", doDomination: "Dominação", doSpanking: "Spanking", doTwerk: "Twerk", doDildo: "Dildo", doDildoOrVibrator: "Dildo ou vibrador", doToys: "Brinquedos", doRimming: "Rimming", doDoublePenetration: "Dupla penetração", doHumiliation: "Humilhação", doCumPlay: "Brincar com porra", doBlowjob: "Boquete", do69Position: "69", doFootFetish: "Fetiche por pés", doSmoking: "Fumar", doDancing: "Dançar", doSinging: "Cantar", doCreamPie: "Cream pie", doKissing: "Beijo", doFingering: "Dedada", doFacial: "Facial", doStrip: "Strip", doCam2Cam: "Cam2cam" };

// Bio do modelo, com cache de 5 min por usuário (a meta é aberta
// várias vezes seguidas e o Stremio ainda testa o addon 2x por play).
const bioCache = new Map();
const BIO_CACHE_MS = 300000;
async function fetchBio(usuario) {
  const key = usuario.toLowerCase();
  const cached = bioCache.get(key);
  if (cached && Date.now() - cached.t < BIO_CACHE_MS) return cached.bio;
  // O /cam por id falha em algumas contas (ex.: casal/grupo, como
  // Bad_BoysW) — aí tenta o /cam por username, o mesmo fallback que
  // o resolveStreamName já usa. Aceita os formatos de resposta
  // user.user, cam.user, user e cam.
  const extrair = (camData) =>
    camData?.user?.user || camData?.cam?.user || camData?.user || camData?.cam || null;
  const guardar = (bio) => {
    if (!bio) return null;
    bioCache.set(key, { bio, t: Date.now() });
    return bio;
  };
  // 1) /cam por id.
  try {
    const userData = await getJson(
      "https://stripchat.com/api/front/users/user-ids/" + encodeURIComponent(usuario)
    );
    if (userData?.id) {
      try {
        const bio = extrair(
          await getJson(
            "https://stripchat.com/api/front/v2/models/" + userData.id + "/cam"
          )
        );
        if (bio) return guardar(bio);
      } catch (e) {
        console.error("[Stripchat bio]", usuario, "por id falhou:", e.message, "— tentando por username");
      }
    }
  } catch (e) {
    console.error("[Stripchat bio]", usuario, "user-ids falhou:", e.message);
  }
  // 2) /cam por username.
  try {
    const bio = extrair(
      await getJson(
        "https://stripchat.com/api/front/v2/models/username/" + encodeURIComponent(usuario) + "/cam"
      )
    );
    if (bio) return guardar(bio);
  } catch (e) {
    console.error("[Stripchat bio]", usuario, "por username falhou:", e.message, "— tentando a página do perfil");
  }
  // 3) Página pública do perfil: o /cam dá HTTP 403 em algumas redes
  // (IP sinalizado), mas a página costuma abrir — a bio vem embutida
  // no window.__PRELOADED_STATE__ (viewCam.model), com os mesmos campos.
  try {
    const bio = await fetchBioHtml(usuario);
    if (bio) return guardar(bio);
  } catch (e) {
    console.error("[Stripchat bio]", usuario, "página do perfil falhou:", e.message);
  }
  return null;
}

// Extrai a bio da página pública do perfil (HTML).
async function fetchBioHtml(usuario) {
  const resposta = await fetch("https://stripchat.com/" + encodeURIComponent(usuario), {
    headers: {
      "User-Agent": UA,
      Accept: "text/html,application/xhtml+xml",
      Referer: "https://br.stripchat.com/men/"
    },
    signal: AbortSignal.timeout(25000)
  });
  if (!resposta.ok) throw new Error("HTTP " + resposta.status + " na página do perfil");
  const html = await resposta.text();
  const marcador = "window.__PRELOADED_STATE__ = ";
  let i = html.indexOf(marcador);
  if (i < 0) return null;
  i += marcador.length;
  while (i < html.length && html[i] !== "{") i++;
  // JSON por chaves balanceadas, respeitando strings e escapes.
  let profundidade = 0, emString = false, escape = false;
  for (let j = i; j < html.length; j++) {
    const c = html[j];
    if (emString) {
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') emString = false;
    } else if (c === '"') emString = true;
    else if (c === "{") profundidade++;
    else if (c === "}") {
      profundidade--;
      if (profundidade === 0) {
        return acharModeloNoEstado(JSON.parse(html.slice(i, j + 1)), usuario);
      }
    }
  }
  return null;
}

// Procura o objeto do modelo no estado da página (viewCam.model):
// tem o username e idade ou atividades públicas.
function acharModeloNoEstado(no, usuario) {
  if (!no || typeof no !== "object") return null;
  if (
    typeof no.username === "string" &&
    no.username.toLowerCase() === usuario.toLowerCase() &&
    (no.age || no.publicActivities)
  ) return no;
  for (const valor of Object.values(no)) {
    const achado = acharModeloNoEstado(valor, usuario);
    if (achado) return achado;
  }
  return null;
}

// Descrição da tela de detalhes: país, espectadores e a bio.
function descricaoBio(modelo, bio) {
  const linhas = [];
  const linha1 = [];
  if (modelo?.country) linha1.push(modelo.country);
  else if (bio?.country) linha1.push(String(bio.country).toUpperCase());
  if (modelo?.viewers > 0) linha1.push(modelo.viewers.toLocaleString("pt-BR") + " espectadores");
  if (modelo?.isHd) linha1.push("HD");
  if (modelo?.isMobile) linha1.push("Mobile");
  if (modelo?.isVr) linha1.push("VR");
  if (bio?.favoritedCount) linha1.push(Number(bio.favoritedCount).toLocaleString("pt-BR") + " favoritos");
  // Modelo fora da lista (ex.: offline): o /cam diz o status.
  if (!modelo && bio?.status && String(bio.status).toLowerCase() !== "public") {
    linha1.push({ off: "Offline", private: "Privado", group: "Show em grupo" }[String(bio.status).toLowerCase()] || "Offline");
  }
  if (linha1.length) linhas.push(linha1.join(" · "));
  const linha2 = [];
  if (bio?.age) linha2.push("Idade: " + bio.age);
  const idiomas = idiomasTexto(bio?.languages);
  if (idiomas) linha2.push("Idiomas: " + idiomas);
  const interessa = rotulo(INTERESTED_IN, bio?.interestedIn);
  if (interessa) linha2.push("Interessa-se por: " + interessa);
  if (linha2.length) linhas.push(linha2.join(" · "));
  const linha3 = [];
  const corpo = rotulo(BODY_TYPE, bio?.bodyType);
  if (corpo) linha3.push("Corpo: " + corpo);
  const etnia = rotulo(ETHNICITY, bio?.ethnicity);
  if (etnia) linha3.push("Etnia: " + etnia);
  const cabelo = rotulo(HAIR_COLOR, bio?.hairColor);
  if (cabelo) linha3.push("Cabelo: " + cabelo);
  const olhos = rotulo(EYE_COLOR, bio?.eyeColor);
  if (olhos) linha3.push("Olhos: " + olhos);
  if (bio?.city) linha3.push("Cidade: " + bio.city);
  if (linha3.length) linhas.push(linha3.join(" · "));
  const interesses = listaRotulos(bio?.interests, INTERESTS);
  if (interesses) linhas.push("Interesses: " + interesses);
  const atividades = listaRotulos(bio?.publicActivities, ACTIVITIES);
  if (atividades) linhas.push("Faz: " + atividades);
  if (bio?.description) linhas.push(bio.description);
  if (modelo?.title) linhas.push(modelo.title);
  return linhas.length ? linhas.join("\n") : "Transmissão ao vivo";
}

// v1.3.3 style: prefere URL direta da API; proxy só como fallback
function thumb(usuario, previewUrl) {
  if (
    previewUrl &&
    (previewUrl.startsWith("http://") || previewUrl.startsWith("https://"))
  ) {
    return previewUrl;
  }
  if (previewUrl && previewUrl.startsWith("/")) {
    return "https://static-proxy.strpst.com" + previewUrl;
  }
  return (
    PUBLIC_URL +
    "/stripchat/imagem/" +
    encodeURIComponent(usuario) +
    ".jpg"
  );
}

async function getJson(url) {
  const resposta = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      Referer: "https://br.stripchat.com/men/",
      Origin: "https://stripchat.com"
    },
    signal: AbortSignal.timeout(25000)
  });

  if (!resposta.ok) {
    throw new Error("HTTP " + resposta.status + " em " + url);
  }

  return resposta.json();
}

let cache = {
  t: 0,
  data: []
};

// Lista masculina do site inteiro (https://stripchat.com/men/), sem filtro de país.
// O país é filtrado depois, pelo extra "genre" do catálogo.
async function listarOnline() {
  if (Date.now() - cache.t < CACHE_MS && cache.data.length) return cache.data;
  const vistos = new Map();
  for (let pagina = 0; pagina < MAX_PAGES; pagina++) {
    const params = new URLSearchParams({
      removeShows: "false", recInFeatured: "false", limit: String(PAGE_SIZE),
      offset: String(pagina * PAGE_SIZE), sortBy: "stripRanking",
      primaryTag: "men", nic: "true"
    });
    const data = await getJson("https://stripchat.com/api/front/models?" + params);
    const models = Array.isArray(data?.models) ? data.models : [];
    for (const m of models) {
      const username = String(m.username || "").trim();
      const countryCode = String(m.country || m.countryCode || "").toLowerCase();
      const status = String(m.status || "").toLowerCase();
      if (!username || vistos.has(username)) continue;
      if (!["public", "groupshow", "group"].includes(status)) continue;
      vistos.set(username, {
        username, id: m.id || m.streamName,
        streamName: m.streamName || (m.id ? String(m.id) : null),
        countryCode, country: COUNTRY_BY_CODE.get(countryCode) || (countryCode ? countryCode.toUpperCase() : ""),
        status, viewers: Number(m.viewersCount) || 0,
        isHd: !!m.isHd, isMobile: !!m.isMobile, isVr: !!m.isVr,
        preview: m.previewUrlThumbBig || m.previewUrlThumbSmall || m.previewUrl || m.avatarUrl || "",
        title: m.groupShowTopic || ""
      });
    }
    if (models.length < PAGE_SIZE) break;
  }
  const lista = [...vistos.values()].sort((a,b) => b.viewers - a.viewers);
  cache = {t: Date.now(), data: lista};
  console.log("[Stripchat]", lista.length, "câmeras de todos os países");
  return lista;
}

builder.defineCatalogHandler(async function ({ extra }) {
  try {
    let usuarios = await listarOnline();

    // Gênero = país, região ou "Indefinido", no Stremio. Sem seleção, mostra tudo.
    if (extra?.genre) {
      const filtro = genreFilter(extra.genre);
      if (!filtro) return { metas: [] };
      if (filtro.type === "country") usuarios = usuarios.filter((u) => u.countryCode === filtro.code);
      else if (filtro.type === "region") usuarios = usuarios.filter((u) => filtro.codes.includes(u.countryCode));
      else usuarios = usuarios.filter((u) => !u.countryCode);
    }

    // Busca por nome
    if (extra?.search) {
      const busca = String(extra.search).toLowerCase().trim();
      usuarios = usuarios.filter((u) =>
        u.username.toLowerCase().includes(busca)
      );
    }

    const skipInformado = parseInt(extra?.skip || "0", 10);
    const skip =
      Number.isFinite(skipInformado) && skipInformado >= 0
        ? skipInformado
        : 0;

    const metas = usuarios.slice(skip, skip + 100).map(function (u) {
      const descParts = [];
      if (u.country) descParts.push(u.country);
      if (u.viewers > 0) descParts.push(u.viewers + " espectadores");
      if (u.isHd) descParts.push("HD");
      if (u.isMobile) descParts.push("Mobile");
      if (u.isVr) descParts.push("VR");
      if (u.title) descParts.push(u.title);

      const img = thumb(u.username, u.preview);
      return {
        id: PREFIX + u.username,
        type: "tv",
        name: u.username,
        poster: img,
        background: img,
        posterShape: "landscape",
        description: descParts.join(" · ")
      };
    });

    return { metas };
  } catch (erro) {
    console.error("[catalogo]", erro.message);
    return { metas: [] };
  }
});

// Meta: poster = preview do modelo; background = logo Stripchat Guys (fixo)
builder.defineMetaHandler(async function ({ id }) {
  if (typeof id !== "string" || !id.startsWith(PREFIX)) {
    return { meta: null };
  }

  const usuario = id.slice(PREFIX.length);

  const encontrar = (lista) =>
    lista.find(
      (modelo) =>
        modelo.username.toLowerCase() === usuario.toLowerCase()
    );

  // Prioriza a mesma imagem já usada no catálogo.
  let modelo = encontrar(cache.data);

  // Pode ocorrer ao abrir um favorito após reiniciar o servidor.
  if (!modelo?.preview) {
    try {
      const lista = await listarOnline();
      modelo = encontrar(lista) || modelo;
    } catch (erro) {
      console.error(
        "[Stripchat meta] Falha ao atualizar catálogo:",
        erro.message
      );
    }
  }

  let imageUrl = thumb(usuario, modelo?.preview);

  // Bio (idade, idiomas, corpo, interesses...) + preview de reserva.
  const bio = await fetchBio(usuario);
  if (!modelo?.preview && bio) {
    const preview =
      bio.previewUrlThumbBig ||
      bio.previewUrlThumbSmall ||
      bio.previewUrl ||
      bio.avatarUrl ||
      bio.avatarUrlOriginal;
    if (preview) {
      imageUrl = thumb(usuario, preview);
    }
  }

  console.log("[Stripchat meta]", usuario, "imagem:", imageUrl);

  return {
    meta: {
      id,
      type: "tv",
      name: usuario,
      poster: imageUrl,
      background: imageUrl,
      posterShape: "landscape",
      description: descricaoBio(modelo, bio),
      behaviorHints: {
        isLive: true
      }
    },
    cacheMaxAge: 0
  };
});

// Resolve streamName a partir do username
async function resolveStreamName(usuario) {
  let modelId = null;
  let streamName = null;

  try {
    const userData = await getJson(
      "https://stripchat.com/api/front/users/user-ids/" +
        encodeURIComponent(usuario)
    );
    if (userData && userData.id) modelId = userData.id;
  } catch (e) {}

  let camData = null;
  if (modelId) {
    try {
      camData = await getJson(
        "https://stripchat.com/api/front/v2/models/" + modelId + "/cam"
      );
    } catch (e) {}
  }

  if (!camData) {
    try {
      camData = await getJson(
        "https://stripchat.com/api/front/v2/models/username/" +
          encodeURIComponent(usuario) +
          "/cam"
      );
    } catch (e) {}
  }

  if (camData) {
    streamName =
      camData.streamName ||
      (camData.cam && camData.cam.streamName) ||
      (camData.user && camData.user.streamName) ||
      modelId;
  }

  if (!streamName && modelId) streamName = String(modelId);
  if (!streamName) {
    const known = cache.data.find(m => m.username.toLowerCase() === usuario.toLowerCase());
    streamName = known?.streamName || known?.id;
  }
  if (!streamName) throw new Error("Stream não resolvido: " + usuario);

  return String(streamName);
}

builder.defineStreamHandler(async function ({ id }) {
  if (typeof id !== "string" || !id.startsWith(PREFIX)) {
    return { streams: [] };
  }

  const usuario = id.slice(PREFIX.length);

  try {
    // Aponta para o nosso proxy de playlist (mais estável que URL direta)
    const proxyUrl = PUBLIC_URL + "/stripchat/proxy/" + encodeURIComponent(usuario) + "/master.m3u8";

    return {
      streams: [
        {
          name: "Stripchat",
          title: "Ao vivo • HLS (proxy)",
          url: proxyUrl,
          behaviorHints: {
            notWebReady: false, // tenta player interno primeiro
            bingeGroup: "stripchat-live"
          }
        }
      ]
    };
  } catch (erro) {
    console.error("[stream]", usuario, erro.message);
    return { streams: [] };
  }
});

const app = express.Router();

// ========== PROXY HLS COM DECRYPT MOUFLON ==========

const crypto = require("crypto");

// Chaves pkey → pdkey (atualizadas da comunidade kesamom/stripchat_mouflon)
// Serão atualizadas automaticamente se possível
let MOUFLON_KEYS = {
  Zokee2OhPh9kugh4: "Quean4cai9boJa5a",
  Zeechoej4aleeshi: "ubahjae7goPoodi6",
  Ook7quaiNgiyuhai: "EQueeGh2kaewa3ch",
  Fq6m2TO2ZeBkRPm9: "xb6di1NF9EFXHUwb",
  GrRncsoByZmsiT6L: "NigHYyOD9l4rvAEb",
  "1Dzcc6OjP73LKbtI": "Y64UVwX5RrIWnOLp",
  N2oLovTIXb0o28Uj: "ABE7Sj8jh3oPM2ae",
  NTK9aqcLmNFMWrpQ: "tOcYOap4Ty1l9Jzb",
  "7uUnbD0jMCB9GH32": "lzCQ6QBTnLpB0zMF",
  Ohi7eTRBpkAuML0l: "kExe29N2sLFrHGqu",
  OLzu7QlySkG2fVRn: "CsovScFH9VirSJ4Z"
};

let keysLastFetch = 0;

async function refreshMouflonKeys() {
  if (Date.now() - keysLastFetch < 30 * 60 * 1000) return; // 30 min
  try {
    const r = await fetch(
      "https://raw.githubusercontent.com/kesamom/stripchat_mouflon/main/stripchat_mouflon_keys.json",
      { signal: AbortSignal.timeout(8000) }
    );
    if (r.ok) {
      const data = await r.json();
      if (data && typeof data === "object") {
        MOUFLON_KEYS = { ...MOUFLON_KEYS, ...data };
        keysLastFetch = Date.now();
        console.log("[mouflon] keys refreshed, total:", Object.keys(MOUFLON_KEYS).length);
      }
    }
  } catch (e) {
    // mantém as chaves embutidas
  }
}

// Decripta token MOUFLON v2
function mouflonDecode(encryptedB64, pdkey) {
  const hash = crypto.createHash("sha256").update(pdkey, "utf8").digest();
  let b64 = encryptedB64;
  while (b64.length % 4 !== 0) b64 += "=";
  let data;
  try {
    data = Buffer.from(b64, "base64");
  } catch (e) {
    return null;
  }
  const out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = data[i] ^ hash[i % hash.length];
  }
  try {
    return out.toString("utf8");
  } catch (e) {
    return null;
  }
}

// Extrai pkey/pdkey de um master m3u8
function extractMouflon(masterText) {
  const lines = masterText.split("\n");
  for (const line of lines) {
    if (line.includes("#EXT-X-MOUFLON:PSCH:v2:")) {
      const parts = line.trim().split(":");
      // #EXT-X-MOUFLON:PSCH:v2:PKEY
      if (parts.length >= 4) {
        const pkey = parts[3].trim();
        const pdkey = MOUFLON_KEYS[pkey];
        if (pdkey) {
          return { psch: "v2", pkey, pdkey };
        }
      }
    }
  }
  // tenta qualquer pkey conhecido que apareça
  for (const line of lines) {
    for (const pkey of Object.keys(MOUFLON_KEYS)) {
      if (line.includes(pkey)) {
        return { psch: "v2", pkey, pdkey: MOUFLON_KEYS[pkey] };
      }
    }
  }
  return null;
}

// Decripta uma media playlist (substitui tokens criptografados)
function decryptMediaPlaylist(body, pdkey) {
  const lines = body.split("\n");
  const out = [];
  let lastDecoded = null;

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed.startsWith("#EXT-X-MOUFLON:URI:")) {
      // Formato: #EXT-X-MOUFLON:URI:https://.../xxx_ENCODED_yyy.mp4
      const uri = trimmed.slice("#EXT-X-MOUFLON:URI:".length);
      try {
        const parts = uri.split("_");
        if (parts.length >= 2) {
          const encodedPart = parts[parts.length - 2];
          const reversed = encodedPart.split("").reverse().join("");
          const decodedPart = mouflonDecode(reversed, pdkey);
          if (decodedPart) {
            const newUri = uri.replace(encodedPart, decodedPart);
            // Pega só o path relativo final (como o StreaMonitor faz)
            const pathParts = newUri.split("/");
            lastDecoded = pathParts.slice(4).join("/") || newUri;
            // Não emite a linha MOUFLON, só guarda o resultado
            continue;
          }
        }
      } catch (e) {}
      // se falhar, ignora a linha MOUFLON
      continue;
    }

    // Linha de segmento que normalmente é um placeholder
    if (lastDecoded && !trimmed.startsWith("#") && trimmed.length > 0) {
      // Substitui o placeholder pelo path decriptado
      // Muitos casos o segmento vem como nome fixo; usamos o lastDecoded
      if (trimmed.includes("media") || trimmed.endsWith(".mp4") || trimmed.endsWith(".ts") || !trimmed.startsWith("http")) {
        out.push(lastDecoded.startsWith("http") ? lastDecoded : trimmed.replace(/[^/]+$/, lastDecoded.split("/").pop()));
        // Melhor: se lastDecoded for path completo relativo ao host
        // Vamos preferir construir URL absoluta se possível
        lastDecoded = null;
        continue;
      }
    }

    out.push(line);
  }

  return out.join("\n");
}

// Versão mais robusta de decrypt (baseada no StreaMonitor)
// Substitui o placeholder media.mp4 pela URL completa decriptada
function decryptMediaPlaylistV2(body, pdkey) {
  const lines = body.split("\n");
  const out = [];
  let pendingUrl = null;
  const MOUFLON_URI = "#EXT-X-MOUFLON:URI:";

  for (const line of lines) {
    const trimmed = line.trim();

    // Token criptografado
    if (trimmed.startsWith(MOUFLON_URI)) {
      const uri = trimmed.slice(MOUFLON_URI.length);
      try {
        const parts = uri.split("_");
        if (parts.length >= 2) {
          const encodedPart = parts[parts.length - 2];
          const reversed = encodedPart.split("").reverse().join("");
          const decodedPart = mouflonDecode(reversed, pdkey);
          if (decodedPart && decodedPart.length > 2) {
            pendingUrl = uri.replace(encodedPart, decodedPart);
          }
        }
      } catch (e) {
        pendingUrl = null;
      }
      continue; // nunca emite a tag MOUFLON
    }

    // Linha de segmento (placeholder media.mp4) → troca pela URL real
    if (pendingUrl && trimmed && !trimmed.startsWith("#")) {
      out.push(pendingUrl);
      pendingUrl = null;
      continue;
    }

    // Remove tags MOUFLON residuais
    if (trimmed.includes("MOUFLON")) continue;

    out.push(line);
  }

  return out.join("\n");
}

const CDN_HEADERS = {
  "User-Agent": UA,
  Referer: "https://br.stripchat.com/men/",
  Origin: "https://stripchat.com",
  Accept: "*/*"
};

// Master playlist → reescreve media playlists para nosso proxy + tenta anexar psch/pkey
app.get("/proxy/:usuario/master.m3u8", async function (req, res) {
  try {
    await refreshMouflonKeys();

    const usuario = String(req.params.usuario || "").trim();
    if (!usuario || usuario.length > 80) {
      return res.status(400).send("invalid");
    }

    const streamName = await resolveStreamName(usuario);

    const masterCandidates = [
      `https://edge-hls.doppiocdn.com/hls/${streamName}/master/${streamName}_auto.m3u8`,
      `https://edge-hls.doppiocdn.org/hls/${streamName}/master/${streamName}_auto.m3u8`,
      `https://media-hls.doppiocdn.com/b-hls-12/${streamName}/master/${streamName}_auto.m3u8`
    ];

    let masterText = null;

    for (const url of masterCandidates) {
      try {
        const r = await fetch(url, {
          headers: CDN_HEADERS,
          signal: AbortSignal.timeout(12000)
        });
        if (r.ok) {
          masterText = await r.text();
          break;
        }
      } catch (e) {}
    }

    if (!masterText) {
      return res.status(502).send("master unavailable");
    }

    const mouflon = extractMouflon(masterText);

    // Reescreve as media playlists para passarem pelo nosso proxy decriptador
    const lines = masterText.split("\n");
    const out = [];

    for (const line of lines) {
      const trimmed = line.trim();

      if (trimmed.startsWith("#") || trimmed === "") {
        // Remove as tags MOUFLON do master (já vamos tratar no media)
        if (trimmed.includes("MOUFLON")) continue;
        out.push(line);
        continue;
      }

      if (trimmed.startsWith("http")) {
        let mediaUrl = trimmed;
        // Alguns players se beneficiam de receber psch/pkey na query
        if (mouflon) {
          const sep = mediaUrl.includes("?") ? "&" : "?";
          mediaUrl = mediaUrl + sep + "psch=" + mouflon.psch + "&pkey=" + encodeURIComponent(mouflon.pkey);
        }

        const proxied =
          PUBLIC_URL +
          "/stripchat/proxy/" +
          encodeURIComponent(usuario) +
          "/media?u=" +
          encodeURIComponent(mediaUrl) +
          (mouflon ? "&pk=" + encodeURIComponent(mouflon.pkey) : "");
        out.push(proxied);
      } else {
        out.push(line);
      }
    }

    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Cache-Control", "no-cache, no-store");
    res.send(out.join("\n"));
  } catch (err) {
    console.error("[proxy master]", err.message);
    res.status(502).send("proxy error");
  }
});

// Media playlist com decrypt MOUFLON
app.get("/proxy/:usuario/media", async function (req, res) {
  try {
    const target = req.query.u;
    const pkey = req.query.pk || null;

    if (!target || typeof target !== "string" || !target.startsWith("http")) {
      return res.status(400).send("missing url");
    }

    let upstream;
    try { upstream = new URL(target); } catch { return res.status(400).send("invalid url"); }
    const allowed = ["doppiocdn.com", "doppiocdn.org", "strpst.com"];
    if (upstream.protocol !== "https:" || upstream.username || upstream.password ||
        (upstream.port && upstream.port !== "443") ||
        !allowed.some(host => upstream.hostname === host || upstream.hostname.endsWith("." + host))) {
      return res.status(403).send("forbidden");
    }

    const r = await fetch(target, {
      headers: CDN_HEADERS,
      redirect: "error",
      signal: AbortSignal.timeout(15000)
    });

    if (!r.ok) {
      return res.status(502).send("upstream " + r.status);
    }

    let body = await r.text();
    const baseUrl = target.substring(0, target.lastIndexOf("/") + 1);

    // Tenta encontrar pdkey
    let pdkey = null;
    if (pkey && MOUFLON_KEYS[pkey]) {
      pdkey = MOUFLON_KEYS[pkey];
    } else {
      // tenta extrair do próprio body
      const m = extractMouflon(body);
      if (m) pdkey = m.pdkey;
    }

    if (pdkey && body.includes("MOUFLON")) {
      body = decryptMediaPlaylistV2(body, pdkey);
    } else {
      // fallback: só absolutiza segmentos
      const lines = body.split("\n");
      const out = [];
      for (const line of lines) {
        const t = line.trim();
        if (t && !t.startsWith("#") && !t.startsWith("http")) {
          out.push(baseUrl + t);
        } else if (!t.includes("MOUFLON")) {
          out.push(line);
        }
      }
      body = out.join("\n");
    }

    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Cache-Control", "no-cache, no-store");
    res.send(body);
  } catch (err) {
    console.error("[proxy media]", err.message);
    res.status(502).send("proxy error");
  }
});

// Proxy de thumbnail – tenta várias fontes reais do Stripchat
// Proxy de imagem no estilo do brazilcam4-nuvio
app.get("/imagem/:usuario.jpg", async function (req, res) {
  try {
    const usuario = String(req.params.usuario || "").trim();

    if (
      usuario === "" ||
      usuario.length > 100 ||
      usuario.includes("/") ||
      usuario.includes("..")
    ) {
      return res.status(400).send("Nome inválido");
    }

    let imageUrl = null;

    // 1. Busca preview real pela API (estrutura camData.user.user.*)
    try {
      const userData = await getJson(
        "https://stripchat.com/api/front/users/user-ids/" +
          encodeURIComponent(usuario)
      );

      if (userData && userData.id) {
        const camData = await getJson(
          "https://stripchat.com/api/front/v2/models/" + userData.id + "/cam"
        );

        const u =
          (camData && camData.user && camData.user.user) ||
          (camData && camData.user) ||
          {};

        imageUrl =
          u.previewUrl ||
          u.previewUrlThumbBig ||
          u.previewUrlThumbSmall ||
          u.avatarUrl ||
          u.avatarUrlOriginal ||
          null;
      }
    } catch (e) {
      // continua
    }

    if (imageUrl && imageUrl.startsWith("/")) {
      imageUrl = "https://static-proxy.strpst.com" + imageUrl;
    }

    const candidates = [
      imageUrl,
      "https://static-proxy.strpst.com/previews/" + encodeURIComponent(usuario) + "/thumb_big",
      "https://static-proxy.strpst.com/avatars/" + encodeURIComponent(usuario)
    ].filter(Boolean);

    for (const url of candidates) {
      try {
        const imgRes = await fetch(url, {
          headers: {
            "User-Agent": UA,
            Referer: "https://br.stripchat.com/men/",
            Accept: "image/*"
          },
          signal: AbortSignal.timeout(12000)
        });

        if (!imgRes.ok) continue;

        const tipo = (imgRes.headers.get("content-type") || "")
          .split(";")[0]
          .trim()
          .toLowerCase();

        if (!tipo.startsWith("image/")) continue;

        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (buf.length < 500) continue;

        res.setHeader("Content-Type", tipo);
        res.setHeader("Cache-Control", "public, max-age=120");
        return res.send(buf);
      } catch (e) {
        // tenta próximo
      }
    }

    // Placeholder cinza 1x1
    const placeholder = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64"
    );
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=30");
    res.send(placeholder);
  } catch (erro) {
    console.error("[imagem]", erro.message);
    if (!res.headersSent) {
      res.status(502).send("Falha ao carregar imagem");
    }
  }
});


return { ...handlers, router: app, genreOptions: GENRE_OPTIONS, countries: COUNTRIES, genreFilter };
};
