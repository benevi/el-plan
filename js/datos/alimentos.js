// Ingredientes del recetario (docs/nutricion.md, C-NUT-DATOS). Valores por 100 g de parte comestible, en crudo
// salvo que el nombre diga otra cosa (cocido, en lata, escurrido).
//
// Fuentes: BEDCA (Base de Datos Española de Composición de Alimentos, AESAN) y las tablas de composición de
// Moreiras y otros (Ed. Pirámide), redondeadas; para lo que no está en ellas (tempeh, edamame, skyr, bebidas
// vegetales, tortillas de maíz…), USDA FoodData Central (SR Legacy / Foundation; los mejillones cocidos, de USDA «mussel, blue, cooked, moist heat»). Los hidratos son los
// disponibles (sin la fibra), como en el etiquetado europeo, así que kcal ≈ 4·P + 4·H + 9·G + 2·fibra
// (tests/nutricion/datos.test.mjs lo comprueba con margen para atrapar erratas).
//
// Cada fila: [id, nombre, kcal, proteína, hidratos, grasa, fibra, sección, compra, extra]
// - sección de la lista de la compra: fruteria, carniceria, pescaderia, refrigerados (charcutería y quesos),
//   lacteos (lácteos y huevos), panaderia, despensa, congelados, basicos (sal, especias: sin cantidad).
// - compra: 'ud:150' pieza de ~150 g (se compran piezas), 'paq:500' paquete, lata o bote de 500 g,
//   'g:50' a granel redondeado a 50 g, 'ml:1000' brick o botella de 1 L, 'bas' básico de despensa.
// - extra: al (alérgenos, los 14 de la UE con los códigos de ALERGENOS), o (origen: 'v' vegetal por defecto,
//   'l' lácteo, 'h' huevo, 'c' carne, 'p' pescado, 'm' marisco, 'a' otro animal como la miel), gr (grupo para las
//   frecuencias: legumbre, pescado-blanco, pescado-azul, marisco, ave, carne-roja, procesada, huevo, queso, soja,
//   seitan, fruta, verdura…), fam (familia de la proteína: «pollo» para pechuga y muslo), lac (lleva lactosa),
//   ent (se usa en unidades enteras: huevos, tortillas), noEmb (no se programa en el embarazo ni la lactancia:
//   curados, ahumados, pescado grande por el mercurio y quesos de corteza enmohecida; C-NUT-SEG-5), sal (muy salado:
//   curados, ahumados y salsas de soja; fuera con hipertensión, C-NUT-SEG-7), revisar (producto comercial cuya
//   receta cambia según la marca: se marcan sus alérgenos posibles y la pantalla pide mirar la etiqueta, C-NUT-ALER-4),
//   udn (nombre de la unidad de compra). `fam` agrupa también las variantes de un mismo alimento (pasta, pasta integral
//   y sin gluten; leches; yogures…): «No lo quiero» quita todas (C-NUT-VAR-5). casa (C-NUT-COMPRA-3): 1, lo que
//   seguro que hay en casa (harina, miel, pan rallado); 2, lo de despensa que dura (aceite, arroz, pasta, avena,
//   legumbres secas, tomate triturado, cacao) y va a «Seguro que lo tienes en casa» si la semana usa poco.
//   moda (C-NUT-REC-4): ingrediente «de moda» poco habitual en una casa española (hummus, quinoa, tofu, tempeh,
//   seitán, edamame, skyr, kéfir, bebida y yogur de soja, chía, tahini, crema de cacahuete, tortitas de arroz,
//   harina de garbanzo). Una receta que lo lleve tal cual está escrita no sale con «como de todo» ni en la dieta
//   vegetariana; en la vegana, solo como recurso para la proteína. Un cambio de ingrediente (leche por bebida de soja
//   con alergia a la leche o en la dieta vegana) no cuenta: es el sustituto que toca.

import { ALERGENOS } from './constantes.js';
export { ALERGENOS };

export const SECCIONES = {
  fruteria: 'Frutería', carniceria: 'Carnicería', pescaderia: 'Pescadería', refrigerados: 'Charcutería y quesos',
  lacteos: 'Lácteos y huevos', panaderia: 'Panadería', despensa: 'Despensa', congelados: 'Congelados', basicos: 'Seguro que lo tienes en casa',
};

const V = 'fruteria', CA = 'carniceria', PE = 'pescaderia', RE = 'refrigerados', LA = 'lacteos', PA = 'panaderia', DE = 'despensa', CO = 'congelados', BA = 'basicos';
const verdura = { gr: 'verdura' }, fruta = { gr: 'fruta' };

