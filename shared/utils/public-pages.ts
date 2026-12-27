/** Les seules pages proposées aux moteurs de recherche. Tout le reste est « noindex » : voir server/plugins/robots.ts. */
export const PUBLIC_PAGES = ['/', '/reserver', '/signes-alerte', '/charte', '/mentions-legales', '/confidentialite', '/conditions-de-vente']

/** Les pages ci-dessus, plus celles qui n'existent que si un contenu est publié : la route répond 404 sinon. */
export const isPublicPage = (path: string) => PUBLIC_PAGES.includes(path) || path === '/doulas' || /^\/articles(?:\/[a-z0-9-]{1,100})?$/.test(path)
