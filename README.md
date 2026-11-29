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
  assets/        Imagem do mapa em arquivo único (map.jxl)
  tiles/         Tiles do mapa em {z}/{x}/{y}.jpg
```

## Rodando localmente

Não há etapa de build. Sirva a raiz do projeto com qualquer servidor estático e abra a página em `src/`:

```sh
python3 -m http.server 8000
```

Depois acesse <http://localhost:8000/src/>.
