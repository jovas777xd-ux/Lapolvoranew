"use strict";

// New Pólvora — sincronización pública (ACTIVAR SOLO tras importar datos en Supabase).
// No cambia el diseño, las imágenes originales, los filtros, el carrito ni WhatsApp.
(async function sincronizarNewPolvora() {
  const cliente = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  const contenedor = document.querySelector("#productGrid");
  const contador = document.querySelector("#resultCount");
  const originales = new Map(products.map(p => [p.id, p]));
  const escapar = (texto) => String(texto ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
  const avisar = (mensaje) => {
    products.splice(0, products.length);
    exclusiveProductIds.splice(0, exclusiveProductIds.length);
    if (contenedor) {
      contenedor.replaceChildren();
      const elemento = document.createElement("p");
      elemento.setAttribute("role", "status");
      elemento.textContent = mensaje;
      contenedor.appendChild(elemento);
    }
    if (contador) contador.textContent = mensaje;
  };
  if (!cliente) {
    avisar("No se pudo conectar al catálogo. Actualiza la página.");
    return;
  }

  // productImageSrc del original codifica nombres de archivo.
  // Conservar ese comportamiento y aceptar nuevas fotografías HTTPS de Supabase.
  const obtenerFoto = window.productImageSrc;
  window.productImageSrc = function(producto) {
    const imagen = String(producto.image || "");
    if (/^https:\/\//i.test(imagen)) return imagen;
    if (imagen.startsWith("data:image/")) return imagen;
    return obtenerFoto(producto);
  };

  try {
    const filas = [];
    for (let desde = 0; desde < 10000; desde += 500) {
      const { data, error } = await cliente.from("newpolvora_productos")
        .select("id,codigo,nombre,categoria,precio,descripcion,imagen,video,destacado")
        .eq("activo", true)
        .order("id", { ascending: true })
        .range(desde, desde + 499);
      if (error) throw error;
      filas.push(...(data || []));
      if (!data || data.length < 500) break;
    }
    const exclusivosActuales = [];
    const visibles = filas.map(fila => {
      const m = /^NP-ORIG-(\d+)$/.exec(String(fila.codigo || ""));
      const idOriginal = m ? Number(m[1]) : null;
      const original = idOriginal ? originales.get(idOriginal) : undefined;
      const id = original ? idOriginal : 10000 + Number(fila.id);
      const categoria = String(fila.categoria || "catalogo").toLowerCase();
      if (categoria === "exclusivos") exclusivosActuales.push(id);
      const imagenRegistrada = String(fila.imagen || "").trim();
      const imagenSegura = /^https:\/\//i.test(imagenRegistrada) ? imagenRegistrada
        : !/[\/\\]|\.\./.test(imagenRegistrada) ? imagenRegistrada : "";
      return {
        id,
        name: escapar(fila.nombre || original?.name || "Producto"),
        category: escapar(categoria),
        categoryLabel: escapar(original?.categoryLabel || (categoria === "exclusivos" ? "Exclusivos de La Pólvora" : categoria === "baterias" ? "Baterías" : "Catálogo")),
        description: escapar(fila.descripcion || original?.description || "Consulta precio y disponibilidad."),
        image: imagenSegura || original?.image || "data:image/svg+xml," +
          encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#111"/><text x="300" y="400" font-size="28" fill="white" text-anchor="middle">Sin fotografía</text></svg>'),
        video: /^https:\/\//i.test(String(fila.video || "")) ? String(fila.video) : "",
        symbol: original?.symbol || "🎆",
        ...(fila.precio == null ? {} : { price: Number(fila.precio) })
      };
    });
    products.splice(0, products.length, ...visibles);
    exclusiveProductIds.splice(0, exclusiveProductIds.length, ...exclusivosActuales);
    // Retirar artículos que hayan sido ocultados o borrados del carrito local.
    cart = cart.filter(item => products.some(producto => producto.id === item.id));
    saveCart();
    currentPage = 1;
    renderProducts();
    if (!visibles.length) avisar("Por ahora no hay productos disponibles.");
  } catch (error) {
    console.error("No se pudo cargar el inventario de New Pólvora:", error);
    avisar("No se pudo cargar el catálogo actualizado. Recarga la página.");
  }
})();