/** Hora y fecha locales en una zona horaria (gestiona solo el cambio de horario de verano/invierno). */
export function localTime(date: Date, timeZone: string): { hour: number; day: string } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(date).map((p) => [p.type, p.value]));
  return { hour: Number(parts.hour) % 24, day: `${parts.year}-${parts.month}-${parts.day}` };
}
/** ¿Debe ejecutarse ahora la búsqueda diaria? Vercel Cron dispara en UTC a las 05:00 y 06:00; solo una coincide con las 07:00 de París. */
export function shouldRunNow(now: Date, schedule: { hour: number; timezone: string; enabled: boolean }, lastCronDay: string | null): { run: boolean; reason: string } {
  if (!schedule.enabled) return { run: false, reason: "Automatización desactivada" };
  const { hour, day } = localTime(now, schedule.timezone);
  if (hour !== schedule.hour) return { run: false, reason: `Son las ${hour}:xx en ${schedule.timezone}; la búsqueda está programada a las ${schedule.hour}:00` };
  if (lastCronDay === day) return { run: false, reason: "La búsqueda automática de hoy ya se ejecutó" };
  return { run: true, reason: "Hora programada" };
}
