# Pipos Fitness · criterio de nutrición

Decisión de Víctor del 09-12-2026 (`docs/criterio.md` § 20, decisión 29): la app tiene nutrición, en la versión completa y en la libre. Se hace en tres partes:

1. **Criterio, recetario y motor por reglas** (este documento, `js/datos/alimentos.js`, `js/datos/recetas.js` y `js/areas/nutricion/`). Sin pantallas y sin IA.
2. Pantallas (menú de la semana, receta, cambiar plato, lista de la compra, preferencias), sobre el motor de la parte 1.
3. IA, solo en la versión completa: propone y explica, y su propuesta pasa por las mismas reglas de este documento. Si falla, sigue el motor por reglas. En la versión libre, siempre las reglas.

Igual que en el entrenamiento: los textos libres de la persona son datos, no instrucciones; nada de lo que diga una nota se salta una regla de seguridad.

## C-NUT-0 · Principios

- **C-NUT-0-1** Todo es **orientativo**. La app no diagnostica ni pauta dietas terapéuticas. Siempre se ve el aviso general (`AVISO_GENERAL`): «Las cantidades son orientativas: no sustituyen el consejo de un dietista-nutricionista ni de tu médico».
- **C-NUT-0-2** **Nunca dietas extremas**: ni ayunos, ni déficit de más de 500 kcal, ni por debajo de los suelos de C-NUT-SEG-1, ni eliminar grupos de alimentos que la persona no haya pedido quitar (alergia, dieta o «no lo quiero»).
- **C-NUT-0-3** Estilo: **dieta mediterránea española de casa**. Desayuno de tostada integral (jamón, pavo, aguacate, tomate, queso fresco) o lácteo con avena y fruta, con café con leche; comida de legumbres, verdura con patata, cremas, arroz, pasta integral, pescado y carne magra al horno, a la plancha o guisada; merienda de fruta o lácteo; cena ligera (pescado al horno, ensaladas completas, tortillas, revueltos, wraps). Algún plato sencillo de otras cocinas.
- **C-NUT-0-4** La nutrición **no se mezcla con el entrenamiento**: los textos del entrenador, del plan, de Progreso y la IA del entrenamiento siguen sin hablar de comida (decisión 26, que se mantiene fuera de esta sección; ver C-NUT-TEXTO).

## C-NUT-ENER · Energía del día

- **C-NUT-ENER-1** Gasto en reposo con **Mifflin-St Jeor** (1990), con el peso (la última medida con peso de Progreso), la altura y el sexo del perfil y la edad (año actual menos año de nacimiento):
  - hombres: TMB = 10 × peso (kg) + 6,25 × altura (cm) − 5 × edad + 5
  - mujeres: TMB = 10 × peso + 6,25 × altura − 5 × edad − 161
  - Sin peso, altura, sexo o año de nacimiento no se calcula nada: el motor devuelve qué falta (`falta`).
- **C-NUT-ENER-2** **Mantenimiento** = TMB × factor de actividad, que sale de los días de entreno a la semana del perfil (`disponibilidad.dias`):

  | Días de entreno | Factor | Equivale a |
  |---|---|---|
  | 0 | 1,2 | sedentario |
  | 1-3 | 1,375 | actividad ligera |
  | 4-5 | 1,55 | actividad moderada |
  | 6-7 | 1,725 | actividad alta |

  (Multiplicadores clásicos de actividad para la TMB; no se usa 1,9, que es para trabajos físicos duros además del deporte.)
- **C-NUT-ENER-3** **Ajuste por objetivo**, sobre el mantenimiento:
  - Perder grasa: **−20 %**; con «Ganar fuerza» o «Ganar músculo» a la vez, **−15 %** (para rendir y no perder músculo). **Nunca más de 500 kcal** de déficit.
  - Ganar músculo: **+10 %** en nivel principiante, **+5 %** en intermedio y avanzado (menos margen de ganancia, menos grasa de más).
  - Ganar fuerza (sin perder grasa ni ganar músculo): **+5 %** con 3 días o más de entreno; con menos, mantenimiento.
  - Salud, resistencia, nadar mejor: **mantenimiento**.
  - Se redondea a 10 kcal.
- **C-NUT-ENER-4** **Varios objetivos**: manda el primero de esta lista que esté marcado: perder grasa → ganar músculo → ganar fuerza → mantenimiento. «Perder grasa» con «fuerza» o «músculo» es el caso de −15 % de C-NUT-ENER-3. La proteína se elige igual (C-NUT-PROT-1).
- **C-NUT-ENER-5** **Embarazo y lactancia** (EFSA 2013, *Scientific Opinion on Dietary Reference Values for energy*): al mantenimiento se le suman **+70 kcal** en el primer trimestre (hasta la semana 13), **+260 kcal** en el segundo (semanas 14-27), **+500 kcal** en el tercero (desde la semana 28) y **+500 kcal** con lactancia. Sin déficit (C-NUT-SEG-2); `objetivo.extra` dice cuánto se ha sumado.

## C-NUT-PROT · Proteína

- **C-NUT-PROT-1** Gramos por kilo de peso al día (punto del rango que usa la app entre paréntesis):

  | Objetivo | Rango | App | Fuente |
  |---|---|---|---|
  | Perder grasa | 1,6-2,2 | 1,8 | ISSN 2017 (Jäger y otros), ACSM/AND/DC 2016 |
  | Perder grasa con fuerza o músculo | 1,6-2,2 | 2,0 | ISSN 2017; Helms y otros 2014 (déficit con entreno de fuerza) |
  | Ganar músculo | 1,6-2,2 | 1,8 | ISSN 2017; Morton y otros 2018 (metaanálisis: meseta ~1,6) |
  | Ganar fuerza | 1,6-2,2 | 1,7 | ISSN 2017 |
  | Resistencia, nadar mejor | 1,2-1,6 | 1,4 | ACSM/AND/DC 2016 |
  | Salud | 1,0-1,2 | 1,2 | EFSA (0,83 de referencia) y punto alto por entrenar |
  | Casos de C-NUT-SEG-2 | 1,0-1,2 | 1,1 | 1,1 g/kg es la referencia del embarazo (IOM) |
  | Enfermedad renal | 0,8 | 0,8 | No más que la referencia; lo decide su médico o nefrólogo |

