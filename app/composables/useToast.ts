interface Toast { id: number, text: string }
let timer: ReturnType<typeof setTimeout> | undefined
const toast = shallowRef<Toast | null>(null)

/** « C'est enregistré » : une phrase, quelques secondes, lue aussi par le lecteur d'écran. Jamais pour une erreur : elle reste près du champ. */
export function useToast() {
  return {
    toast,
    say(text: string) {
      clearTimeout(timer)
      toast.value = { id: Date.now(), text }
      timer = setTimeout(() => (toast.value = null), 6000)
    },
  }
}
