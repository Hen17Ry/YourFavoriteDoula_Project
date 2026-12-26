/** Son parcours est en pause : son espace devient très calme. Écrit par le contrôle d'accès, à chaque changement de page. */
export const usePaused = () => useState('paused', () => false)
