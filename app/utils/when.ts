/** « 2027-06-10 » et « 14:30 » vers ce que le serveur attend, et retour. Il faut les deux. */
export const toWhen = (day: string, time: string) => {
  const [hours, minutes] = time.split(':').map(Number)
  return day && time ? { day, minute: hours! * 60 + minutes! } : null
}
export const toTime = (minute: number | null) => minute === null ? '' : `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