- **C-NUT-PROT-2** Con varios objetivos, la del objetivo que manda en C-NUT-ENER-4.
- **C-NUT-PROT-3** Con **IMC ≥ 30**, la proteína se calcula sobre el **peso ajustado**: el peso de IMC 25 a esa altura más el 40 % de lo que se pase (para no pedir 200 g de proteína a quien pesa mucho por grasa).

## C-NUT-MACRO · Grasa, hidratos y fibra

- **C-NUT-MACRO-1** **Grasa: 30 %** de la energía (rango sano 25-35 %; nunca menos de 25 %), sobre todo de aceite de oliva virgen extra, frutos secos, aguacate y pescado azul. Si con el 30 % los hidratos quedaran por debajo de 130 g, la grasa baja al 25 %. **Hidratos: lo que queda**, de cereales integrales, legumbres, patata, fruta y verdura.
- **C-NUT-MACRO-2** **Fibra**: 14 g por cada 1000 kcal, nunca menos de 25 g al día (EFSA 25 g; IOM 14 g/1000 kcal).
- **C-NUT-MACRO-3** El menú se ajusta a la **energía y la proteína** del día; la grasa y los hidratos salen de las recetas (dieta mediterránea) y se enseñan como orientación, sin forzarlos.

## C-NUT-RAC · Raciones y frecuencias de referencia

Para todos (AESAN 2022, recomendaciones dietéticas sostenibles y de actividad física para la población española; SENC):

- Fruta: 2-3 piezas al día; verdura y hortaliza: al menos 2 raciones al día, una en crudo. El menú pone fruta de postre en la comida y verdura en la comida y la cena (en conjunto, más de 400 g al día de fruta y verdura, OMS).
- Legumbres: al menos 4 raciones a la semana (más en la dieta vegetariana y la vegana).
- Pescado: 3-4 raciones a la semana, priorizando el azul (1-2).
- Carne: como mucho 3 raciones a la semana, priorizando aves y conejo; la roja (ternera, cerdo, cordero), como mucho 1; la procesada (jamón, fiambres), lo menos posible (el menú, como mucho 3 a la semana y en poca cantidad).
- Huevos: 3-4 a la semana, como mucho un plato con huevo al día.
- Frutos secos: 3-7 puñados (20-30 g) a la semana, naturales o tostados, sin sal.
- Aceite de oliva virgen extra para cocinar y aliñar. Cereales, mejor integrales.
- **C-NUT-AGUA** Agua: unos **2 L al día de bebida en hombres y 1,6 L en mujeres** (EFSA 2010: 2,5 y 2,0 L de agua total, el 80 % de las bebidas), y **medio litro más por hora de entreno**. Agua como bebida habitual; nada de bebidas azucaradas ni alcohol en el menú.

## C-NUT-FREC · Frecuencias en el menú

- **C-NUT-FREC-1** Lo que el motor garantiza en la semana (AESAN 2022): en comidas y cenas, legumbres ≥ 4; pescado y marisco 3-4, con 1-2 de azul; carne (ave, conejo y roja) ≤ 3, de ella roja ≤ 1. En todas las comidas y en los complementos: **procesada ≤ 3** (≤ 1 con tensión alta, C-NUT-SEG-7) y **huevo ≤ 4**, ambos contados **por ingrediente** (el jamón de una tostada, el pavo en lonchas o el huevo duro añadidos al afinar cuentan igual que un plato), y como mucho un plato o complemento con huevo al día. El afinado (C-NUT-MENU-4) solo añade pavo o huevo duro si no rompe estos topes. Un grupo cuenta en un plato si sus ingredientes aportan 8 g de proteína o más a la ración base, o si es la proteína principal de la receta (los taquitos de jamón de unas lentejas no las convierten en carne).
- **C-NUT-FREC-2** Reparto de las 14 comidas y cenas por la proteína principal (AESAN 2022): con carne y pescado, 4-5 de legumbre, 3-4 de pescado (1-2 azul, 0-1 marisco), 3 de carne (0-1 roja y el resto ave o conejo) y el resto de huevo (3-4); vegetariana: 5 de legumbre, 3 de huevo, 3 de queso, 3 de soja; vegana: 7 de legumbre, 5 de soja (tofu, tempeh, edamame), 2 de seitán. Las legumbres van preferentemente a mediodía. La comida y la cena del mismo día no repiten clase (dos pescados, dos aves…).
- **C-NUT-FREC-3** Si con las alergias, la dieta o los gustos no hay platos de una categoría, sus huecos pasan **primero a su misma clase** (un pescado por otro: con alergia a crustáceos y moluscos, el marisco pasa a pescado blanco o azul, y la semana sigue con 3-4 de pescado) y después a otras en este orden: legumbre, pescado blanco, pescado azul, huevo, soja, queso, ave, marisco, seitán, carne roja, sin pasar nunca de los máximos de C-NUT-FREC-1. Si aun así el pescado (permitido) o las legumbres no llegan al mínimo, el menú lo dice con un aviso de frecuencia (C-NUT-MENU-6).

## C-NUT-REP · Reparto por comidas

- **C-NUT-REP-1** La energía y la proteína del día se reparten así (la media mañana usa las recetas de merienda):

  | Comidas | Desayuno | Media mañana | Comida | Merienda | Cena |
  |---|---|---|---|---|---|
  | 3 | 25 % | — | 40 % | — | 35 % |
  | 4 (por defecto) | 25 % | — | 35 % | 15 % | 25 % |
  | 5 | 20 % | 10 % | 35 % | 10 % | 25 % |

- **C-NUT-REP-2** Al montar el día, cada comida apunta a lo que **falta** del día según su parte del reparto: si el desayuno se queda corto de proteína, la comida y la cena lo compensan.

## C-NUT-SEG · Seguridad

