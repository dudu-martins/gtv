const express = require("express");
const COUNTRIES = require("./chaturbate-countries");
const COUNTRY_BY_NAME = new Map(COUNTRIES.map(c => [c.name.toLowerCase(), c.code]));
const COUNTRY_BY_CODE = new Map(COUNTRIES.map(c => [c.code, c.name]));
const GENRE_OPTIONS = [...COUNTRIES.map(c => c.name), "Indefinido"];
module.exports = function createChaturbate(PUBLIC_URL) {
  const router = express.Router();
  const UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
  const PREFIX = "chaturbate:";
  const PAGE_SIZE = 90;
  const CACHE_MS = 120000;
  let cache = { t: 0, data: [], complete: false, nextOffset: 0 };
  // 429 do Chaturbate: o limite é por IP e estoura fácil em rajada.
  // Depois de um 429, não adianta insistir — só piora o bloqueio.
  let rateLimitedUntil = 0;
  let inflightList = null;
  let lastRoomListAt = 0;
  const MIN_LIST_INTERVAL_MS = 1000;
  // Fonte principal do catálogo: o feed público de afiliados. O
  // room-list (`/api/ts/roomlist/room-list/`) devolve 302/HTML em
  // ~metade das requisições, aleatório por colo do Cloudflare — e
  // depende do colo para onde o provedor do usuário roteia: no
  // Termux do Dudu, caía sempre no colo ruim, 8/8 tentativas.
  // O feed de afiliados devolve JSON direto, sem 302, em 6/6
  // tentativas no teste. Ele exige um código de campanha `wm` e
  // `client_ip`; o `wm` usado aqui é o código de exemplo público
  // dos projetos open-source Statbate/TinyCB — o addon NÃO usa os
  // links de afiliado (chat_room_url/iframe_embed) e NÃO gera
  // comissão para ninguém: só lê a lista de salas. O stream
  // continua vindo do chatvideocontext, não do afiliado. Se o
  // Dudu criar a própria conta de afiliado, é só trocar o wm.
  const AFFILIATE_WM = "50xHQ";
  const AFFILIATE_REGIONS = ["northamerica", "southamerica", "europe_russia", "asia", "other"];
  const AFFILIATE_PAGE = 500;
  const AFFILIATE_MIN_INTERVAL_MS = 300;
  let lastAffiliateAt = 0;

  // Resolve o valor do extra "genre" do Stremio: país (nome ou código ISO)
  // ou "Indefinido" (sem país informado). Retorna null quando desconhecido.
  function genreFilter(genre) {
    if (typeof genre !== "string") return null;
    const value = genre.trim().toLowerCase();
    if (!value) return null;
    if (value === "indefinido") return { type: "undefined" };
    if (COUNTRY_BY_NAME.has(value)) return { type: "country", code: COUNTRY_BY_NAME.get(value) };
    if (/^[a-z]{2}$/.test(value) && COUNTRY_BY_CODE.has(value)) return { type: "country", code: value };
    return null;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // A API do Chaturbate devolve corpo vazio ou um redirect 302 para a
  // home (HTML) em ~metade das requisições — é aleatório por servidor/
  // colo do Cloudflare: um colo devolve JSON, outro só 302. O detalhe
  // que quebra tudo: o fetch do Node reaproveita a conexão (keep-alive),
  // então, se a primeira tentativa cai num colo ruim, TODAS as
  // retentativas caem no mesmo colo e falham igual — era o "HTML em
  // vez de JSON" no offset 0, para sempre, catálogo vazio. Por isso
  // cada tentativa manda `Connection: close`: força conexão nova e
  // rola o dado do colo de novo a cada tentativa. Com ~50% de acerto
  // por tentativa, 8 tentativas quase sempre acham um colo bom.
  // Um 429 (limite por IP) NÃO é retentado aqui: retentar em rajada só
  // estende o bloqueio. Quem decide é listarOnline, que para e
  // devolve o parcial que já tem.
  async function getJson(url, { attempts = 8, retry429 = false, referer = "https://chaturbate.com/male-cams/" } = {}) {
    let lastErr = null;
    for (let i = 0; i < attempts; i++) {
      try {
        const r = await fetch(url, {
          headers: { "User-Agent": UA, Accept: "application/json", Referer: referer, Connection: "close" },
          signal: AbortSignal.timeout(20000),
          // Não seguir o 302 para a home: ele É o erro (colo ruim).
          // Seguir só baixaria a home inteira (200KB) a cada tentativa.
          redirect: "manual"
        });
        if (r.status >= 300 && r.status < 400) throw new Error("redirect/HTML em vez de JSON em " + url);
        if (r.status === 429) {
          const retryAfter = Number(r.headers?.get?.("retry-after"));
          const err = new Error("HTTP 429 em " + url);
          err.status = 429;
          err.retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 10000;
          throw err;
        }
        if (!r.ok) throw new Error("HTTP " + r.status + " em " + url);
        const ct = typeof r.headers?.get === "function" ? (r.headers.get("content-type") || "") : "";
        if (ct.includes("text/html")) throw new Error("HTML em vez de JSON em " + url);
        if (typeof r.text === "function") {
          const text = await r.text();
          if (!text || !text.trim()) throw new Error("resposta vazia em " + url);
          return JSON.parse(text);
        }
        return await r.json();
      } catch (e) {
        lastErr = e;
        if (e.status === 429 && !retry429) throw e;
        if (i < attempts - 1) await sleep(e.status === 429 ? (e.retryAfterMs || 5000) : 300);
      }
    }
    throw lastErr;
  }

  function thumb(username, img) {
    if (img && (img.startsWith("http://") || img.startsWith("https://"))) return img;
    return "https://thumb.live.mmcdn.com/riw/" + encodeURIComponent(username) + ".jpg";
  }

  function mapRoom(r) {
    const username = String(r.username || "").trim();
    const countryCode = String(r.country || "").toLowerCase();
    return {
      username,
      countryCode,
      country: COUNTRY_BY_CODE.get(countryCode) || (countryCode ? countryCode.toUpperCase() : ""),
      viewers: Number(r.num_users) || 0,
      subject: String(r.room_subject || ""),
      tags: Array.isArray(r.tags) ? r.tags : [],
      img: r.img || "",
      show: String(r.current_show || "")
    };
  }

  // Mesma sala, no formato do feed de afiliados: `country` é ISO
  // maiúsculo, `image_url` é a miniatura thumb.live.mmcdn.com.
  // Guarda também os campos da bio que o feed traz (idade,
  // seguidores, idiomas, tempo online, nome de exibição).
  function mapAffiliateRoom(r) {
    const username = String(r.username || "").trim();
    const countryCode = String(r.country || "").toLowerCase();
    const langs = Array.isArray(r.spoken_languages)
      ? r.spoken_languages
      : (typeof r.spoken_languages === "string" && r.spoken_languages.trim() ? [r.spoken_languages.trim()] : []);
    return {
      username,
      countryCode,
      country: COUNTRY_BY_CODE.get(countryCode) || (countryCode ? countryCode.toUpperCase() : ""),
      viewers: Number(r.num_users) || 0,
      subject: String(r.room_subject || ""),
      tags: Array.isArray(r.tags) ? r.tags : [],
      img: r.image_url || "",
      show: String(r.current_show || ""),
      age: Number(r.age) || null,
      followers: Number(r.num_followers) || 0,
      languages: langs,
      displayName: String(r.display_name || ""),
      secondsOnline: Number(r.seconds_online) || 0,
      isHd: !!r.is_hd
    };
  }

  // Feed de afiliados, por região (5 regiões, 500 por página, com
  // offset). Sem filtro de gênero na API — filtra-se `gender === "m"`
  // localmente. No catálogo geral, basta a 1ª página de cada região
  // (o top 100 global precisa de todas as regiões, senão fica
  // enviesado para uma só); com filtro/busca, varre todas as páginas
  // de todas as regiões (~6.000 salas no total, ~940 homens).
  async function listarAffiliate(needAll) {
    const vistos = new Map();
    const addRooms = rooms => {
      for (const r of rooms) {
        if (r.gender !== "m") continue;
        const m = mapAffiliateRoom(r);
        if (!m.username || vistos.has(m.username)) continue;
        if (m.show && m.show !== "public") continue;
        vistos.set(m.username, m);
      }
    };
    const fetchAffiliate = async (region, offset) => {
      const wait = AFFILIATE_MIN_INTERVAL_MS - (Date.now() - lastAffiliateAt);
      if (wait > 0) await sleep(wait);
      lastAffiliateAt = Date.now();
      return getJson(
        "https://chaturbate.com/api/public/affiliates/onlinerooms/?wm=" + AFFILIATE_WM +
        "&client_ip=1.2.3.4&region=" + region + "&format=json&limit=" + AFFILIATE_PAGE + "&offset=" + offset
      );
    };
    let complete = needAll;
    for (const region of AFFILIATE_REGIONS) {
      let offset = 0;
      let total = null;
      while (true) {
        let data;
        try {
          data = await fetchAffiliate(region, offset);
        } catch (e) {
          console.error("[Chaturbate afiliados]", region, e.message);
          complete = false;
          break;
        }
        const rooms = Array.isArray(data?.results) ? data.results : [];
        if (typeof data?.count === "number") total = data.count;
        addRooms(rooms);
        offset += AFFILIATE_PAGE;
        if (rooms.length < AFFILIATE_PAGE) break;
        if (total !== null && offset >= total) break;
        if (!needAll) break;
      }
    }
    const lista = [...vistos.values()].sort((a, b) => b.viewers - a.viewers);
    return { lista, complete };
  }

  // Lista masculina do site inteiro (https://chaturbate.com/male-cams/),
  // sem filtro de país na API (ela ignora country/region) — o país é
  // filtrado depois, pelo extra "genre" do catálogo, como no CAM4/Stripchat.
  //
  // Anti-429, na ordem do que mais importa:
  // 1. SEQUENCIAL, 1 página por vez, com 1s entre páginas. Lotes em
  //    paralelo (v1.4.0) estouravam o limite e voltavam 429 em todas
  //    as páginas — e o catálogo ficava vazio.
  // 2. SÓ O NECESSÁRIO: sem filtro/busca, 1-2 páginas bastam (a lista
  //    já vem ordenada por espectadores); com filtro/busca, varre tudo.
  // 3. Uma requisição em andamento é compartilhada: o Stremio pede o
  //    mesmo catálogo várias vezes seguidas, e cada pedido repetido
  //    era uma rajada nova na API.
  // 4. Parcial vale: se uma página der 429, para ali e devolve o que
  //    já tem, em vez de zerar o catálogo. Na próxima abertura, retoma
  //    de onde parou (cache.nextOffset) em vez de recomeçar do zero.
  // Agora é só o FALLBACK do feed de afiliados: só entra se o feed
  // voltar vazio (ex.: o wm expirar).
  async function listarRoomList(need = 200) {
    const needAll = !Number.isFinite(need);
    const now = Date.now();
    if (now - cache.t < CACHE_MS && cache.data.length &&
        (cache.complete || cache.data.length >= need)) return cache.data;
    if (now < rateLimitedUntil && cache.data.length) {
      console.log("[Chaturbate] em cooldown 429, devolvendo cache parcial:", cache.data.length);
      return cache.data;
    }
    {
      const fresh = now - cache.t >= CACHE_MS;
      // Cache fresco e incompleto: retoma de onde parou. Cache velho:
      // recomeça do zero, mas guarda o antigo como fallback.
      const previous = cache.data;
      const vistos = new Map();
      if (!fresh) for (const m of previous) vistos.set(m.username, m);
      const addRooms = rooms => {
        for (const r of rooms) {
          const m = mapRoom(r);
          if (!m.username || vistos.has(m.username)) continue;
          if (m.show && m.show !== "public") continue;
          vistos.set(m.username, m);
        }
      };
      const fetchPage = async offset => {
        const wait = MIN_LIST_INTERVAL_MS - (Date.now() - lastRoomListAt);
        if (wait > 0) await sleep(wait);
        lastRoomListAt = Date.now();
        return getJson(
          "https://chaturbate.com/api/ts/roomlist/room-list/?genders=m&limit=" + PAGE_SIZE +
          "&offset=" + offset + "&enable_recommendations=false"
        );
      };
      let total = null;
      let nextOffset = fresh ? 0 : (cache.nextOffset || 0);
      let complete = false;
      try {
        if (fresh || nextOffset === 0) {
          const first = await fetchPage(0);
          if (typeof first?.total_count === "number") total = first.total_count;
          addRooms(Array.isArray(first?.rooms) ? first.rooms : []);
          nextOffset = PAGE_SIZE;
        } else if (vistos.size) {
          // Retomando: total ainda não é conhecido aqui; usa o teto.
          total = 900;
        }
      } catch (e) {
        console.error("[Chaturbate catálogo]", e.message);
        if (e.status === 429) rateLimitedUntil = Date.now() + (e.retryAfterMs || 10000);
        if (vistos.size) {
          console.log("[Chaturbate] primeira página falhou, devolvendo cache parcial:", vistos.size);
          return [...vistos.values()].sort((a, b) => b.viewers - a.viewers);
        }
        if (previous.length) return previous;
        return [];
      }
      if (total === null) total = 900;
      const limit = Math.min(total, PAGE_SIZE * 12);
      while (nextOffset < limit) {
        if (!needAll && vistos.size >= need) break;
        let data;
        try {
          data = await fetchPage(nextOffset);
        } catch (e) {
          console.error("[Chaturbate catálogo]", e.message);
          if (e.status === 429) rateLimitedUntil = Date.now() + (e.retryAfterMs || 10000);
          break;
        }
        const rooms = Array.isArray(data?.rooms) ? data.rooms : [];
        addRooms(rooms);
        nextOffset += PAGE_SIZE;
        if (rooms.length < PAGE_SIZE) { complete = true; break; }
      }
      if (nextOffset >= limit) complete = true;
      const lista = [...vistos.values()].sort((a, b) => b.viewers - a.viewers);
      if (lista.length) {
        cache = { t: Date.now(), data: lista, complete, nextOffset };
      } else if (previous.length) {
        console.log("[Chaturbate] varredura vazia, mantendo cache anterior:", previous.length);
        return previous;
      }
      console.log("[Chaturbate]", lista.length, "câmeras de todos os países" + (complete ? "" : " (parcial)"));
      return lista;
    }
  }

  // Entrada do catálogo: afiliados primeiro (JSON confiável), room-list
  // só de fallback. Compartilha uma varredura em andamento entre os
  // pedidos repetidos do Stremio.
  async function listarOnline(need = 200) {
    const needAll = !Number.isFinite(need);
    const now = Date.now();
    if (inflightList) return inflightList;
    if (now - cache.t < CACHE_MS && cache.data.length &&
        (cache.complete || cache.data.length >= need)) return cache.data;
    if (now < rateLimitedUntil && cache.data.length) {
      console.log("[Chaturbate] em cooldown 429, devolvendo cache parcial:", cache.data.length);
      return cache.data;
    }
    inflightList = (async () => {
      const previous = cache.data;
      const aff = await listarAffiliate(needAll);
      if (aff.lista.length) {
        cache = { t: Date.now(), data: aff.lista, complete: aff.complete, nextOffset: 0 };
        console.log("[Chaturbate afiliados]", aff.lista.length, "câmeras de todos os países" + (aff.complete ? "" : " (parcial)"));
        return aff.lista;
      }
      console.log("[Chaturbate afiliados] vazio, tentando room-list");
      const lista = await listarRoomList(need);
      if (lista.length) return lista;
      if (previous.length) return previous;
      return [];
    })();
    try {
      return await inflightList;
    } finally {
      inflightList = null;
    }
  }

  async function catalog({ extra = {} }) {
    try {
      const filtro = extra?.genre ? genreFilter(extra.genre) : null;
      if (extra?.genre && !filtro) return { metas: [] };
      const busca = extra?.search ? String(extra.search).toLowerCase().trim() : "";
      const skip = Math.max(0, parseInt(extra?.skip, 10) || 0);
      const precisaTudo = !!(filtro || busca);
      let usuarios = await listarOnline(precisaTudo ? Infinity : skip + 100);
      if (filtro) {
        usuarios = filtro.type === "country"
          ? usuarios.filter(u => u.countryCode === filtro.code)
          : usuarios.filter(u => !u.countryCode);
      }
      if (busca) usuarios = usuarios.filter(u => u.username.toLowerCase().includes(busca));
      const metas = usuarios.slice(skip, skip + 100).map(u => {
        const descParts = [];
        if (u.country) descParts.push(u.country);
        if (u.viewers > 0) descParts.push(u.viewers + " espectadores");
        if (u.subject) descParts.push(u.subject);
        const img = thumb(u.username, u.img);
        return {
          id: PREFIX + u.username, type: "tv", name: u.username,
          poster: img, background: img, posterShape: "landscape",
          description: descParts.join(" · ")
        };
      });
      return { metas };
    } catch (e) {
      console.error("[Chaturbate catálogo]", e.message);
      return { metas: [] };
    }
  }

  // Nomes de idiomas em pt-BR. O feed traz `spoken_languages` como
  // nome ("español") ou código ("es") — código de 2 letras vira nome.
  const langNames = new Intl.DisplayNames(["pt-BR"], { type: "language" });
  // O feed traz o nome do idioma no idioma dele ("español") — traduz
  // os mais comuns para pt-BR; o resto vai como está, capitalizado.
  const LANG_NAME_MAP = {
    "español": "Espanhol", "english": "Inglês", "português": "Português", "portugués": "Português",
    "français": "Francês", "francês": "Francês", "deutsch": "Alemão", "italiano": "Italiano",
    "русский": "Russo", "中文": "Chinês", "日本語": "Japonês", "한국어": "Coreano",
    "nederlands": "Holandês", "svenska": "Sueco", "suomi": "Finlandês", "dansk": "Dinamarquês",
    "norsk": "Norueguês", "polski": "Polonês", "čeština": "Tcheco", "magyar": "Húngaro",
    "română": "Romeno", "български": "Búlgaro", "українська": "Ucraniano", "العربية": "Árabe",
    "हिन्दी": "Hindi", "tagalog": "Tagalo", "türkçe": "Turco", "ελληνικά": "Grego"
  };
  function nomeIdioma(code) {
    if (typeof code !== "string" || !code.trim()) return null;
    const c = code.trim();
    if (LANG_NAME_MAP[c.toLowerCase()]) return LANG_NAME_MAP[c.toLowerCase()];
    let nome = null;
    if (/^[a-z]{2}$/i.test(c)) {
      try { nome = langNames.of(c.toLowerCase()); } catch { nome = c.toUpperCase(); }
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
  // Segundos online -> "8h12" / "45 min".
  function tempoOnlineSegundos(seg) {
    const s = Number(seg);
    if (!Number.isFinite(s) || s <= 0) return null;
    const m = Math.floor(s / 60);
    if (m < 60) return m + " min";
    return Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0");
  }
  // Descrição da tela de detalhes: país, espectadores e a bio do
  // modelo (idade, seguidores, idiomas, tempo online, tags, título).
  // A bio detalhada da página do Chaturbate (nome real, tipo de corpo
  // etc.) não vem em nenhuma API pública que o addon possa chamar —
  // o que dá para mostrar é o resumo do perfil do feed + da sala.
  // Status da sala (quando não é pública): Offline, Privado, Ticket
  // Show, Show em grupo, Oculta.
  const ROOM_STATUS = { offline: "Offline", private: "Privado", ticket: "Ticket Show", group: "Show em grupo", hidden: "Oculta" };
  function descricaoBio(modelo, ctx) {
    const linhas = [];
    const linha1 = [];
    if (modelo?.country) linha1.push(modelo.country);
    const viewers = modelo?.viewers || Number(ctx?.num_viewers) || 0;
    if (viewers > 0) linha1.push(viewers.toLocaleString("pt-BR") + " espectadores");
    if (modelo?.isHd) linha1.push("HD");
    if (!modelo && ctx?.room_status && ROOM_STATUS[ctx.room_status]) linha1.push(ROOM_STATUS[ctx.room_status]);
    if (linha1.length) linhas.push(linha1.join(" · "));
    const linha2 = [];
    const age = modelo?.age || (ctx?.age ? Number(ctx.age) : null);
    if (age) linha2.push("Idade: " + age);
    if (modelo?.followers) linha2.push("Seguidores: " + modelo.followers.toLocaleString("pt-BR"));
    const idiomas = idiomasTexto(modelo?.languages);
    if (idiomas) linha2.push("Idiomas: " + idiomas);
    if (linha2.length) linhas.push(linha2.join(" · "));
    const partes3 = [];
    const tempo = tempoOnlineSegundos(modelo?.secondsOnline);
    if (tempo) partes3.push("Online há " + tempo);
    if (modelo?.tags?.length) partes3.push("Tags: " + modelo.tags.slice(0, 8).map(t => "#" + t).join(" "));
    if (partes3.length) linhas.push(partes3.join(" · "));
    if (modelo?.displayName && modelo.displayName.toLowerCase() !== modelo.username.toLowerCase()) {
      // display_name às vezes é um link (ex.: fansly) em vez de nome.
      if (!/^https?:\/\//i.test(modelo.displayName.trim())) linhas.push("Exibido como: " + modelo.displayName);
    }
    const titulo = modelo?.subject || ctx?.room_title || "";
    if (titulo) linhas.push(titulo);
    return linhas.length ? linhas.join("\n") : "Transmissão ao vivo";
  }
  // e testa o addon até 2 vezes por play. Sem cache, cada play batia
  // 2-4 vezes no chatvideocontext — e cada batida a mais no endpoint
  // que o Cloudflare já bloqueia por colo só piora o bloqueio.
  // O token do HLS vale por um tempo, então reutilizar o URL que já
  // veio é seguro dentro desses 5 min.
  const streamCache = new Map();
  const STREAM_CACHE_MS = 300000;
  // Stream do Chaturbate: SÓ o endpoint do Duckurbate. O direto
  // (chatvideocontext) foi retirado do stream em 2026-12-05 a pedido
  // do Dudu: no Termux dele ele falha sempre (colo GIG) e as 8
  // tentativas só atrasavam o play; o endpoint deles responde
  // rápido. Só se usa o `directUrl` (HLS mmcdn com token) — a
  // variante via proxy próprio deles não tocou no celular do Dudu,
  // então nem é oferecida. O addon NÃO usa o link de afiliado deles
  // (só Room/externalUrl) e NÃO gera comissão: só lê a URL de
  // stream. A meta continua tentando só o direto (sem fallback),
  // porque o catálogo já deixa a sala em cache e a meta quase nunca
  // precisa da API.
  async function streamViaDuckurbate(usuario) {
    const url = "https://duckurbate.xyz/guys/stream/" +
      encodeURIComponent("Duckurbate Guys") + "/" +
      encodeURIComponent(PREFIX + usuario) + ".json";
    const data = await getJson(url, { attempts: 2, retry429: false, referer: "https://duckurbate.xyz/" });
    const direct = data?.directUrl;
    if (typeof direct !== "string" || !direct.startsWith("http")) throw new Error("Duckurbate: sem stream");
    console.log("[Chaturbate stream] Duckurbate OK:", usuario);
    return [{ name: "Chaturbate", title: "Ao vivo • HLS", url: direct }];
  }

  function chatVideoContextDirect(usuario) {
    // Referer = a sala, como os outros clientes fazem: o endpoint
    // espera a origem da sala, não a listagem.
    return getJson(
      "https://chaturbate.com/api/chatvideocontext/" + encodeURIComponent(usuario) + "/",
      { attempts: 8, retry429: true, referer: "https://chaturbate.com/" + encodeURIComponent(usuario) + "/" }
    );
  }

  function withHints(streams) {
    return streams.map(s => ({
      ...s,
      behaviorHints: { notWebReady: false, bingeGroup: "chaturbate-live" }
    }));
  }

  async function meta({ id }) {
    if (typeof id !== "string" || !id.startsWith(PREFIX)) return { meta: null };
    const usuario = id.slice(PREFIX.length);
    let modelo = cache.data.find(m => m.username.toLowerCase() === usuario.toLowerCase());
    // Favorito aberto após reiniciar o servidor: a lista ainda não
    // foi carregada — busca antes de desistir da bio.
    if (!modelo) {
      try {
        const lista = await listarOnline(200);
        modelo = lista.find(m => m.username.toLowerCase() === usuario.toLowerCase()) || null;
      } catch (e) {
        console.error("[Chaturbate meta]", e.message);
      }
    }
    let ctx = null;
    if (!modelo) {
      // Sem passar pela lista inteira: o contexto da sala já traz título
      // e espectadores, e a miniatura segue o padrão thumb.live.mmcdn.com.
      // Meta usa só o direto (sem fallback): se falhar, fica a meta mínima.
      try {
        ctx = await chatVideoContextDirect(usuario);
        if (typeof ctx?.hls_source === "string" && ctx.hls_source.startsWith("http")) {
          streamCache.set(usuario.toLowerCase(), {
            streams: [{ name: "Chaturbate", title: "Ao vivo • HLS", url: ctx.hls_source }],
            t: Date.now()
          });
        }
      } catch (e) {
        // mantém a meta mínima com a miniatura padrão
      }
    }
    const img = thumb(usuario, modelo?.img);
    return {
      meta: {
        id, type: "tv", name: usuario, poster: img, background: img,
        posterShape: "landscape", description: descricaoBio(modelo, ctx),
        behaviorHints: { isLive: true }
      },
      cacheMaxAge: 0
    };
  }

  async function stream({ id }) {
    if (typeof id !== "string" || !id.startsWith(PREFIX)) return { streams: [] };
    const usuario = id.slice(PREFIX.length);
    const cached = streamCache.get(usuario.toLowerCase());
    if (cached && Date.now() - cached.t < STREAM_CACHE_MS) {
      return { streams: withHints(cached.streams) };
    }
    let streams;
    try {
      streams = await streamViaDuckurbate(usuario);
    } catch (e) {
      console.error("[Chaturbate stream]", usuario, e.message);
      return { streams: [] };
    }
    streamCache.set(usuario.toLowerCase(), { streams, t: Date.now() });
    return { streams: withHints(streams) };
  }

  return { catalog, meta, stream, router, genreOptions: GENRE_OPTIONS, countries: COUNTRIES, genreFilter };
};