const FILAS = [
  // ── Verduras y hortalizas ──
  ['tomate', 'Tomate', 18, 0.9, 2.6, 0.2, 1.2, V, 'ud:150', verdura],
  ['tomate-cherry', 'Tomate cherry', 18, 0.9, 2.6, 0.2, 1.2, V, 'paq:250', { ...verdura, udn: 'tarrina' }],
  ['cebolla', 'Cebolla', 39, 1.1, 7.6, 0.1, 1.7, V, 'ud:150', verdura],
  ['cebolleta', 'Cebolleta', 32, 1.8, 4.7, 0.2, 2.6, V, 'ud:100', verdura],
  ['ajo', 'Ajo', 150, 6.4, 30, 0.5, 2.1, V, 'ud:50', { ...verdura, udn: 'cabeza' }],
  ['puerro', 'Puerro', 29, 1.6, 4.3, 0.2, 2.3, V, 'ud:200', verdura], // BEDCA (parte blanca comestible)
  ['pimiento-rojo', 'Pimiento rojo', 29, 1, 4.6, 0.3, 2.1, V, 'ud:200', verdura],
  ['pimiento-verde', 'Pimiento verde', 20, 0.9, 2.9, 0.2, 1.7, V, 'ud:150', verdura],
  ['calabacin', 'Calabacín', 17, 1.2, 2.1, 0.3, 1, V, 'ud:300', verdura],
  ['berenjena', 'Berenjena', 24, 1, 3, 0.2, 3, V, 'ud:300', verdura],
  ['zanahoria', 'Zanahoria', 38, 0.9, 6.8, 0.2, 2.8, V, 'ud:100', verdura],
  ['calabaza', 'Calabaza', 29, 1, 6, 0.1, 0.5, V, 'g:250', verdura],
  ['brocoli', 'Brócoli', 36, 2.8, 4.4, 0.4, 2.6, V, 'ud:400', verdura],
  ['coliflor', 'Coliflor', 26, 1.9, 3, 0.3, 2, V, 'ud:800', verdura],
  ['judia-verde', 'Judía verde', 31, 1.8, 4.3, 0.2, 2.7, V, 'g:250', verdura],
  ['espinacas', 'Espinacas frescas', 24, 2.9, 1.4, 0.4, 2.2, V, 'paq:300', { ...verdura, udn: 'bolsa' }],
  ['acelgas', 'Acelgas', 20, 1.8, 2.1, 0.2, 1.6, V, 'g:500', verdura],
  ['lechuga', 'Lechuga', 16, 1.4, 1.7, 0.2, 1.3, V, 'ud:400', verdura],
  ['brotes-verdes', 'Brotes tiernos (canónigos, rúcula)', 22, 2, 2, 0.4, 1.6, V, 'paq:125', { ...verdura, udn: 'bolsa' }],
  ['pepino', 'Pepino', 16, 0.7, 2.9, 0.1, 0.5, V, 'ud:300', verdura],
  ['champinon', 'Champiñones', 25, 3.1, 2, 0.3, 1, V, 'paq:250', { ...verdura, udn: 'bandeja' }],
  ['setas', 'Setas variadas', 35, 3.3, 3.5, 0.4, 2.3, V, 'paq:250', { ...verdura, udn: 'bandeja' }],
  ['esparrago', 'Espárragos trigueros', 22, 2.2, 2, 0.1, 2.1, V, 'ud:250', { ...verdura, udn: 'manojo' }],
  ['alcachofa', 'Alcachofa (corazones)', 45, 3.3, 5, 0.2, 5.4, V, 'g:250', verdura],
  ['guisantes', 'Guisantes (congelados)', 74, 5.4, 9, 0.4, 5.7, CO, 'paq:400', { ...verdura, udn: 'bolsa' }],
  ['habas', 'Habas tiernas (congeladas)', 70, 5.6, 8, 0.6, 4.2, CO, 'paq:400', { ...verdura, udn: 'bolsa' }],
  ['patata', 'Patata', 76, 2, 15.3, 0.1, 2.2, V, 'ud:200', verdura],
  ['boniato', 'Boniato', 84, 1.6, 17.1, 0.1, 3, V, 'ud:300', verdura],
  ['apio', 'Apio', 14, 0.7, 1.4, 0.2, 1.6, V, 'ud:400', { ...verdura, al: ['apio'], udn: 'mata' }],
  ['remolacha', 'Remolacha cocida', 44, 1.7, 8, 0.2, 2, V, 'paq:500', verdura],
  ['col-lombarda', 'Col lombarda', 31, 1.4, 5, 0.2, 2.1, V, 'ud:1000', verdura],
  ['aguacate', 'Aguacate', 161, 2, 1.9, 14.7, 6.7, V, 'ud:200', verdura],
  ['brotes-soja', 'Brotes de soja (judía mungo)', 32, 3, 4, 0.2, 1.8, V, 'paq:200', { ...verdura, udn: 'bolsa' }],
  ['limon', 'Limón', 27, 1.1, 3.2, 0.3, 2.8, V, 'ud:120', fruta],
  // ── Fruta ──
  ['fruta', 'Fruta de temporada', 50, 0.6, 11, 0.2, 2, V, 'ud:150', { ...fruta, udn: 'pieza' }],
  ['manzana', 'Manzana', 53, 0.3, 11.4, 0.2, 2.4, V, 'ud:180', fruta],
  ['pera', 'Pera', 57, 0.4, 12.2, 0.1, 3.1, V, 'ud:180', fruta],
  ['platano', 'Plátano', 90, 1.1, 19.5, 0.3, 2.6, V, 'ud:120', fruta],
  ['naranja', 'Naranja', 47, 0.9, 9.4, 0.1, 2.4, V, 'ud:150', fruta],
  ['mandarina', 'Mandarina', 54, 0.8, 11.5, 0.3, 1.8, V, 'ud:80', fruta],
  ['kiwi', 'Kiwi', 61, 1.1, 11.7, 0.5, 3, V, 'ud:80', fruta],
  ['fresas', 'Fresas', 32, 0.7, 5.7, 0.3, 2, V, 'paq:500', { ...fruta, udn: 'tarrina' }],
  ['melon', 'Melón', 35, 0.8, 7.5, 0.2, 0.9, V, 'ud:1500', fruta],
  ['sandia', 'Sandía', 31, 0.6, 7, 0.2, 0.4, V, 'ud:2000', fruta],
  ['melocoton', 'Melocotón', 42, 0.9, 8.6, 0.3, 1.5, V, 'ud:150', fruta],
  ['uvas', 'Uvas', 70, 0.7, 16, 0.2, 0.9, V, 'g:250', fruta],
  ['pina', 'Piña', 50, 0.5, 11, 0.1, 1.4, V, 'ud:900', fruta],
  ['mango', 'Mango', 62, 0.8, 13.4, 0.4, 1.6, V, 'ud:300', fruta],
  ['caqui', 'Caqui', 71, 0.6, 15, 0.2, 3.6, V, 'ud:200', fruta],
  ['frutos-rojos', 'Frutos rojos congelados', 46, 0.8, 8.5, 0.3, 3.5, CO, 'paq:300', { ...fruta, udn: 'bolsa' }],
  ['datiles', 'Dátiles', 282, 2.5, 63, 0.4, 8, DE, 'paq:200', { ...fruta, potasio: true }], // ~650 mg de potasio por 100 g
  ['pasas', 'Uvas pasas', 300, 3.1, 69, 0.5, 3.7, DE, 'paq:200', { ...fruta, al: ['sulfitos'] }],
  // ── Legumbres y proteína vegetal ──
  ['lentejas', 'Lentejas (secas)', 331, 24, 50, 1.5, 11, DE, 'paq:500', { gr: 'legumbre', fam: 'lentejas', casa: 2 }],
  ['garbanzos', 'Garbanzos (secos)', 361, 19.3, 50, 6, 15, DE, 'paq:500', { gr: 'legumbre', fam: 'garbanzos', casa: 2 }],
  ['alubias', 'Alubias blancas (secas)', 315, 21, 45, 1.5, 17, DE, 'paq:500', { gr: 'legumbre', fam: 'alubias', casa: 2 }],
  ['lentejas-cocidas', 'Lentejas cocidas (bote)', 100, 8, 14, 0.5, 4, DE, 'paq:250', { gr: 'legumbre', fam: 'lentejas', udn: 'bote' }],
  ['garbanzos-cocidos', 'Garbanzos cocidos (bote)', 122, 7, 16, 2.4, 5, DE, 'paq:250', { gr: 'legumbre', fam: 'garbanzos', udn: 'bote' }],
  ['alubias-cocidas', 'Alubias blancas cocidas (bote)', 92, 6.5, 12, 0.5, 6, DE, 'paq:250', { gr: 'legumbre', fam: 'alubias', udn: 'bote' }],
  ['alubia-roja-cocida', 'Alubias rojas cocidas (bote)', 98, 7, 13, 0.5, 6, DE, 'paq:250', { gr: 'legumbre', fam: 'alubias', udn: 'bote' }],
  ['harina-garbanzo', 'Harina de garbanzo', 375, 22, 50, 6.7, 11, DE, 'paq:500', { gr: 'legumbre', fam: 'garbanzos', moda: true }],
  ['hummus', 'Hummus', 180, 7.9, 13, 10, 5, RE, 'paq:200', { gr: 'legumbre', fam: 'garbanzos', al: ['sesamo'], udn: 'tarrina', moda: true }],
  ['edamame', 'Edamame (congelado)', 125, 11.9, 6, 5.2, 5.2, CO, 'paq:400', { gr: 'soja', fam: 'soja', al: ['soja'], udn: 'bolsa', moda: true }],
  ['tofu', 'Tofu firme', 144, 15.5, 1.5, 8, 2, RE, 'paq:250', { gr: 'soja', fam: 'tofu', al: ['soja'], udn: 'bloque', moda: true }],
  ['tempeh', 'Tempeh', 195, 20, 4, 10.8, 5, RE, 'paq:200', { gr: 'soja', fam: 'tempeh', al: ['soja'], moda: true }],
  ['seitan', 'Seitán', 130, 25, 4, 2, 0.5, RE, 'paq:250', { gr: 'seitan', fam: 'seitan', al: ['gluten', 'soja'], revisar: true, moda: true }], // suele llevar salsa de soja
  // ── Cereales, pan y tubérculos secos ──
  ['arroz', 'Arroz', 350, 7, 78, 0.6, 1.4, DE, 'paq:1000', { gr: 'cereal', fam: 'arroz', casa: 2 }],
  ['arroz-integral', 'Arroz integral', 349, 7.5, 72, 2.7, 3.5, DE, 'paq:1000', { gr: 'cereal', fam: 'arroz', casa: 2 }],
  ['pasta-integral', 'Pasta integral', 342, 13, 63, 2.5, 8, DE, 'paq:500', { gr: 'cereal', fam: 'pasta', al: ['gluten'], casa: 2 }],
  ['pasta', 'Pasta', 353, 12.5, 71, 1.5, 3, DE, 'paq:500', { gr: 'cereal', fam: 'pasta', al: ['gluten'], casa: 2 }],
  ['pasta-sin-gluten', 'Pasta sin gluten', 353, 7, 77, 1.5, 2, DE, 'paq:500', { gr: 'cereal', fam: 'pasta' }],
  ['fideos-arroz', 'Fideos de arroz', 353, 6, 80, 0.6, 1.6, DE, 'paq:200', { gr: 'cereal' }],
  ['quinoa', 'Quinoa', 364, 14, 60, 6, 7, DE, 'paq:500', { gr: 'cereal', moda: true }],
  ['cuscus', 'Cuscús', 355, 12.8, 72, 0.6, 5, DE, 'paq:500', { gr: 'cereal', al: ['gluten'] }],
  ['copos-avena', 'Copos de avena', 373, 13.5, 59, 7, 10, DE, 'paq:500', { gr: 'cereal', al: ['gluten'], casa: 2 }],
  ['pan-integral', 'Pan integral', 245, 9, 41, 3.5, 7, PA, 'ud:400', { gr: 'cereal', fam: 'pan', al: ['gluten'], udn: 'barra' }],
  ['pan-blanco', 'Pan blanco', 258, 8.5, 51, 1.6, 2.2, PA, 'ud:250', { gr: 'cereal', fam: 'pan', al: ['gluten'], udn: 'barra' }], // BEDCA (pan de barra); con el riñón, menos fósforo y potasio que el integral
  ['pan-sin-gluten', 'Pan sin gluten', 253, 4, 45, 5, 6, PA, 'paq:300', { gr: 'cereal', fam: 'pan' }],
  ['tortilla-trigo', 'Tortillas de trigo (wraps)', 300, 8.5, 48, 7.5, 3, PA, 'paq:240', { gr: 'cereal', fam: 'tortilla', al: ['gluten'], ent: 40 }],
  ['tortilla-maiz', 'Tortillas de maíz', 220, 5.7, 40, 2.8, 6, PA, 'paq:300', { gr: 'cereal', fam: 'tortilla', ent: 30 }],
  ['tortitas-arroz', 'Tortitas de arroz', 387, 8, 80, 3, 4, DE, 'paq:130', { gr: 'cereal', moda: true }],
  ['placas-lasana', 'Placas de lasaña', 353, 12.5, 71, 1.5, 3, DE, 'paq:500', { gr: 'cereal', fam: 'pasta', al: ['gluten'], udn: 'caja' }], // como la pasta seca (BEDCA)
  ['pan-rallado', 'Pan rallado', 370, 12, 71, 4, 4, DE, 'paq:250', { gr: 'cereal', al: ['gluten'], casa: 1 }],
  ['harina', 'Harina de trigo', 349, 10, 73, 1.2, 3, DE, 'paq:1000', { gr: 'cereal', al: ['gluten'], casa: 1 }],
  ['maicena', 'Harina fina de maíz', 356, 0.3, 88, 0.1, 0.9, DE, 'paq:400', { gr: 'cereal', casa: 1 }],
  // ── Lácteos, bebidas vegetales y huevos ──
  ['leche-semi', 'Leche semidesnatada', 46, 3.2, 4.7, 1.6, 0, LA, 'ml:1000', { gr: 'lacteo', fam: 'leche', o: 'l', al: ['lacteos'], lac: true }],
  ['leche-sin-lactosa', 'Leche semidesnatada sin lactosa', 46, 3.2, 4.7, 1.6, 0, LA, 'ml:1000', { gr: 'lacteo', fam: 'leche', o: 'l', al: ['lacteos'] }],
  ['yogur-natural', 'Yogur natural', 61, 3.8, 4.7, 3, 0, LA, 'ud:125', { gr: 'lacteo', fam: 'yogur', o: 'l', al: ['lacteos'], lac: true, udn: 'yogur' }],
  ['yogur-sin-lactosa', 'Yogur natural sin lactosa', 61, 3.8, 4.7, 3, 0, LA, 'ud:125', { gr: 'lacteo', fam: 'yogur', o: 'l', al: ['lacteos'], udn: 'yogur' }],
  ['yogur-griego', 'Yogur griego natural', 116, 6, 4, 8.5, 0, LA, 'ud:125', { gr: 'lacteo', fam: 'yogur', o: 'l', al: ['lacteos'], lac: true, udn: 'yogur' }],
  ['skyr', 'Skyr natural', 62, 11, 4, 0.2, 0, LA, 'ud:150', { gr: 'lacteo', fam: 'skyr', o: 'l', al: ['lacteos'], lac: true, udn: 'tarrina', moda: true }],
  ['queso-fresco-batido', 'Queso fresco batido 0 %', 47, 8, 3.5, 0.2, 0, LA, 'paq:500', { gr: 'lacteo', fam: 'queso-batido', o: 'l', al: ['lacteos'], lac: true, udn: 'tarrina' }],
  ['kefir', 'Kéfir', 60, 3.5, 4, 3.3, 0, LA, 'ml:500', { gr: 'lacteo', o: 'l', al: ['lacteos'], lac: true, moda: true }],
  ['cuajada', 'Cuajada', 92, 5.5, 4.5, 5.8, 0, LA, 'ud:125', { gr: 'lacteo', fam: 'cuajada', o: 'l', al: ['lacteos'], lac: true, udn: 'tarrina' }], // BEDCA (cuajada de leche de oveja)
  ['queso-burgos', 'Queso fresco tipo Burgos 0 %', 66, 11.6, 4, 0.4, 0, RE, 'paq:250', { gr: 'queso', fam: 'queso-fresco', o: 'l', al: ['lacteos'], lac: true }],
  ['queso-crema', 'Queso crema ligero', 147, 7, 5, 11, 0, RE, 'paq:200', { gr: 'queso', o: 'l', al: ['lacteos'], lac: true, udn: 'tarrina' }],
  ['requeson', 'Requesón', 98, 11, 3.5, 4.5, 0, RE, 'paq:250', { gr: 'queso', fam: 'requeson', o: 'l', al: ['lacteos'], lac: true, udn: 'tarrina' }],
  ['mozzarella', 'Mozzarella fresca', 251, 18, 2, 19, 0, RE, 'paq:125', { gr: 'queso', fam: 'mozzarella', o: 'l', al: ['lacteos'], lac: true }],
  ['queso-feta', 'Queso feta', 261, 14, 4, 21, 0, RE, 'paq:200', { gr: 'queso', fam: 'feta', o: 'l', al: ['lacteos'], lac: true }],
  ['queso-cabra', 'Queso de cabra (rulo)', 292, 18, 1, 24, 0, RE, 'paq:200', { gr: 'queso', fam: 'queso-cabra', o: 'l', al: ['lacteos'], lac: true, noEmb: true }], // corteza enmohecida, poco hecho
  ['parmesano', 'Queso parmesano', 392, 35, 0, 28, 0, RE, 'paq:100', { gr: 'queso', fam: 'parmesano', o: 'l', al: ['lacteos'] }],
  ['queso-curado', 'Queso curado', 412, 26, 0.5, 34, 0, RE, 'paq:250', { gr: 'queso', fam: 'queso-curado', o: 'l', al: ['lacteos'] }],
  ['bebida-soja', 'Bebida de soja sin azúcar', 33, 3.3, 0.6, 1.8, 0.6, LA, 'ml:1000', { gr: 'lacteo', al: ['soja'], moda: true }],
  ['bebida-avena', 'Bebida de avena', 46, 1, 7, 1.5, 0.8, LA, 'ml:1000', { gr: 'lacteo', al: ['gluten'] }],
  ['yogur-soja', 'Yogur de soja natural', 45, 4, 1.5, 2.3, 1, LA, 'ud:125', { gr: 'lacteo', fam: 'yogur-soja', al: ['soja'], udn: 'yogur', moda: true }],
  ['huevo', 'Huevo', 140, 12.6, 0.7, 9.5, 0, LA, 'ud:55', { gr: 'huevo', fam: 'huevo', o: 'h', al: ['huevo'], ent: 55, udn: 'huevo' }],
  ['claras', 'Claras de huevo pasteurizadas', 50, 10.9, 0.7, 0.2, 0, LA, 'paq:500', { gr: 'huevo', fam: 'huevo', o: 'h', al: ['huevo'], udn: 'brick' }],
  // ── Carne ──
  ['pechuga-pollo', 'Pechuga de pollo', 112, 23.5, 0, 2, 0, CA, 'g:50', { gr: 'ave', fam: 'pollo', o: 'c' }],
  ['muslo-pollo', 'Muslo de pollo deshuesado sin piel', 119, 19.6, 0, 4.5, 0, CA, 'g:50', { gr: 'ave', fam: 'pollo', o: 'c' }],
  ['pavo', 'Pechuga de pavo', 105, 24, 0, 1, 0, CA, 'g:50', { gr: 'ave', fam: 'pavo', o: 'c' }],
  ['conejo', 'Conejo', 134, 21, 0, 5.5, 0, CA, 'g:50', { gr: 'ave', fam: 'conejo', o: 'c' }],
  ['ternera-filete', 'Filete de ternera', 129, 21, 0, 5, 0, CA, 'g:50', { gr: 'carne-roja', fam: 'ternera', o: 'c' }],
  ['ternera-picada', 'Carne picada magra de ternera', 136, 21, 0, 5.8, 0, CA, 'g:50', { gr: 'carne-roja', fam: 'ternera', o: 'c' }],
  ['ternera-guisar', 'Ternera para guisar (morcillo)', 149, 20, 0, 7.7, 0, CA, 'g:50', { gr: 'carne-roja', fam: 'ternera', o: 'c' }],
  ['cerdo-lomo', 'Lomo de cerdo', 145, 21, 0, 6.8, 0, CA, 'g:50', { gr: 'carne-roja', fam: 'cerdo', o: 'c' }],
  ['cerdo-solomillo', 'Solomillo de cerdo', 120, 21, 0, 4, 0, CA, 'g:50', { gr: 'carne-roja', fam: 'cerdo', o: 'c' }],
  ['jamon-serrano', 'Jamón serrano', 237, 30, 0, 13, 0, RE, 'paq:100', { gr: 'procesada', fam: 'jamon', o: 'c', noEmb: true, sal: true, udn: 'sobre' }],
  ['jamon-cocido', 'Jamón cocido extra', 111, 19, 1, 3.5, 0, RE, 'paq:150', { gr: 'procesada', fam: 'jamon-cocido', o: 'c', al: ['lacteos'], revisar: true, udn: 'sobre' }], // muchas marcas llevan proteína de leche
  ['pavo-fiambre', 'Pechuga de pavo en lonchas', 98, 18, 2, 2, 0, RE, 'paq:150', { gr: 'procesada', fam: 'pavo-fiambre', o: 'c', al: ['lacteos'], revisar: true, udn: 'sobre' }], // ídem
  // ── Pescado y marisco ──
  ['merluza', 'Merluza', 79, 17.5, 0, 1, 0, PE, 'g:50', { gr: 'pescado-blanco', fam: 'merluza', o: 'p', al: ['pescado'] }],
  ['bacalao', 'Bacalao fresco o desalado', 80, 18, 0, 0.7, 0, PE, 'g:50', { gr: 'pescado-blanco', fam: 'bacalao', o: 'p', al: ['pescado'] }],
  ['lubina', 'Lubina', 96, 18.4, 0, 2.5, 0, PE, 'g:50', { gr: 'pescado-blanco', fam: 'lubina', o: 'p', al: ['pescado'] }],
  ['dorada', 'Dorada', 99, 19, 0, 2.6, 0, PE, 'g:50', { gr: 'pescado-blanco', fam: 'dorada', o: 'p', al: ['pescado'] }],
  ['rape', 'Rape', 68, 15, 0, 0.8, 0, PE, 'g:50', { gr: 'pescado-blanco', fam: 'rape', o: 'p', al: ['pescado'] }],
  ['lenguado', 'Lenguado', 78, 16.5, 0, 1.3, 0, PE, 'g:50', { gr: 'pescado-blanco', fam: 'lenguado', o: 'p', al: ['pescado'] }],
  ['salmon', 'Salmón', 200, 20, 0, 13.4, 0, PE, 'g:50', { gr: 'pescado-azul', fam: 'salmon', o: 'p', al: ['pescado'] }],
  ['salmon-ahumado', 'Salmón ahumado', 183, 21, 0, 11, 0, RE, 'paq:100', { gr: 'pescado-azul', fam: 'salmon', o: 'p', al: ['pescado'], noEmb: true, sal: true, udn: 'sobre' }], // BEDCA
  ['atun-fresco', 'Bonito o atún fresco', 138, 21, 0, 6, 0, PE, 'g:50', { gr: 'pescado-azul', fam: 'atun', o: 'p', al: ['pescado'], noEmb: true }],
  ['atun-lata', 'Atún al natural (lata, escurrido)', 109, 25, 0, 1, 0, DE, 'paq:56', { gr: 'pescado-azul', fam: 'atun', o: 'p', al: ['pescado'], udn: 'lata' }],
  ['sardinas', 'Sardinas', 140, 20, 0, 6.7, 0, PE, 'g:50', { gr: 'pescado-azul', fam: 'sardina', o: 'p', al: ['pescado'] }],
  ['caballa', 'Caballa', 200, 18.6, 0, 13.9, 0, PE, 'g:50', { gr: 'pescado-azul', fam: 'caballa', o: 'p', al: ['pescado'] }],
  ['boqueron', 'Boquerones', 120, 20, 0, 4.5, 0, PE, 'g:50', { gr: 'pescado-azul', fam: 'boqueron', o: 'p', al: ['pescado'] }],
  ['trucha', 'Trucha', 120, 20, 0, 4.5, 0, PE, 'g:50', { gr: 'pescado-azul', fam: 'trucha', o: 'p', al: ['pescado'] }],
  ['gambas', 'Gambas o langostinos pelados', 85, 19, 0, 1, 0, CO, 'paq:250', { gr: 'marisco', fam: 'gamba', o: 'm', al: ['crustaceos', 'sulfitos'], revisar: true, udn: 'bolsa' }], // suelen llevar sulfitos
  ['mejillones', 'Mejillones (carne, cocidos)', 172, 23.8, 7.4, 4.5, 0, CO, 'paq:400', { gr: 'marisco', fam: 'mejillon', o: 'm', al: ['moluscos'], udn: 'bolsa' }], // USDA FDC (mejillón cocido al vapor)
  ['calamar', 'Calamar', 90, 15.6, 3, 1.4, 0, PE, 'g:50', { gr: 'marisco', fam: 'calamar', o: 'm', al: ['moluscos'] }],
  ['sepia', 'Sepia', 76, 16, 0.8, 0.7, 0, PE, 'g:50', { gr: 'marisco', fam: 'sepia', o: 'm', al: ['moluscos'] }],
  ['almejas', 'Almejas', 72, 12.6, 2.6, 1, 0, PE, 'g:50', { gr: 'marisco', fam: 'almeja', o: 'm', al: ['moluscos'] }], // BEDCA (almeja, parte comestible)
  ['pulpo', 'Pulpo cocido', 101, 20, 2, 1.5, 0, RE, 'paq:200', { gr: 'marisco', fam: 'pulpo', o: 'm', al: ['moluscos'] }],
  // ── Frutos secos y semillas ──
  ['nueces', 'Nueces', 670, 15, 7, 65, 6.7, DE, 'paq:200', { gr: 'fruto-seco', al: ['frutos-cascara'] }],
  ['almendras', 'Almendras', 590, 21, 9, 50, 12.5, DE, 'paq:200', { gr: 'fruto-seco', al: ['frutos-cascara'] }],
  ['avellanas', 'Avellanas', 645, 15, 7, 61, 9.7, DE, 'paq:200', { gr: 'fruto-seco', al: ['frutos-cascara'] }],
  ['anacardos', 'Anacardos', 566, 18, 23, 44, 3.3, DE, 'paq:200', { gr: 'fruto-seco', al: ['frutos-cascara'] }],
  ['pistachos', 'Pistachos', 570, 20, 18, 45, 10, DE, 'paq:200', { gr: 'fruto-seco', al: ['frutos-cascara'] }],
  ['cacahuetes', 'Cacahuetes', 580, 26, 7.6, 49, 8.5, DE, 'paq:200', { gr: 'fruto-seco', al: ['cacahuete'] }],
  ['crema-cacahuete', 'Crema de cacahuete 100 %', 600, 25, 12, 50, 6, DE, 'paq:350', { gr: 'fruto-seco', al: ['cacahuete'], udn: 'tarro', moda: true }],
  ['pipas-calabaza', 'Pipas de calabaza peladas', 580, 30, 5, 49, 6, DE, 'paq:200', { gr: 'fruto-seco' }],
  ['semillas-chia', 'Semillas de chía', 450, 16.5, 7.7, 30.7, 34.4, DE, 'paq:200', { gr: 'fruto-seco', moda: true }],
  ['semillas-sesamo', 'Semillas de sésamo', 580, 17.7, 11.7, 49.7, 11.8, DE, 'paq:100', { gr: 'fruto-seco', al: ['sesamo'] }],
  ['tahini', 'Tahini (crema de sésamo)', 600, 17, 12, 54, 9, DE, 'paq:250', { gr: 'fruto-seco', al: ['sesamo'], udn: 'tarro', moda: true }],
  // ── Aceite, conservas y salsas ──
  ['aceite-oliva', 'Aceite de oliva virgen extra', 899, 0, 0, 99.9, 0, DE, 'ml:1000', { gr: 'grasa', udn: 'botella', casa: 2 }],
  ['aceitunas', 'Aceitunas', 147, 1, 0.5, 15, 3, DE, 'paq:200', { gr: 'grasa', udn: 'bote' }],
  ['tomate-triturado', 'Tomate triturado (bote)', 33, 1.6, 5, 0.3, 1.9, DE, 'paq:400', { ...verdura, udn: 'bote', casa: 2 }],
  ['piquillo', 'Pimientos del piquillo (lata)', 26, 1, 4, 0.3, 1.7, DE, 'paq:150', { ...verdura, udn: 'lata' }],
  ['maiz', 'Maíz dulce (lata)', 86, 3, 15, 1.2, 2.4, DE, 'paq:140', { gr: 'cereal', udn: 'lata' }],
  ['leche-coco', 'Leche de coco', 230, 2.3, 3.3, 24, 0, DE, 'ml:200', { gr: 'grasa', udn: 'brick' }],
  ['caldo-verduras', 'Caldo de verduras', 5, 0.3, 0.6, 0.2, 0, DE, 'ml:1000', { gr: 'caldo', al: ['apio'] }],
  ['caldo-pollo', 'Caldo de pollo', 7, 1, 0.3, 0.2, 0, DE, 'ml:1000', { gr: 'caldo', o: 'c', al: ['apio'] }],
  ['caldo-pescado', 'Caldo de pescado', 10, 1.5, 0.5, 0.2, 0, DE, 'ml:1000', { gr: 'caldo', o: 'p', al: ['pescado', 'apio'] }],
  ['salsa-soja', 'Salsa de soja', 53, 8, 5, 0, 0.8, DE, 'bas', { al: ['soja', 'gluten'], sal: true }],
  ['tamari', 'Tamari (salsa de soja sin gluten)', 62, 10.5, 5, 0, 0.8, DE, 'bas', { al: ['soja'], sal: true }],
  ['mostaza', 'Mostaza', 70, 4, 5, 3.3, 3, DE, 'bas', { al: ['mostaza'] }],
  ['vinagre', 'Vinagre de vino', 18, 0, 0.5, 0, 0, DE, 'bas', { al: ['sulfitos'] }],
  ['miel', 'Miel', 305, 0.3, 76, 0, 0.2, DE, 'paq:500', { o: 'a', udn: 'tarro', casa: 1 }],
  ['membrillo', 'Dulce de membrillo', 215, 0.4, 53, 0.1, 1.6, DE, 'paq:400', { udn: 'tarrina' }], // BEDCA (carne de membrillo)
  ['mermelada', 'Mermelada', 278, 0.4, 69, 0.1, 1.1, DE, 'paq:350', { udn: 'tarro' }], // USDA FDC (jams and preserves)
  ['chocolate-negro', 'Chocolate negro 85 %', 570, 9.5, 23, 46, 11, DE, 'paq:100', { al: ['soja'], udn: 'tableta' }],
  ['cacao', 'Cacao puro en polvo', 326, 20, 15, 14, 30, DE, 'paq:250', { casa: 2 }],
  ['cafe', 'Café', 2, 0.1, 0, 0, 0, BA, 'bas'],
  ['agua', 'Agua', 0, 0, 0, 0, 0, BA, 'bas'],
  // ── Especias y hierbas (básicos: la lista no les pone cantidad) ──
  ['sal', 'Sal', 0, 0, 0, 0, 0, BA, 'bas'],
  ['pimienta', 'Pimienta negra', 250, 10, 39, 3.3, 25, BA, 'bas'],
  ['pimenton', 'Pimentón', 282, 14, 20, 13, 34, BA, 'bas'],
  ['comino', 'Comino', 375, 18, 34, 22, 10.5, BA, 'bas'],
  ['oregano', 'Orégano', 265, 9, 26, 4.3, 42, BA, 'bas'],
  ['curry', 'Curry en polvo', 325, 14, 25, 14, 33, BA, 'bas', { al: ['mostaza'] }],
  ['curcuma', 'Cúrcuma', 312, 9.7, 45, 3.3, 22.7, BA, 'bas'],
  ['canela', 'Canela', 247, 4, 27, 1.2, 53, BA, 'bas'],
  ['laurel', 'Laurel', 313, 7.6, 48, 8.4, 26, BA, 'bas'],
  ['hierbas', 'Hierbas provenzales', 270, 9, 30, 5, 40, BA, 'bas'],
  ['nuez-moscada', 'Nuez moscada', 525, 6, 28, 36, 21, BA, 'bas'],
  ['azafran', 'Azafrán o colorante', 310, 11, 62, 6, 4, BA, 'bas'],
  ['jengibre', 'Jengibre fresco', 80, 1.8, 15.8, 0.8, 2, BA, 'bas'],
  ['perejil', 'Perejil fresco', 36, 3, 3.3, 0.8, 3.3, BA, 'bas'],
  ['albahaca', 'Albahaca fresca', 23, 3.2, 1, 0.6, 1.6, BA, 'bas'],
];