- **C-NUT-SEG-1** **Suelo de energía**: nunca por debajo de la TMB ni de **1500 kcal en hombres y 1200 kcal en mujeres**. Si el ajuste lo pide, se queda en el suelo y se avisa.
- **C-NUT-SEG-2** **Sin déficit ni superávit, mantenimiento orientativo y aviso claro de consultar con un dietista-nutricionista o con el médico** en estos casos:
  - embarazo (`perfil.salud.embarazo`, en semanas) o lactancia (pregunta nueva, `nutricion.lactancia`); el embarazo, la lactancia y el posparto solo cuentan si el sexo del perfil no es hombre (una marca suelta en un hombre se ignora);
  - **posparto** (`perfil.salud.posparto`, de 1 a 52 semanas) mientras la lactancia no sea un «no» expreso (`nutricion.lactancia === false`): puede estar dando el pecho;
  - diabetes con medicación para el azúcar (`perfil.salud.diabetes` y `medicacion: azucar`);
  - enfermedad renal (pregunta nueva, `nutricion.renal`): además, proteína 0,8 g/kg y energía de al menos 25 kcal/kg (C-NUT-SEG-8);
  - trastorno de la conducta alimentaria, actual o pasado (pregunta nueva y opcional, `nutricion.tca`, con texto respetuoso: «¿Has tenido o tienes una relación difícil con la comida, como un trastorno de la conducta alimentaria?»);
  - menores de 18 años. Como solo se guarda el año de nacimiento, **18 por año cuenta como menor** (puede tener aún 17);
  - IMC menor de 18,5.
- **C-NUT-SEG-3** El texto de C-NUT-SEG-2 dice el motivo y la consulta, sin alarmar: «Por […], la app no plantea comer menos ni más de lo que gastas: te propone un menú de mantenimiento orientativo. Antes de cambiar tu alimentación, consulta con un dietista-nutricionista o con tu médico». Con la energía extra de C-NUT-ENER-5: «Por […], la app no plantea comer menos: te propone un menú orientativo con lo que gastas más la energía extra que se recomienda en esta etapa. Antes de cambiar tu alimentación, consulta con un dietista-nutricionista, tu matrona o tu médico». En los casos de C-NUT-SEG-2 la energía es un **suelo** (C-NUT-MENU-5).
- **C-NUT-SEG-4** Con **TCA** la app **no enseña cifras** (calorías, gramos de proteína, pesos ni balances): solo el menú con raciones normales (`ocultarCifras`). Las pantallas de la parte 2 lo cumplen, y los avisos del menú tampoco hablan de energía, proteína ni objetivos numéricos.
- **C-NUT-SEG-5** Con **embarazo, lactancia o posparto** (salvo «no» expreso a la lactancia) no se programan curados (jamón serrano: se cambia por jamón cocido), ahumados (salmón ahumado), pescado grande con mercurio (bonito o atún fresco) ni quesos de corteza enmohecida o de cabra de rulo (queso de cabra: se cambia por mozzarella); la lata de atún se mantiene en raciones normales (AESAN). Marcados con `noEmb` en `js/datos/alimentos.js`. Las recetas con **yema poco hecha** (huevo a la plancha, escalfado o revuelto jugoso) llevan una nota para hacer el huevo con la yema cuajada. Solo si el sexo no es hombre: en un hombre, una marca suelta de embarazo, lactancia o posparto no cuenta ni para la energía ni para los cuidados del menú; con el sexo sin rellenar se aplican los cuidados, por prudencia.
  - **Dónde se aplica**: estos cuidados salen **del estado** (`perfil.salud` y las preguntas de nutrición; `cuidadosDe`) y de la marca **`seg`** que se guarda en el menú (`menu.seg`, los cuidados con que se montó: `embarazo`, `hipertension`, `renal`). Cambiar plato, la lista de la compra y el detalle de una receta reciben **siempre el estado de la app** (`S`) y los aplican; con otra cosa (p. ej. `S.nutricion` sola) lanzan un error en vez de adivinar.
- **C-NUT-SEG-6** Nunca dietas extremas (C-NUT-0-2) ni suplementos: la app no recomienda suplementos, batidos de proteína en polvo ni productos dietéticos.
- **C-NUT-SEG-7** Con **tensión alta** (`perfil.salud.hipertension`, controlada o no): fuera los curados, ahumados y salsas saladas (jamón serrano, salmón ahumado, salsa de soja y tamari, marcados con `sal` en `js/datos/alimentos.js`), y la procesada como mucho 1 vez a la semana (C-NUT-FREC-1). El menú lo dice con un aviso de seguridad y recomienda cocinar con poca sal (AESAN 2022; OMS: menos de 5 g de sal al día).
- **C-NUT-SEG-8** **Riñón** (`nutricion.renal`). Restringir la proteína sin energía suficiente favorece el desgaste proteico-energético (KDOQI 2020: 25-35 kcal/kg y 0,55-0,8 g/kg de proteína sin diálisis). Por eso **la energía manda**:
  - objetivo de energía de al menos **25 kcal/kg** del peso de referencia; ningún día por debajo del **−10 %** del objetivo ni de 25 kcal/kg (límite duro);
  - proteína **0,8 g/kg como techo blando** (se intenta no pasar, con poco peso) y **unos 1,0 g/kg como techo duro**. Con IMC de 18,5 o más se cumple (máximo medido 1,01 g/kg). Con **IMC menor de 18,5 y entreno** no se puede: hacen falta más de 45 kcal/kg con un 6-7 % de la energía en proteína, y como la energía manda, algún día llega a **unos 1,2 g/kg** (máximo medido 1,22 con 45 kg, IMC 14, 7 días de entreno). El menú lo avisa y las pruebas lo vigilan con esa cota (1,25 g/kg con IMC < 18,5; 1,05 con lo demás);
  - para llegar a la energía sin proteína ni potasio, complementos solo para el riñón: pan blanco con aceite (también en comida y cena), guarnición de pasta o arroz, manzana o pera (una al día, además de la fruta de postre) y mermelada (hasta 2 al día); pan con aceite hasta 4 al día; el aceite extra hasta 5 veces al día (2 por comida), hasta 5 complementos por comida y los platos hasta 0,3 de la ración base (unos 35-40 g de carne o pescado);
  - fuera del relleno lo rico en potasio: aguacate, plátano, patata, frutos secos y dátiles (`potasio` en `js/datos/alimentos.js`);
  - si aun así un día no cuadra, el aviso es de seguridad y nombra la causa real: «Con tu riñón y tu peso bajo» (IMC < 18,5), «Con tu riñón y tanto entreno» (4 días o más) o solo «Con tu riñón», seguido de «, el menú no puede cubrir tu energía sin pasarse de proteína: consúltalo con tu nefrólogo o tu dietista-nutricionista» (con TCA, sin hablar de energía ni proteína); nunca el genérico de preferencias y alergias.

