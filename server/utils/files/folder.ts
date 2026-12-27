import { resolve } from 'node:path'
import { getEnv } from '../env'

/** Fichiers envoyés depuis l'administration : hors du dossier public, et à mettre dans la sauvegarde avec la base. */
export const getFilesFolder = () => resolve(getEnv().FILES_DIR)
