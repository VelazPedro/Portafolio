/** rel para todo enlace que abre en pestaña nueva (evita window.opener y no filtra Referer). */
export const EXTERNAL_REL = 'noopener noreferrer'

/** true si el href apunta fuera del documento (http/https/protocol-relative). */
export function isExternalHref(href: string | undefined): boolean {
  if (!href) return false
  return /^(https?:)?\/\//i.test(href.trim())
}

/**
 * Atributos para un <a> del README renderizado. Los enlaces externos abren en
 * pestaña nueva con rel seguro; anclas y rutas relativas quedan como están
 * (rehype-sanitize ya descartó javascript: y similares antes de llegar acá).
 */
export function linkAttrs(href: string | undefined): { target?: '_blank'; rel?: string } {
  return isExternalHref(href) ? { target: '_blank', rel: EXTERNAL_REL } : {}
}
