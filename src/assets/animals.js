// Hunting spot and unique animal positions, in this map's Leaflet coordinates (see the README).
// Source: gta6-maps.net. `description` says where exactly the item lies, translated to Portuguese
// from gta.wiki, PowerPyx and other guides; an item none of them places for sure keeps the region of
// the map it lies in, from gta6-maps.net.
const ANIMALS = [
  {"name": "Albino Alligator", "lat": -394.062, "lon": 245.438, "description": "Região: Vice City."},
  {"name": "Albino Alligator", "lat": -253.719, "lon": 218.031, "description": "Ponto de spawn do jacaré albino."},
  {"name": "Albino Gators", "lat": -435.406, "lon": 214.5, "description": "Bom para cervos, javalis e jacarés albinos (valem até $3,650)."},
  {"name": "Big Pine Hunting Spot", "lat": -430.0, "lon": 218.531, "description": "Uma revista de caça disse que este é um bom lugar para achar ursos-negros."},
  {"name": "Bobcat Key Hunting Spot", "lat": -442.344, "lon": 181.062, "description": "Uma revista de caça disse que este é um bom lugar para achar linces de Leonida."},
  {"name": "Gellhorn Hunting Spot", "lat": -324.125, "lon": 196.25, "description": "Uma revista de caça marca este lugar como bom para javalis, perus selvagens brancos, panteras de Leonida e raposas-negras. Arma recomendada: rifle Shrewsbury SM-69."},
  {"name": "Grassrivers Hunting Spot", "lat": -458.031, "lon": 244.031, "description": "Uma revista de caça disse que este é um bom lugar para achar panteras de Leonida."},
  {"name": "Grayson Hunting Spot", "lat": -175.906, "lon": 208.281, "description": "Bom lugar para achar ursos-negros e javalis."},
  {"name": "Karkinos (Giant Crab)", "lat": -517.719, "lon": 235.812, "description": "Região: Leonida Keys."},
  {"name": "Legendary Deer", "lat": -142.125, "lon": 225.875, "description": "Região: Port Gellhorn."},
  {"name": "Moreau Hunting Spot", "lat": -129.156, "lon": 255.281, "description": "Bom lugar para achar ursos-negros e raposas-negras."},
  {"name": "Mutant American Crocodile", "lat": -493.406, "lon": 314.688, "description": "Vive no tanque de resfriamento da usina."},
  {"name": "Mutated American Crocodile", "lat": -533.5, "lon": 272.531, "description": "Região: Leonida Keys."},
  {"name": "Mutated American Crocodiles", "lat": -495.656, "lon": 265.375, "description": "Região: Leonida Keys."},
  {"name": "Mutated American Herring Gull", "lat": -499.938, "lon": 314.406, "description": "Região: Leonida Keys."},
  {"name": "Northern Albino Raccoon", "lat": -253.688, "lon": 215.906, "description": "Região: Port Gellhorn."},
  {"name": "Pelican Valley Hunting Spot", "lat": -532.719, "lon": 271.656, "description": "Uma revista de caça disse que este é um bom lugar para achar jacarés-americanos e raposas-negras."},
  {"name": "Tiger in a Cage", "lat": -455.594, "lon": 366.312, "description": "Acerte a cabeça do tigre na jaula e mande mensagem para o Bret Vogel buscar."},
  {"name": "Unique Bear (tranquilized)", "lat": -490.219, "lon": 283.594, "description": "Um urso único com uma corda no pescoço e um dardo tranquilizante nas costas anda por esta área. Cace e venda."},
  {"name": "Unique Crocodile", "lat": -526.5, "lon": 252.5, "description": "Um crocodilo único enorme anda por aqui: vendê-lo ao Bret Vogel dá uma conquista (vale ~$30,000)."},
  {"name": "Unique Rabbit (soot-spotted cottontail)", "lat": -225.406, "lon": 109.812, "description": "Região: Port Gellhorn."},
];