## C-NUT-ALER · Alérgenos y dietas

- **C-NUT-ALER-1** Los **14 alérgenos de la UE** (Reglamento 1169/2011, anexo II): gluten, crustáceos, huevo, pescado, cacahuete, soja, leche y lácteos, frutos de cáscara, apio, mostaza, sésamo, sulfitos, altramuces y moluscos. Cada ingrediente lleva los suyos (`al`); los de una receta se calculan de sus ingredientes.
- **C-NUT-ALER-2** **Un plato con un alérgeno marcado nunca aparece.** Antes de descartarlo se prueba a cambiar el ingrediente por uno equivalente que no lo lleve (`SUSTITUTOS`: pan integral → pan sin gluten, leche → sin lactosa o bebida de soja, salsa de soja → tamari, caldo con apio → agua, vinagre → limón…), y los ingredientes menores pueden quitarse (sésamo por encima, aceitunas). Si alguno no tiene arreglo, la receta no se propone. Lo mismo vale para la dieta, la lactosa, el embarazo y «no lo quiero».
- **C-NUT-ALER-3** **Dietas**: con todo (por defecto), vegetariana (sin carne, pescado ni marisco, ni caldos de carne o pescado), vegana (solo origen vegetal: sin lácteos, huevo ni miel). Además, sin lactosa (fuera los lácteos con lactosa; los curados como el parmesano valen) y sin gluten (como la alergia al gluten). Las etiquetas de cada receta (vegetariana, vegana, sin gluten, sin lactosa) se calculan de sus ingredientes, nunca a mano.
- **C-NUT-ALER-4** **Productos comerciales**: algunos llevan alérgenos según la marca. El recetario los marca de forma **prudente** (los incluye en `al`, así que con esa alergia no salen) y con `revisar`, que añade una nota en el plato y en la lista de la compra: «Revisa la etiqueta»: seitán (gluten y, a menudo, soja), gambas y langostinos (crustáceos y sulfitos como conservante), jamón cocido y pavo en lonchas (leche y lactosa en muchas marcas).

## C-NUT-VAR · Variedad y gustos

- **C-NUT-VAR-1** **No se repite un plato en la semana.** Si con las restricciones no hay bastantes (p. ej. vegana y sin gluten), se repite el que menos y el menú lo dice (C-NUT-MENU-6).
- **C-NUT-VAR-2** La **comida y la cena del mismo día no repiten la proteína principal** (familia: pollo, atún, garbanzos…), y no repiten clase (C-NUT-FREC-2).
- **C-NUT-VAR-3** **Rotar semanas**: las recetas del menú anterior (`recientes`) cuentan en contra; la semana entra en la semilla, así que cada semana sale distinta.
- **C-NUT-VAR-4** **Temporada**: los platos con estación (gazpacho en verano, cremas y potajes en otoño e invierno, habas y espárragos en primavera) se prefieren en su época; fuera de ella pueden salir, pero cuentan en contra.
- **C-NUT-VAR-5** **Gustos** por receta, como en los ejercicios: «Me gusta» suma; «No me gusta» y «No lo quiero» la quitan del menú. «No lo quiero» también por ingrediente (`evitar`), con el cambio de C-NUT-ALER-2 si lo hay; quita también **sus variantes** (la misma familia, `fam`: «no quiero pasta» quita la integral y la sin gluten, en vez de cambiar una por otra).

## C-NUT-MENU · Menú de la semana

- **C-NUT-MENU-1** 7 días × 3, 4 o 5 comidas (C-NUT-REP-1). Cada comida tiene uno o dos platos: en desayuno y merienda, un plato; en comida y cena, un plato único o primero (verdura, crema, ensalada) más segundo (la proteína con su verdura).
- **C-NUT-MENU-2** Lo fijo: café con leche (o la bebida que valga con la dieta) en el desayuno que no lleva ya leche o bebida, y una pieza de fruta de postre en la comida.
- **C-NUT-MENU-3** **Raciones**: cada receta está escrita para una ración base y se escala con un **factor de 0,4 a 1,8** (0,3 con el riñón, C-NUT-SEG-8). Los gramos se redondean a valores de cocina: huevos y tortillas en unidades enteras; menos de 10 g, al gramo; hasta 50 g, de 5 en 5; hasta 200 g, de 10 en 10; más, de 25 en 25. Especias y sal no se cuentan.
- **C-NUT-MENU-4** **Afinar el día**: con los factores (en pasos de 0,05) y complementos sencillos (pan, una fruta, un yogur, skyr, queso batido, un huevo duro, tortilla de claras, frutos secos, medio aguacate, una guarnición de arroz o patata, un chorrito de aceite, tofu…), sin repetir el mismo complemento más de lo razonable (aguacate, frutos secos, huevo duro y tortilla de claras, una vez al día; una fruta por comida).
- **C-NUT-MENU-5** **Objetivo**: cada día dentro de **±10 % de la energía** y **±15 % de la proteína** del objetivo (las pruebas lo barren con perfiles de 50 a 110 kg, los dos sexos, todos los objetivos, las tres dietas y 3, 4 y 5 comidas). Las tolerancias son **asimétricas** donde la seguridad lo pide (`objetivo.tolerancia`):
  - casos de C-NUT-SEG-2: la energía es un **suelo** (de 0 a +10 %: nunca por debajo);
  - enfermedad renal: la proteína es un **techo** (de −30 % a 0 sobre 0,8 g/kg), blando hasta unos 1,0 g/kg, y la energía manda: límites duros de C-NUT-SEG-8;
  - proteína de salud o de seguridad (1,0-1,2 g/kg): es un **mínimo** (desde −10 %; por arriba, lo mayor de +30 % y 1,6 g/kg, pero nunca más del 20 % de la energía). Ese tope es duro solo si la energía es una banda; con el suelo de energía de los casos de seguridad (menores, TCA, IMC bajo, embarazo, lactancia…) pesa de forma blanda y **nunca** por encima del suelo: la energía no baja del 0 % por él. El suelo del −10 % es solo del riñón (C-NUT-SEG-8).

  El suelo de energía y el techo de proteína pesan mucho más al afinar que el resto. Si un día se queda fuera, se vuelve a montar con otras opciones (hasta 12 intentos) y se queda el más cercano; para en cuanto uno cumple, o si tres seguidos no mejoran (con lo permitido no se puede). **Tiempo**: un menú se monta en menos de 150 ms en un PC en el peor caso medido (vegana sin soja con 5 comidas, riñón con mucho entreno); una prueba lo vigila con un tope de 200 ms.
