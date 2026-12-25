import fr from './locales/fr.json' with { type: 'json' }

/**
 * Les textes voyagent avec le code de la page. Chargés par une requête à part, ils étaient remplacés par leurs clés
 * (« auth.email.title ») dès que cette requête échouait : réseau instable, ou page quittée trop vite dans Safari.
 */
export default { messages: { fr } }
