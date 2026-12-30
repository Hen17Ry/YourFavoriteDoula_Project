/** Deux doulas portent le même prénom : leur adresse les distingue. Pour l'administrateur seulement. */
export const getDoulaName = ({ firstName, twin }: { firstName: string, twin?: string }) => twin ? `${firstName} (${twin})` : firstName
