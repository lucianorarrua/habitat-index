# Taxonomía de Tipos de delito — borrador v0

> Estado: **borrador para revisión**. Cuando se apruebe, pasa a ser un archivo de datos versionado en `packages/shared` y este documento queda como explicación de la metodología.

Inspirada en las categorías del SNIC (Sistema Nacional de Información Criminal), recortada a lo que importa para quien elige dónde vivir: delitos que ocurren en un lugar del espacio urbano y que afectan la sensación de seguridad de quien vive cerca. La **Gravedad** va de 1 (leve) a 10 (máxima).

| Código | Tipo de delito | Gravedad | Ref. SNIC | Notas |
|---|---|---|---|---|
| `homicidio` | Homicidio doloso | 10 | 1 | Incluye femicidios en vía pública. |
| `abuso_sexual_con_acceso` | Abuso sexual con acceso carnal | 9 | 10 | |
| `herido_arma_fuego` | Ataque con arma de fuego con heridos | 8 | 2 | Tentativa de homicidio, "baleado". |
| `robo_con_lesiones` | Robo con lesiones graves | 8 | 17 | |
| `secuestro` | Secuestro o privación ilegítima de la libertad | 8 | 14, 21 | |
| `entradera` | Robo en vivienda con moradores | 7 | 15 | Entradera, escruche con gente adentro. |
| `otros_abusos_sexuales` | Otros abusos sexuales | 7 | 11 | |
| `balacera_sin_heridos` | Disparos sin heridos | 6 | 22 | Balaceras intimidatorias contra frentes, tiros al aire en conflictos. |
| `robo_con_arma` | Robo con arma | 6 | 15 | Arma de fuego o blanca. |
| `lesiones` | Lesiones dolosas | 5 | 5 | Golpizas, riñas, apuñalados sin robo. |
| `extorsion` | Extorsión | 5 | 21 | Amenazas a comercios con exigencia de pago. |
| `venta_estupefacientes` | Punto de venta de drogas | 5 | 28 | Búnker, kiosco narco; se fecha con el allanamiento. |
| `robo` | Robo sin arma | 4 | 15 | Arrebato, motochorros, con violencia o intimidación sin arma. |
| `robo_vehiculo` | Robo o hurto de vehículo | 3 | 15, 19 | Autos, motos, bicicletas. |
| `usurpacion` | Usurpación | 3 | 21 | |
| `hurto` | Hurto | 2 | 19 | Sin violencia: escruche en casa vacía, robo de cables o medidores. |
| `tentativa_robo` | Tentativa de robo o hurto | 2 | 16, 18, 20 | |
| `amenazas` | Amenazas | 2 | 13 | Solo las que ocurren en un lugar identificable. |
| `danos` | Daños | 1 | 21 | Vandalismo. |
| `otro` | Otro | — | — | No entra en el índice; queda **pendiente de revisión**. |

## Excluidos

No son **Hechos** aunque sean delitos, porque no dicen nada de un lugar del **Núcleo urbano**:

- Accidentes viales y homicidios o lesiones culposas.
- Suicidios.
- Estafas telefónicas o virtuales.
- Delitos contra el honor, la administración pública, la fe pública y el orden económico.
- Tenencia o portación de armas detectada en un control (salvo que revele otro tipo de la tabla).

## Preguntas abiertas para la revisión

1. **Violencia intrafamiliar** (lesiones o amenazas dentro del hogar). ¿Cuenta? Es grave, pero no habla del riesgo de la calle para un vecino. Propuesta: excluir, salvo que termine en `homicidio`.
2. ¿Las gravedades del medio (4 a 6) separan bien lo que un vecino percibe como distinto?
3. ¿`robo_vehiculo` debería separar autos de motos y bicicletas?
