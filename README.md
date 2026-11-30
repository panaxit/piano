# Biblioteca de piano

El reproductor de [piano.panax.io](https://piano.panax.io/) lee partituras XML desde un manifiesto XOver o desde un archivo local. GitHub Pages sirve el reproductor desde la rama `main`. El catálogo y las partituras se administran por separado.

## Cargar una pieza

Abre **Biblioteca**, introduce la dirección del manifiesto, pulsa **Cargar** y selecciona la pieza. También puedes indicar un identificador que comience con `#` e importar un XML local. El reproductor utiliza Storehouse para guardar recursos en el navegador.

## Practicar

- Los controles permanecen al pie de la pantalla. La barra de frases centra la frase activa y marca su avance. Selecciona una frase para ir a su comienzo. La línea de tiempo permite desplazarte dentro de la pieza.
- En **Compases**, pulsa un compás para ir a su primer pulso. En piezas de acompañamiento aparecen los acordes definidos por el XML. **Ver todos** abre el recorrido completo.
- Activa **Repetir esta frase** para practicar en bucle. Al seleccionar otra frase, el bucle pasa a esa sección.
- **Ver partitura** muestra las frases en una hoja continua. La siguiente aparece por debajo a medida que avanza la interpretación. El margen inferior permite subir también el último sistema hasta el encabezado. **Ver teclado** recupera las teclas interactivas. El teclado se centra en las notas utilizadas por las manos y la guía vocal activas. Puedes cambiar de vista durante la reproducción. Al abrir el visor se preparan todas las frases y aparece la hoja completa. Puedes recorrerla con el desplazamiento antes de reproducir, incluso si repites una sola frase. Toca un compás en cualquiera de las dos claves para ir a su inicio. Si la pieza está sonando, sigue desde ese punto. Durante la preparación se indica el avance. Durante la interpretación, el sistema activo se alinea arriba, debajo del encabezado. Si repites una frase, su entrada aparece debajo de la salida y al volver a ella el visor salta directamente.
- La cuenta previa dura dos segundos por defecto. Ajusta la espera antes de tocar en **Reproducción** y la de los saltos de frase y repeticiones en **Compases**. Usa 0 si quieres empezar de inmediato. El botón **−3 s** retrocede tres segundos al tempo actual. Su duración se configura por separado en **Reproducción**.
- **Reproducción** reúne el tempo, su restablecimiento y el volumen. **Ajustes** permite elegir registro, acompañamiento, golpes y, si la pieza la incluye, guía vocal. Las casillas junto al teclado y en **Ajustes** activan cada mano por separado. Con una sola mano activa, el teclado muestra su registro. Si desactivas ambas, puedes recorrer la partitura en silencio y tocar el teclado manualmente.
- En **Ajustes → Nombres en la partitura**, elige ambas claves, solo sol, solo fa u ocultos. La partitura indica las notas simultáneas con su octava mientras suenan. El navegador recuerda la preferencia.
- En **Ajustes → Información del encabezado** puedes elegir el título, el subtítulo, la posición y las notas. **Ocultar todo** cede esa franja a la partitura o al teclado. El navegador recuerda tu selección.
- **Pantalla completa** amplía el espacio de práctica en navegadores compatibles. Pulsa de nuevo el control o usa Escape para salir.

## Desarrollo local

Desde la carpeta del reproductor, ejecuta `python -m http.server 8000 --bind 127.0.0.1` y abre `http://127.0.0.1:8000/` en el mismo dispositivo. La aplicación es estática. La reproducción y los controles están en `index.html`, y `score-view.js` genera la notación a partir de los eventos de ambas manos.
