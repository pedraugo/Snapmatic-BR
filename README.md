<p align="center">
  <img src="public/logo.png" alt="Ícone do Snapmatic" width="160" />
</p>

<h1 align="center">Snapmatic BR</h1>

Mapa interativo de GTA 6 em português: encontre colecionáveis, compartilhe locais de Leonida e acompanhe seus troféus e seu progresso.

O Snapmatic BR é um mapa interativo de GTA 6 feito por fãs, em português do Brasil. Mostra Leonida com camadas de colecionáveis: cartas, pontos de meditação, revistas, descobertas subaquáticas, tesouros de Kenton, animais, rampas de salto, meteoritos e flamingos de cocaína. Marque o que já encontrou, acompanhe os 55 troféus, compartilhe locais por link e leia as notas de atualização da Rockstar em português.

Não precisa de login.

Projeto não oficial.

## Como funciona

A página abre um mapa interativo do jogo com [Leaflet](https://leafletjs.com/), montado a partir de uma pirâmide de tiles de 256 px. Sobre esse mapa, jogadores publicam imagens ligadas a localizações e as compartilham entre si.

Níveis de zoom do mapa:

| Zoom  | Origem                                     |
| ----- | ------------------------------------------ |
| 0 a 5 | Tiles originais                            |
| 6 e 7 | Ampliados por IA a partir do zoom 5        |
| 8     | Zoom 7 esticado pelo navegador (sem tiles) |

## Estrutura

```
.github/workflows/
  deploy.yml     Roda os testes e, se todos passarem, publica o site no GitHub Pages
public/
  script.js      Configuração do mapa Leaflet
  style.css      Estilos da página
  logo.png       Logo do projeto, também o ícone de 512 px do manifest
  favicon.png    Ícone da página
  og*.jpg        Imagens de compartilhamento (Open Graph e Twitter Card), 1200 × 630, uma por página
  icon-*.png     Ícones do app instalado (192 px e 512 px maskable)
  apple-touch-icon.png  Ícone da tela inicial do iOS
scripts/
  build.sh       Monta em dist/ o site publicado
  pages.json     Título, cabeçalho (h1), descrição e imagem de compartilhamento de cada página
  pages.mjs      Escreve share.html, trophies.html e profile.html em dist/, cada uma com seu preview
  og.py          Desenha a imagem de compartilhamento de cada página (precisa do Chrome)
  tiles.py       Converte os tiles PNG de src/tiles/ em JPG (precisa do sips, do macOS)
  cards.py       Converte as fotos JPG das cartas em src/cards/ para WebP comprimido (precisa do cwebp)
  news.py        Avisa se saíram patch notes da Rockstar que src/assets/news.js ainda não tem
  map.py         Escreve src/assets/map.js com os locais e endereços do gtadb.org (CC BY 4.0)
tests/
  browser.mjs    Abre o site no Chrome headless para os testes (precisa do Chrome)
  *.test.mjs     Testes de cada parte do site, rodados com `npm test`; não vão para dist/
src/
  index.html     Página do mapa
  manifest.json  Nome, cores e ícones do app instalado
  robots.txt     Regras para crawlers
  sitemap.xml    Sitemap; o build acrescenta em cada endereço o <lastmod>, a data do último commit
  llms.txt       Resumo do site para modelos de linguagem
  CNAME          Domínio do site (snapmatic.com.br)
  assets/        Imagem do mapa em arquivo único (map.jxl), posições dos pins (um .js por camada) e lista de troféus
                 cards.js traz também o valor de cada carta na loja de penhores, onde algum guia o informa,
                 e cita em `image` a foto de cada carta
  cards/         Fotos das cartas em WebP (do guia do game8.co)
  tiles/         Tiles do mapa em {z}/{x}/{y}.jpg
```