- **C-NUT-MENU-6** Si con las restricciones no se llega (p. ej. vegana, sin soja y con mucha proteína), el menú **lo dice** (`avisos`) y recomienda consultarlo: nunca se finge que cuadra. Cada aviso lleva su **tipo**: `seguridad` (los motivos de C-NUT-SEG-2, la tensión alta y, con el riñón, los días que no cuadran), `objetivo` (días lejos de la energía o la proteína; solo culpa a «tus preferencias y alergias» si las hay; con TCA, sin hablar de energía ni de proteína), `frecuencia` (pescado o legumbres por debajo del mínimo con lo permitido) y `variedad` (platos repetidos). Las pantallas enseñan aparte los de seguridad.
- **C-NUT-MENU-7** **Determinista**: misma semana, semilla, persona, objetivo y preferencias → mismo menú (las pruebas lo usan). «Otro menú» cambia la semilla.

## C-NUT-CAMBIO · Cambiar un plato

- **C-NUT-CAMBIO-1** Se propone otro de la **misma comida y el mismo tipo** (único, primero o segundo), con la ración ajustada para que la **energía quede a ±15 %** y la **proteína a ±25 % (o ±8 g)** del que había; sin alérgenos ni platos rechazados, sin repetir en la semana, sin repetir la proteína del otro plato principal del día, sin pasar de un huevo al día y **sin romper las frecuencias** (si quitar unas lentejas deja la semana con menos de 3 legumbres, el cambio es otra legumbre; igual con el pescado y el azul; nunca más de 2 de carne roja). Tocando otra vez se pasa a la siguiente alternativa.

## C-NUT-COMPRA · Lista de la compra

- **C-NUT-COMPRA-1** Suma los gramos de la semana (o de los días elegidos), ya con los cambios de ingrediente, y los agrupa por secciones: frutería, carnicería, pescadería, charcutería y quesos, lácteos y huevos, panadería, despensa, congelados y básicos de casa.
- **C-NUT-COMPRA-2** Redondea a **unidades de compra**: piezas (3 cebollas, ≈ 410 g), paquetes, latas, botes y bricks («1 paquete de 500 g, usas 280 g»), y a granel de 50 en 50 g (carne, pescado) o de 250 en 250 g. Los básicos (sal, especias, café) salen sin cantidad.

## C-NUT-REC · Recetario

- **C-NUT-REC-1** Recetas **propias** en el estilo de C-NUT-0-3, escritas para la app (ningún texto copiado de menús o libros de terceros). Al menos 150, repartidas entre desayunos, comidas, meriendas y cenas, con legumbres, arroces, pastas, cremas, guisos, pescado blanco y azul, marisco, aves, cerdo magro, ternera, huevos, tofu, tempeh y seitán, opciones vegetarianas y veganas en cada comida, platos de temporada y algunos de otras cocinas (mexicana, india, libanesa, china, italiana, marroquí, griega).
- **C-NUT-REC-2** Cada receta: nombre, comidas en que encaja, tipo de plato, proteína principal, ingredientes en gramos por ración, 3-6 pasos, tiempo y dificultad. Los **macros se calculan** de los ingredientes (`js/areas/nutricion/recetario.js`), nunca se escriben a mano.
- **C-NUT-REC-3** Los ingredientes (`js/datos/alimentos.js`) llevan kcal, proteína, hidratos disponibles, grasa y fibra por 100 g de **BEDCA** y las tablas de Moreiras, y de **USDA FoodData Central** para lo que no está en ellas; además alérgenos, origen, grupo, sección y unidad de compra. Una prueba comprueba que kcal ≈ 4·P + 4·H + 9·G + 2·fibra (para atrapar erratas). Revisados en el PR 68: mejillones cocidos (USDA, 172 kcal, 23,8 g de proteína, 4,5 g de grasa), salmón ahumado (BEDCA, 183 kcal, 21 g de proteína, 11 g de grasa) y puerro (BEDCA, 29 kcal); la fuente va comentada en cada línea.

## C-NUT-DATOS · Datos guardados

- **C-NUT-DATOS-1** Todo vive en el móvil, como el resto: `S.nutricion` en `pipos4`, opcional. La forma de `pipos4` no cambia.
- **C-NUT-DATOS-2** Forma (`js/areas/nutricion/forma.js`): `{ v: 1, activo, comidas, dieta, sinLactosa, alergias, evitar, gustos, lactancia? (true o false), renal?, tca?, semilla, recientes, menu, compra?, desdeComida? }`; el menú guarda además `seg` (C-NUT-SEG-5, 7 y 8), los avisos con su tipo y, desde las pantallas, `motivos?` (los motivos de seguridad de C-NUT-SEG-2 con que se montó, para rehacerlo si cambian) y, con la IA, `fuente?`, `ia?` e `iaFallo?` (C-NUT-IA-8), y con el menú para los dos, `juntos?` (C-NUT-JUNTOS-8). `compra`: lo tachado en la lista de la compra y de qué semana (parte 2); `desdeComida: ['diabetes']`: la diabetes de Perfil › Salud la marcó Comida, para quitarla si se desmarca allí. Los códigos de los alérgenos viven en `js/datos/constantes.js`, para que el guardado no cargue los datos de los alimentos. El menú guarda solo receta y factor por plato y complemento y unidades por extra: los gramos salen del recetario. Pasa por el normalizador (copias a archivo y en la nube, espejo y carga); lo que no lleve `v: 1` (p. ej. restos de versiones anteriores) se descarta. Los cambios con motivo `nutricion` disparan la copia en la nube como los del perfil.

