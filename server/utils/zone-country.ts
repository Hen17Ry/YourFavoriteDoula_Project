/** Pays probable d'un fuseau, pour un compte créé à l'achat. La mère le corrige dans « Mon compte ». */
const COUNTRIES: Record<string, string> = {
  'Europe/Paris': 'FR', 'Europe/Brussels': 'BE', 'Europe/Zurich': 'CH', 'Europe/Luxembourg': 'LU', 'Europe/Monaco': 'MC', 'Europe/London': 'GB', 'Europe/Berlin': 'DE',
  'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Lisbon': 'PT', 'Europe/Amsterdam': 'NL', 'America/Toronto': 'CA', 'America/Montreal': 'CA', 'America/Halifax': 'CA',
  'America/Winnipeg': 'CA', 'America/Edmonton': 'CA', 'America/Vancouver': 'CA', 'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US',
  'Indian/Reunion': 'RE', 'Indian/Mayotte': 'YT', 'America/Martinique': 'MQ', 'America/Guadeloupe': 'GP', 'America/Cayenne': 'GF', 'Africa/Casablanca': 'MA', 'Africa/Algiers': 'DZ',
  'Africa/Tunis': 'TN', 'Africa/Dakar': 'SN', 'Africa/Abidjan': 'CI', 'Africa/Porto-Novo': 'BJ', 'Africa/Lome': 'TG', 'Africa/Douala': 'CM',
}
export const getZoneCountry = (zone: string | null | undefined): string => COUNTRIES[zone ?? ''] ?? 'FR'
