# DBK a Waveform

CLI sin dependencias para recuperar audio de respaldos compatibles de la **Korg D3200** y crear proyectos para **Tracktion Waveform 14**. Trabaja íntegramente en local.

## Uso

Requiere Node.js 20 o posterior. Desde el repositorio:

```powershell
node cli.cjs --output "./Proyectos" "./Cancion.DBK" "./Otra cancion.DBK"
node cli.cjs --dry-run --json "./Cancion.DBK"
```

Con npm, puedes instalar el comando desde el repositorio clonado:

```powershell
npm install -g .
dbk-to-waveform --help
```

En Waveform, abre **Projects → Open Project**, selecciona la **carpeta del proyecto** y abre la edición. Conserva la carpeta `Imported` junto a la edición para que Waveform encuentre el audio.

La CLI crea una carpeta por canción y se detiene para esa canción si el destino ya existe. Puede continuar con los demás argumentos. `--dry-run` valida sin escribir. `--json` devuelve `results` y `errors`; los códigos de salida son 0 (correcto), 1 (alguna conversión fallida) y 2 (uso incorrecto).

## Interfaz gráfica para Windows

Desde el repositorio clonado, abre **Abrir GUI.cmd** con doble clic. El lanzador compila la ventana con .NET Framework y la abre. Si tienes el paquete ya compilado, extrae el ZIP completo y abre **dbk-to-waveform-gui.exe**. El ZIP autónomo para Windows x64 incluye Node.js en la carpeta runtime. La ejecución desde el repositorio clonado también admite Node.js 20 o posterior en PATH.

1. Pulsa **Añadir archivos** y elige uno o varios DBK.
2. Elige la **carpeta de destino**.
3. Pulsa **Validar** para comprobarlos sin escribir, o **Convertir** para generar los proyectos.
4. Consulta **Resultado** y usa **Abrir destino** para localizar los proyectos.

La ventana ejecuta la misma CLI con salida JSON. Los respaldos y los proyectos se procesan en el ordenador.

## Formato comprobado

- Backups de una canción en un solo DBK, PCM de **16 bits a 44,1 kHz**, con el mapa de tempo **120 BPM** comprobado por el extractor. Se rechazan archivos truncados, formatos sin verificar y estructuras incompatibles. Máximo de 256 bloques de audio.
- Conserva las pistas y tomas virtuales, los límites y la posición temporal de los clips. Cuando el máster L/R de la toma A forma un par de clips completos y alineados, crea un máster estéreo y silencia las demás pistas de inicio. Si no puede formar el par, conserva las pistas del máster por separado.
- La mezcla impresa en el máster se conserva como audio. Los ajustes del mezclador, los efectos y la automatización no se recrean como controles editables.
- El repositorio incluye código y pruebas con datos sintéticos. Los respaldos y las grabaciones utilizados en la validación real permanecen en local.

## Pruebas

```powershell
node --test
```
