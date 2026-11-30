# Snapmatic

> **Aviso:** este é um projeto onde são compartilhadas imagens do Grand Theft Auto VI, para publicar localizações do mapa e compartilhá-las entre jogadores do game.

Projeto de fãs, não oficial. Não tem vínculo com a Rockstar Games nem com a Take-Two Interactive. Grand Theft Auto, seus nomes, marcas e imagens pertencem aos respectivos donos.

## Como funciona

A página abre um mapa interativo do jogo com [Leaflet](https://leafletjs.com/), montado a partir de uma pirâmide de tiles de 256 px. Sobre esse mapa, jogadores publicam imagens ligadas a localizações e as compartilham entre si.

Níveis de zoom do mapa:

| Zoom  | Origem                                        |
| ----- | --------------------------------------------- |
| 0 a 5 | Tiles originais                               |
| 6 e 7 | Ampliados por IA a partir do zoom 5           |
| 8     | Zoom 7 esticado pelo navegador (sem tiles)    |

## Estrutura

```
public/
  script.js      Configuração do mapa Leaflet
  style.css      Estilos da página
  logo.png       Logo do projeto
  favicon.png    Ícone da página
src/
  index.html     Página do mapa
  assets/        Imagem do mapa em arquivo único (map.jxl) e posições dos pins (um .js por camada)
  tiles/         Tiles do mapa em {z}/{x}/{y}.jpg
```

## Pins

A barra vertical no canto superior esquerdo do mapa abre o perfil, amplia, reduz e liga ou desliga cada camada de pins. Clicar em um pin marca o local como encontrado (clicar de novo desmarca) e o perfil mostra o progresso por camada, salvo no `localStorage` do navegador. Os ícones são do [Phosphor](https://phosphoricons.com/), carregados por CDN como o Leaflet.

Cada camada tem um arquivo em `src/assets/` (`cards.js` para as cartas colecionáveis, `meditation.js` para os pontos de meditação, `magazines.js` para revistas, livros e quadrinhos, `underwater.js` para as descobertas subaquáticas) que define uma lista de posições:

```js
const MEDITATION = [
  {"name": "Nome do local", "lat": -547.875, "lon": 301.438},
];
```

`lat` e `lon` são as coordenadas do próprio Leaflet neste mapa, as mesmas que um clique devolve em `latlng`: `lon` vai de 0 a 531,25 (oeste a leste) e `lat` de −687,5 a 0 (sul a norte). Para converter coordenadas do jogo (`X`, `Y`): `lon = (X + 12000) / 32` e `lat = (Y − 12000) / 32`.

As camadas começam desligadas. Os arquivos de posições entram por `<script>` em `src/index.html`, antes do `script.js`, então a página funciona tanto servida quanto aberta direto do arquivo.

As posições de todas as camadas vêm do [GTA6 Maps](https://gta6-maps.net/), que monta seu mapa sobre os dados e tiles do [gtadb.org](https://gtadb.org/) e colaboradores (CC BY 4.0).

## Rodando localmente

Não há etapa de build. Sirva a raiz do projeto com qualquer servidor estático e abra a página em `src/`:

```sh
python3 -m http.server 8000
```

Depois acesse <http://localhost:8000/src/>.