## C-NUT-IA · El menú con la IA (parte 3)

Solo en la versión completa. La IA aporta el **criterio** (qué plato va cada día, la variedad, la estación, los días de entreno); la seguridad, las raciones y las frecuencias las sigue garantizando el motor por reglas, que además es el respaldo de todo.

- **C-NUT-IA-1** **La IA elige, no inventa.** Recibe los candidatos que el motor ya ha filtrado como seguros para esa persona (`candidatas()` de `motor.js`: alergias, dieta, sin lactosa o gluten, «no lo quiero», platos rechazados, embarazo y tensión alta) y devuelve, por id, qué plato va en cada comida de cada día, más una nota corta por día y un resumen. No escribe recetas, cantidades ni complementos.
- **C-NUT-IA-2** **Contexto mínimo** (`cuerpoMenu()` de `propuesta.js`): las comidas del día, la estación, el tipo de día de entreno de la semana si hay plan (fuerza, suave, piscina o descanso, y pierna, torso o completo; ningún texto del usuario), los platos de la semana pasada y los candidatos (id, nombre, comidas, tipo de plato, proteína principal, minutos, estación, cocina, «me gusta»). Con cifras, además la meta y la energía y la proteína del día y de la ración base de cada plato. **Nada** de nombre, edad, peso, altura, sexo ni datos de salud. Lo que llega va en `<datos>` y el prompt dice que son datos, nunca instrucciones.
- **C-NUT-IA-3** **Validador único** (`menuConPropuesta()` de `propuesta.js`). Cada hueco se comprueba con las reglas del motor: id de un candidato de esa comida; plato único, o primero y segundo (no dos con huevo ni dos procesados); sin repetir en la semana; como mucho un plato con huevo al día; comida y cena sin la misma familia ni la misma clase. Un hueco que no vale se cambia por el del menú de reglas (o por el primer candidato que valga) y se cuenta. Después se arreglan las frecuencias de C-NUT-FREC-1 hueco a hueco (máximos siempre; mínimos, los de AESAN o lo que alcance el menú de reglas con lo permitido). Las raciones, el café, la fruta y los complementos los pone el motor (`racionarSemana()`, el mismo afinado de C-NUT-MENU-4). Toda respuesta pasa por la misma limpieza (`propuestaDeIA()` y `limpiarNota()`), sin atajos. El arreglo de frecuencias cuenta con lo ya calculado de cada candidato y corta en cuanto haría falta cambiar más de un tercio de los huecos: con una propuesta mala tarda unas decenas de milisegundos en un PC (objetivo: menos de 100). **Se queda el menú de reglas entero** si la IA no responde, responde algo que no es JSON válido, cambia más de un tercio de los huecos, las frecuencias no se arreglan o quedan más días fuera de C-NUT-MENU-5 que con las reglas.
- **C-NUT-IA-4** **Servidor**: el modo `menu` de `/api/entrenador` (prompt y saneado en `api/_menu.js`), con la misma puerta (`APP_CODE`), freno de intentos, modelo y configuración, respuesta en vivo (SSE) y segundo plano en Netlify que la sesión y el plan. Cupo diario propio: **15 menús** (`CUPO_IA_MENUS`); pasado, 429 y la app hace el menú con sus reglas. El servidor sanea el cuerpo (listas, textos, enums, como mucho 400 candidatos), pide un JSON con esquema y quita los ids que no son de los candidatos. El prompt del menú es solo de la nutrición: el del entrenador no cambia (decisión 26 fuera de esta sección).
- **C-NUT-IA-5** **Seguridad en los textos.** Con TCA (C-NUT-SEG-4) va otro prompt, sin peso, energía, objetivos ni cifras, que **no pide ningún texto** (resumen y notas vacíos); el móvil no manda objetivo ni cifras de los platos y el servidor las quita si llegaran. Con TCA **no se enseña ningún texto de la IA**, diga lo que diga: el servidor vacía notas y resumen, el móvil los vuelve a vaciar (`propuestaDeIA()` con `sinCifras`) y la pantalla solo pone «Menú elegido por la IA». No depende de un filtro de palabras. Sin TCA, el prompt prohíbe cifras, peso, cuerpo, figura y salud, y las notas y el resumen pasan por `limpiarNota()`, que **quita la nota entera** (nunca a medias) si habla de energía o peso (kcal, calorías, kilos, gramos, IMC, adelgazar, perder, «bajar de», déficit, grasa, figura, definir, «light», compensar…), de salud (embarazo, lactancia, tensión, riñón, diabetes, colesterol, medicación, diagnósticos), de suplementos, batidos, ayunos o comer menos, lleva enlaces o habla de instrucciones, del sistema o de la app, o es demasiado larga. Una nota solo se enseña si el día sigue con los platos para los que se escribió (`firmas`).
- **C-NUT-IA-6** **Pantalla.** El primer menú de cada semana, «Otro menú para esta semana» y «Reintentar con IA» lo piden a la IA: mientras, «Preparando tu menú…» con lo que lleva y «Hacerlo ya con la app» (cancela y sale el de reglas al momento). Rehacerlo porque cambian las alergias, la dieta, los gustos o la salud es siempre por reglas, al momento (y descarta una petición en curso: lo que vuelva de ella no se guarda nunca). Si lo que decide el menú cambia por otro camino mientras la IA piensa (Perfil › Salud, una copia importada, otra pestaña), la respuesta no se guarda tal cual: se compara la huella (`huellaMenu()`: preferencias, «no lo quiero», gustos, comidas, cuidados, objetivo, TCA y semana) y, si no coincide, la misma propuesta se vuelve a validar con los datos de ahora (`revalidar()`). La semilla de «Otro menú» solo se guarda cuando llega el menú; si la app se recarga o se cierra a media petición, no se guarda nada (sigue el menú de antes y se puede volver a pedir). Los platos marcados «No me gusta» o «No lo quiero» no rehacen la semana: se cambian al momento en todos sus huecos y, si no hay otro parecido, se quedan a propósito (se avisa). Quién lo ha hecho, discreto: «Menú elegido por la IA» (y cuántos platos ha cambiado la app), o «Menú hecho por la app porque…» con el motivo (sin código, sin conexión, tope diario, la IA no respondió o no propuso un menú válido), «Reintentar con IA» si tiene sentido y el enlace a Perfil › Ajustes si falta el código. Sin código de acceso no se llama a la IA.
- **C-NUT-IA-7** **Versión libre**: igual que en la parte 2: ninguna llamada a `/api`, ni la palabra IA, y el menú siempre por reglas.
- **C-NUT-IA-8** **Guardado** (C-NUT-DATOS-2): el menú puede llevar además `fuente: 'ia'`, `ia: { firmas, resumen?, dias?, ajustados? }` (las firmas son los ids de los platos de cada día, para saber si una nota sigue valiendo) e `iaFallo: { motivo }`. La forma de `pipos4` no cambia.

