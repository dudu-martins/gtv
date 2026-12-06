<div align="center">

# 📺 G-TV

### Três catálogos. Uma experiência.

Câmeras masculinas no Nuvio e no Stremio.

CAM4 (todos os países) · Stripchat (todos os países) · Chaturbate (todos os países)

</div>

---

## ✨ Sobre o projeto

O G-TV reúne as implementações dos addons NuvioCam4 e StripNuvio em um único addon, mais o Chaturbate, mantendo os catálogos separados e a lógica de reprodução de cada plataforma.

O objetivo é oferecer uma experiência simples: encontrar uma câmera, abrir seus detalhes e assistir à transmissão.

> 🔞 Projeto destinado exclusivamente a maiores de 18 anos. Os serviços de origem podem apresentar conteúdo sexual explícito.

## 🎯 Recursos

- 📂 Três catálogos independentes: CAM4, Stripchat e Chaturbate.
- 🌍 CAM4 com câmeras masculinas de todo o site (https://cam4.com/male/), com filtro por país no seletor Gênero do Stremio: 235 países, na ordem do site.
- 🌍 Stripchat com câmeras masculinas de todo o site (https://stripchat.com/men/), com filtro por país no seletor Gênero do Stremio: 86 países, mais as regiões Caribenho e Centro-americano e a opção Indefinido (modelos sem país informado).
- 🌍 Chaturbate com câmeras masculinas de todo o site (https://chaturbate.com/male-cams/), com filtro por país no seletor Gênero do Stremio: 53 países, mais a opção Indefinido (modelos sem país informado).
- 🔎 Busca por nome dentro de cada catálogo.
- 📄 Paginação dos resultados.
- 👤 Bio do modelo na tela de detalhes (descrição da meta): idade, idiomas, país, seguidores/favoritos, interesses, atividades e mais — no CAM4 (da própria listagem), no Stripchat (do perfil `/cam`, com fallback por username e, se o `/cam` der 403, pela página pública do perfil) e no Chaturbate (do feed de afiliados + da sala). A bio detalhada da página do Chaturbate (nome real, tipo de corpo etc.) não vem em nenhuma API pública, então lá aparece o resumo do perfil.
- 🖼️ Miniaturas das câmeras utilizadas também como imagens de fundo.
- 📺 Conteúdo organizado no tipo `tv`.
- 🎨 Ícone personalizável pelo arquivo `logo.png`.

A seleção por país utiliza os dados de país informados pelas APIs de origem. Ela pode não corresponder exatamente às categorias exibidas nos respectivos sites. Sem selecionar um país no Gênero, os catálogos mostram todos os países. No Stripchat, a API só expõe os modelos mais bem ranqueados (cerca de 1.120) e muitos modelos não informam país, então o filtro por país mostra menos câmeras do que o contador do site; esses modelos sem país aparecem na opção Indefinido do Gênero. As regiões Caribenho e Centro-americano agrupam os países daquelas regiões. No Chaturbate, cerca de 1/3 das salas não informa país (272 de 939 na varredura de 2026-12-05) e aparece em Indefinido; o catálogo do Chaturbate usa o feed público de afiliados, porque a API room-list devolve HTML/302 em cerca de metade das requisições; o room-list continua como fallback.

## 🗂️ Catálogos

| Catálogo | Conteúdo |
|---|---|
| CAM4 | Câmeras masculinas de todos os países na listagem do CAM4, com filtro por país no Gênero. |
| Stripchat | Câmeras masculinas de todos os países na listagem do Stripchat, com filtro por país no Gênero. |
| Chaturbate | Câmeras masculinas de todos os países na listagem do Chaturbate, com filtro por país no Gênero. |

Os nomes e as imagens são obtidos dos serviços de origem e podem mudar conforme a disponibilidade das transmissões.

## ⚙️ Como funciona

O G-TV utiliza o protocolo de addons do Stremio para fornecer três recursos:

| Recurso | Função |
|---|---|
| `catalog` | Lista as câmeras de cada catálogo. |
| `meta` | Fornece nome, imagens e informações da câmera. |
| `stream` | Disponibiliza as opções de reprodução. |

### CAM4

A implementação consulta a listagem masculina de todo o site, sem filtro de país, e obtém a URL de reprodução pelo endpoint de informações da transmissão.

O filtro por país é o extra `genre` do catálogo: o Stremio mostra os 235 países do site no seletor Gênero, e o addon filtra a listagem pelo país escolhido. A descrição de cada câmera começa com o nome do país.

As miniaturas são disponibilizadas por uma rota de imagem do próprio addon.

### Stripchat

A implementação consulta a listagem masculina de todo o site, sem filtro de país.

O filtro por país é o extra `genre` do catálogo: o Stremio mostra os 86 países do filtro do site no seletor Gênero, mais Caribenho, Centro-americano e Indefinido, e o addon filtra a listagem pelo país escolhido. A descrição de cada câmera começa com o nome do país.

A reprodução utiliza o proxy de playlists e o tratamento MOUFLON herdados do StripNuvio. Os detalhes da câmera priorizam a imagem já conhecida pelo catálogo, mantendo a mesma imagem na miniatura e no background.

### Chaturbate

A implementação consulta a listagem masculina de todo o site pelo feed público de afiliados (`/api/public/affiliates/onlinerooms/`, por região, 500 por página, ~6.000 salas no total, ~940 homens), sem filtro de gênero na API — filtra-se `gender === "m"` localmente — e filtra localmente pelo país informado na sala. O room-list (`/api/ts/roomlist/room-list/`) continua como fallback, se o feed voltar vazio: ele devolve HTML/302 em cerca de metade das requisições, aleatório por colo do Cloudflare, e no Termux caía sempre no colo ruim.

O filtro por país é o extra `genre` do catálogo: o Stremio mostra os 53 países do filtro do site no seletor Gênero, mais Indefinido, e o addon filtra a listagem pelo país escolhido. A descrição de cada câmera começa com o nome do país.

A reprodução do Chaturbate usa SÓ o endpoint público do Duckurbate (`duckurbate.xyz/guys/stream/Duckurbate Guys/chaturbate:{usuario}.json`): o addon lê só o `directUrl` (HLS LLHLS mmcdn com token) e devolve uma única opção de stream. A variante via proxy próprio deles não tocou no celular do Dudu e nem é oferecida; o link de afiliado deles não é usado. O `chatvideocontext` direto saiu do stream na v1.4.7 — no Termux do Dudu ele falha sempre (colo GIG) e as 8 tentativas só atrasavam o play. A meta continua tentando só o direto, sem fallback, e o cache do HLS por sala é de 5 min. As miniaturas são as imagens diretas do Chaturbate (`thumb.live.mmcdn.com`).

## 📁 Estrutura do projeto

```text
G-TV/
├── index.js
├── cam4.js
├── cam4-countries.js
├── stripchat.js
├── stripchat-countries.js
├── package.json
├── package-lock.json
├── test.js
└── logo.png
```

| Arquivo | Descrição |
|---|---|
| `index.js` | Servidor, manifesto unificado e encaminhamento das requisições. |
| `cam4.js` | Catálogo, metadados, reprodução e imagens do CAM4. |
| `cam4-countries.js` | Os 235 países do filtro do CAM4, com código ISO e nome em pt-BR. |
| `stripchat.js` | Catálogo, metadados, imagens e proxy de reprodução do Stripchat. |
| `stripchat-countries.js` | Os 86 países do filtro do Stripchat, com código ISO e nome em pt-BR. |
| `chaturbate.js` | Catálogo, metadados e reprodução do Chaturbate. |
| `chaturbate-countries.js` | Os 53 países do filtro do Chaturbate, com código ISO e nome em pt-BR, mais Indefinido. |
| `package.json` | Dependências e comandos do projeto. |
| `package-lock.json` | Registro das versões das dependências instaladas. |
| `test.js` | Testes locais com respostas simuladas. |
| `logo.png` | Ícone do addon, adicionado separadamente. |

O `logo.png` é opcional para iniciar o servidor. Enquanto ele não existir, o ícone personalizado ficará indisponível. O `test.js` é necessário somente para executar os testes incluídos no projeto.

## 🚀 Executar localmente

### Requisitos

- Node.js 22 ou superior.
- npm.
- Acesso à internet para consultar os serviços de origem.

### Instalar as dependências

Na pasta do projeto:

```bash
npm install
```

### Verificar a sintaxe

```bash
npm run check
```

### Executar os testes

Se o arquivo `test.js` estiver presente:

```bash
npm test
```

Os testes usam respostas simuladas. Eles não comprovam a disponibilidade atual das APIs nem substituem um teste real de reprodução.

### Iniciar no próprio dispositivo

```bash
PUBLIC_URL="http://127.0.0.1:7000" PORT=7000 npm start
```

Manifesto local:

```text
http://127.0.0.1:7000/manifest.json
```

Esse endereço é destinado ao teste no mesmo dispositivo em que o servidor está sendo executado. O comando acima pode ser utilizado no Termux.

## 🔧 Configuração

| Variável | Função |
|---|---|
| `PUBLIC_URL` | Endereço base pelo qual o cliente acessará o addon. |
| `PORT` | Porta do servidor. O padrão local é `7000`. |

### Atenção ao endereço

`PUBLIC_URL` precisa ser acessível pelo dispositivo que executa o Nuvio ou o Stremio.

Para acessar o servidor a partir de outro dispositivo na mesma rede, use o endereço de rede do aparelho que executa o G-TV:

```bash
PUBLIC_URL="http://IP-DO-SERVIDOR:7000" PORT=7000 npm start
```

Substitua `IP-DO-SERVIDOR` pelo IP real.

Não acrescente `/manifest.json` ao valor de `PUBLIC_URL`. Esse caminho é utilizado apenas no endereço de instalação do addon.

Reinicie o servidor após mudar sua configuração.

## 🧩 Adicionar ao cliente

Na opção de instalar addon por URL do Nuvio ou do Stremio, informe o endereço base do servidor seguido de `/manifest.json`.

Exemplo para uso no mesmo dispositivo:

```text
http://127.0.0.1:7000/manifest.json
```

O servidor precisa permanecer em execução e acessível durante o uso. Ao testar uma nova instalação, evite confundi-la com outra versão do G-TV já adicionada ao cliente.

## 🎨 Ícone personalizado

Para definir o ícone:

1. Prepare uma imagem PNG, preferencialmente quadrada.
2. Salve com o nome exato `logo.png`.
3. Coloque o arquivo na mesma pasta de `index.js`.

O manifesto já aponta para `/logo.png`.

## 🛠️ Diagnóstico

### As câmeras aparecem, mas as imagens não

Confira se `PUBLIC_URL` aponta para o servidor correto e se a URL de uma imagem abre no navegador.

### As miniaturas aparecem, mas o background não

Confira a resposta de metadados da câmera e verifique se os campos `poster` e `background` apontam para a mesma imagem. A versão atual prioriza o preview já obtido pelo catálogo do Stripchat.

### O vídeo não inicia

Consulte os logs do terminal, confira o endereço público anunciado pelo addon e verifique se a câmera continua disponível na plataforma de origem.

### Alterei o código, mas nada mudou

Reinicie o processo do servidor. Se necessário, atualize ou reabra o addon no cliente para evitar o uso de respostas anteriores.

## ⚠️ Limitações

- A disponibilidade das câmeras depende das plataformas de origem.
- APIs, CDNs e formatos de playlist podem mudar sem aviso.
- A listagem tem limites de coleta e pode não incluir todas as câmeras disponíveis.
- O comportamento de imagens e reprodução pode variar entre clientes e dispositivos.
- O addon não concede acesso a transmissões privadas, pagas ou restritas.
- O G-TV não hospeda as transmissões de origem, mas pode intermediar requisições de imagens e playlists.
- A exposição pública do servidor exige atenção a segurança, limites de uso e consumo de recursos.

## 🤝 Autoria e colaboração

### Dudu Martins

Idealização do G-TV, definição dos requisitos, fornecimento das implementações NuvioCam4 e StripNuvio, testes em dispositivos reais e validação dos ajustes.

### Perplexity — assistência de IA

Participação na integração dos dois addons, organização dos provedores, elaboração de código e documentação, além de apoio no diagnóstico e na correção dos problemas encontrados durante os testes.

### Marcos — assistência de IA (Muse)

Colaboração a partir da v1.1.0: catálogos globais com filtro de país, Chaturbate, bio dos modelos nos três catálogos, porte para Cloudflare Workers, testes ao vivo e apoio no diagnóstico e na correção dos problemas encontrados durante os testes.

Os commits com participação do Marcos trazem o trailer `Co-authored-by: Marcos Magnus Martins <365394215+marcos-magnus@users.noreply.github.com>`.

O projeto foi desenvolvido de forma iterativa, com os testes e o feedback de Dudu Martins orientando os ajustes.

## 📌 Aviso

Projeto independente, sem afiliação oficial com CAM4, Stripchat, Chaturbate, Nuvio ou Stremio.

As marcas e os conteúdos pertencem aos respectivos titulares. Utilize o addon respeitando a legislação aplicável e os termos das plataformas envolvidas.

---

<div align="center">

📺 G-TV · CAM4 + Stripchat + Chaturbate

</div>