// Alimentos por id: { id, n, kcal, p, h, g, f, sec, compra: { tipo, tam }, al: [], o, gr, fam, lac, ent, noEmb, udn }.
export const ALIMENTOS = Object.freeze(Object.fromEntries(FILAS.map(([id, n, kcal, p, h, g, f, sec, cp, x = {}]) => {
  const [tipo, tam] = cp.split(':');
  return [id, Object.freeze({
    id, n, kcal, p, h, g, f, sec, compra: Object.freeze({ tipo, tam: tam ? +tam : null }),
    al: Object.freeze(x.al || []), o: x.o || 'v', gr: x.gr || null, fam: x.fam || id,
    lac: !!x.lac, ent: x.ent || null, noEmb: !!x.noEmb, sal: !!x.sal, potasio: !!x.potasio, revisar: !!x.revisar, moda: !!x.moda, udn: x.udn || null,
    casa: x.casa === 1 || x.casa === 2 ? x.casa : 0,
  })];
})));

export const alimento = id => (Object.prototype.hasOwnProperty.call(ALIMENTOS, id) ? ALIMENTOS[id] : null);

// Cambios de un ingrediente por otro cuando el original no vale (alérgeno, dieta, sin lactosa, embarazo o «no lo
// quiero»): se prueba en orden el primero que valga; null = se quita (solo para ingredientes menores). Si ninguno
// vale, la receta no se propone (C-NUT-ALER-2).
export const SUSTITUTOS = {
  'leche-semi': ['leche-sin-lactosa', 'bebida-soja', 'bebida-avena'],
  'leche-sin-lactosa': ['bebida-soja', 'bebida-avena'],
  'bebida-soja': ['bebida-avena', 'leche-semi', 'leche-sin-lactosa'],
  'bebida-avena': ['bebida-soja', 'leche-semi', 'leche-sin-lactosa'],
  'yogur-natural': ['yogur-sin-lactosa', 'yogur-soja'],
  'yogur-griego': ['yogur-sin-lactosa', 'yogur-soja'],
  'yogur-soja': ['yogur-natural', 'yogur-sin-lactosa'],
  kefir: ['yogur-sin-lactosa', 'yogur-soja'],
  'pan-integral': ['pan-sin-gluten'],
  'pan-blanco': ['pan-sin-gluten'],
  'pasta-integral': ['pasta-sin-gluten'],
  pasta: ['pasta-sin-gluten'],
  cuscus: ['quinoa'],
  'tortilla-trigo': ['tortilla-maiz'],
  'pan-rallado': ['maicena'],
  harina: ['maicena'],
  'salsa-soja': ['tamari', null],
  tamari: [null],
  'caldo-pollo': ['caldo-verduras', 'agua'],
  'caldo-pescado': ['caldo-verduras', 'agua'],
  'caldo-verduras': ['agua'],
  'jamon-serrano': ['jamon-cocido'],
  'queso-cabra': ['mozzarella'],
  vinagre: ['limon'],
  curry: ['curcuma'],
  apio: [null],
  'semillas-sesamo': [null],
  parmesano: [null],
  aceitunas: [null],
  mostaza: [null],
  pasas: [null],
  nueces: ['almendras', 'pipas-calabaza'],
  almendras: ['nueces', 'pipas-calabaza'],
  avellanas: ['almendras', 'pipas-calabaza'],
  pistachos: ['almendras', 'pipas-calabaza'],
  'chocolate-negro': [null],
  miel: [null],
};