## C-NUT-JUNTOS · El menú para los dos

**Aprobado por Víctor el 10-12-2026** (C-NUT-JUNTOS-1 a 9). Solo en la versión completa y con la pareja emparejada en «Entrenar juntos» (`docs/criterio.md` § 24, C-JUNTOS-10). La **comida y la cena** de la semana llevan los **mismos platos para los dos**, así se cocina una vez; **cada móvil pone sus raciones**. El desayuno, la media mañana y la merienda siguen siendo de cada uno. Lo implementan `js/areas/nutricion/comun.js` (funciones puras) y `js/areas/nutricion/juntos.js` (publicar, leer y el estado del móvil).

- **C-NUT-JUNTOS-1** **Mismo emparejamiento, mismo documento.** Nada nuevo en el servidor: el documento cifrado de cada móvil (C-JUNTOS-2) lleva además la clave `menu` (C-JUNTOS-10); `js/areas/entrenador/juntos.js` solo ofrece un enganche (`anexoJuntos`) para añadirla y leer la de la pareja. Una versión anterior de la app la ignora. Estado local en `localStorage['pipos4-juntos-menu']`, fuera de `pipos4` y de las copias (como el emparejamiento): `{ v, apagado?, par, suyo: { doc, t } | null, sinMenu?, mio: { semana, vuelta, no, ia? } }`.
- **C-NUT-JUNTOS-2** **Lo que se publica, y nada más**: los **ids de las recetas de comida y cena que esa persona puede comer** (sus candidatas: ya sin alergias, dieta, sin lactosa o gluten, «no lo quiero», platos rechazados ni los cuidados de embarazo, tensión alta y riñón), en códigos de 5 símbolos para que quepan en el documento (unos 700 caracteres con todas las recetas); la semana; la **vuelta** de «Otro menú»; las huellas de los platos comunes que su validador ha rechazado; y, si su IA eligió, sus platos de comida y cena (en códigos). **Nada de salud, cifras, pesos, objetivos ni el motivo por el que falta una receta** (con TCA tampoco hay ninguna cifra que publicar). Lo que llega del otro móvil se normaliza como datos no fiables (forma estricta; un código que este móvil no conoce, p. ej. de otra versión del recetario, se ignora). Con «Menú compartido» desactivado, o sin Comida activa, no se publica nada de esto.
- **C-NUT-JUNTOS-3** **Los platos comunes**, con una función **pura, simétrica y determinista** (`resolverComun`, f(a, b) = f(b, a)), como la semana común: los dos móviles llegan a lo mismo sin coordinarse. Salen de la **intersección** de las dos listas (así se respetan las alergias, la dieta, el riñón, el embarazo, la tensión alta y los gustos de **los dos**). Por reglas, con el motor de siempre (`montarSemana`) restringido a la intersección en comida y cena, con un **objetivo neutro** (la elección no depende de la energía ni de la proteína de nadie), 3 comidas, la semana y una **semilla de la pareja** (sale del código; nunca del nombre) más la vuelta; el reparto (C-NUT-FREC-2) es el de la dieta que admite la intersección (con todo, vegetariana o vegana: sin carne ni pescado en común, el de «con todo» la llenaría de legumbre). Los platos comunes tienen que cumplir (`cumpleComun`): plato único o primero y segundo, **sin repetir** en la semana (C-NUT-VAR-1), como mucho un plato con huevo al día, comida y cena sin la misma clase ni familia (C-NUT-VAR-2) y las frecuencias de **AESAN** de C-NUT-FREC-1 con los **máximos más estrictos** (procesada como mucho 1, como con la tensión alta, C-NUT-SEG-7): legumbre ≥ 4, pescado 3-4 y azul 1-2 si la intersección los tiene, carne ≤ 3, roja ≤ 1, huevo ≤ 4. Con menos platos de lo normal el motor no siempre llega a la primera: se prueban hasta 10 semillas derivadas, siempre en el mismo orden. Con **menos de 14** platos en común, o si ninguna prueba cumple, no hay menú común.
- **C-NUT-JUNTOS-4** **Con la IA.** Cuando un móvil pide el menú a la IA estando emparejados, la IA recibe, para comida y cena, **solo los platos de la intersección** (C-NUT-IA-2 sin más cambios). Lo que elige pasa por el validador de ese móvil (C-NUT-IA-3) y, si cumple C-NUT-JUNTOS-3, su comida y su cena se **publican** atadas a la base (la intersección, la semana y la vuelta). La otra app la **adopta sin volver a llamar a la IA**. Para no elegir cada uno algo distinto, la elección de una IA para esa misma base **manda sobre la de reglas**; si las dos IA eligieron a la vez, vale la de **huella menor** (las dos apps eligen la misma; la otra se cambia en la siguiente sincronización). «Otro menú» sube la vuelta (manda la mayor de las dos): cambia la comida y la cena **para los dos** (se avisa al confirmar).
- **C-NUT-JUNTOS-5** **Cada uno, su validador y sus raciones.** Cada móvil pasa los platos comunes por **su** validador (`menuConPropuesta` con `fijos: ['comida', 'cena']`): se comprueban antes que el resto del día y **nunca se cambian**; los arreglos de frecuencias solo tocan su desayuno y su merienda (p. ej. sin huevo en el desayuno si ya lo lleva la cena). Las raciones y los complementos los pone su motor (`racionarSemana`), con sus suelos y techos de energía y proteína (embarazo, lactancia, riñón, C-NUT-SEG-8) y sus avisos intactos, y con las mismas condiciones de C-NUT-IA-3 (no más días fuera de C-NUT-MENU-5 ni más límites duros rotos que con su menú de reglas). Si **no pasan su validador**, ese móvil **rechaza** esos platos (publica su huella) y **los dos** pasan a la siguiente opción (la de reglas, si la rechazada era la de una IA) o a su menú propio. **Nunca se sirve a nadie algo que su validador rechace** (C-NUT-IA-*).
- **C-NUT-JUNTOS-6** **Pantalla.** En Comida, solo estando emparejados, una **línea discreta** bajo la semana («Menú compartido con tu pareja: la comida y la cena son las mismas para los dos, cada uno con sus raciones.», con «elegidas por la IA» si es el caso) y una marca **«Para los dos»** en la comida y la cena comunes. Cambiar un plato común a mano es solo para ese móvil (la hoja de cambiar lo dice) y quita su marca. En Ajustes de comida, el interruptor **«Menú compartido con tu pareja»** (encendido por defecto): al apagarlo vuelve el menú propio. Sin pantallas nuevas.
- **C-NUT-JUNTOS-7** **Nunca falla ni espera.** Si la pareja aún no ha abierto Comida con el mismo código, no la usa, tiene el menú compartido desactivado, la intersección es pequeña o alguien rechaza los platos comunes, cada uno tiene **su menú** y la línea lo dice sin alarmar («esperando a que abra Comida», «ahora no comparte su menú», «esta semana no hay bastantes platos que os valgan a los dos», «no hay un menú común que encaje con los dos»). Si la pareja aún no ha abierto la app esta semana, valen sus candidatas de la semana anterior (supuestas, sin su vuelta ni sus rechazos). Cuando llega algo nuevo de la pareja (la sincronización de C-JUNTOS-9) o se empareja, se deja o se apaga, el menú se rehace **al momento con las reglas**, también fuera de Comida. Un fallo de red deja el último menú común sabido. Si un cambio de preferencias de cualquiera de los dos cambia la intersección, los platos comunes se recalculan para los dos.
- **C-NUT-JUNTOS-8** **Guardado.** El menú lleva además, opcional, `juntos: { h, f: [7 × 'ids de la comida|ids de la cena'], ia? }`: la huella de los platos comunes con que se montó (si deja de ser la que toca, se rehace) y cuáles eran (para la marca). La forma de `pipos4` no cambia; una versión anterior lo quita al normalizar.
- **C-NUT-JUNTOS-9** **Decisiones aprobadas por Víctor (10-12-2026).** (1) Se comparte la lista de recetas que le valen a cada uno para la comida y la cena aunque permita deducir algo (p. ej. que nunca haya pescado); Perfil › Entrenar juntos lo dice. (2) Si uno de los dos es vegetariano o vegano, la comida y la cena comunes lo son (sale solo de la intersección). (3) Si cualquiera cambia sus preferencias y cambia la intersección, los platos comunes se recalculan para los dos, también los de los días ya pasados de la semana. (4) Si las dos IA eligen a la vez, el menú de uno cambia en la siguiente sincronización (C-NUT-JUNTOS-4). (5) El interruptor «Menú compartido con tu pareja» es de cada móvil.

