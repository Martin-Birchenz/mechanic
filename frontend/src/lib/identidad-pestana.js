// Cambia el título y el ícono de la pestaña mientras se ve la página de un taller,
// y los devuelve a los de GestoCar al salir.
export function aplicarIdentidadPestana({ titulo, icono }) {
  const previoTitulo = document.title;
  const links = Array.from(document.querySelectorAll('link[rel="icon"]'));
  const previos = links.map((l) => ({ l, href: l.getAttribute("href"), type: l.getAttribute("type") }));
  if (titulo) document.title = titulo;
  if (icono) {
    links.forEach((l) => {
      l.setAttribute("href", icono);
      l.removeAttribute("type");
      l.removeAttribute("sizes");
    });
  }
  return () => {
    document.title = previoTitulo;
    previos.forEach(({ l, href, type }) => {
      if (href) l.setAttribute("href", href);
      if (type) l.setAttribute("type", type);
    });
  };
}