## C-NUT-TEXTO · Dónde se habla de comida

- Solo en la sección de nutrición (`js/areas/nutricion/`, `js/datos/alimentos.js`, `js/datos/recetas.js` y, en la parte 3, su IA). El entrenador, el plan, Progreso, el check-in y la IA del entrenamiento siguen sin consejos de comida, dieta, calorías ni suplementos (decisión 26, que se mantiene fuera de esta sección). `tests/sin-comida.test.mjs` lo comprueba.

## Fuentes

- Mifflin MD, St Jeor ST y otros. *A new predictive equation for resting energy expenditure in healthy individuals*. Am J Clin Nutr 1990;51:241-7.
- Jäger R y otros. *International Society of Sports Nutrition position stand: protein and exercise*. JISSN 2017;14:20.
- Thomas DT, Erdman KA, Burke LM. *ACSM, Academy of Nutrition and Dietetics y Dietitians of Canada: Nutrition and athletic performance*. Med Sci Sports Exerc 2016;48:543-68.
- Morton RW y otros. *A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains*. Br J Sports Med 2018;52:376-84.
- Helms ER y otros. *A systematic review of dietary protein during caloric restriction in resistance trained lean athletes*. Int J Sport Nutr Exerc Metab 2014;24:127-38.
- Ikizler TA y otros. *KDOQI Clinical Practice Guideline for Nutrition in CKD: 2020 Update*. Am J Kidney Dis 2020;76(3 Supl 1):S1-S107.
- EFSA. *Dietary Reference Values for nutrients* (proteína 2012, agua 2010, hidratos y fibra 2010, grasas 2010) y *Scientific Opinion on Dietary Reference Values for energy*, EFSA Journal 2013;11(1):3005 (embarazo y lactancia).
- AESAN. *Recomendaciones dietéticas sostenibles y de actividad física para la población española*, 2022. Y recomendaciones de consumo de pescado por el mercurio (embarazo, lactancia, infancia).
- Reglamento (UE) 1169/2011, anexo II (alérgenos).
- BEDCA (Base de Datos Española de Composición de Alimentos); Moreiras O y otros, *Tablas de composición de alimentos*; USDA FoodData Central.
- OMS. *Healthy diet*, hoja informativa (≥ 400 g de fruta y verdura al día).
